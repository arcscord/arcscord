import type { IncomingAutocomplete, IncomingCommand, InteractionResponder, OptionReading } from "../interaction";
import type { ArcModel } from "../model";
import type { CommandErrorMessage, CommandExecutionHandler } from "./execution/command_execution.type";
import type { OptionsList } from "./option/option.type";
import { channel } from "node:diagnostics_channel";
import { inspect } from "node:util";
import { error } from "@arcscord/error";
import { MessageFlags } from "discord-api-types/v10";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { App, ArcLogger, ArcscordError, Client, commandDiagnostics, CommandMiddleware, createCommandFactory, createSubCommandFactory } from "..";
import { createFakeTransport } from "../testing";
import { CommandManager } from "./command_manager.class";

type TestModel = Omit<ArcModel, "command" | "event" | "id"> & {
  id: "test";
  command: {
    interactions: { autocomplete: unknown; message: unknown; slash: unknown; user: unknown };
    context: { extra: string };
    guildContext: object;
    reply: { content?: string; flags?: number };
    editReply: { content?: string };
  };
  event: {
    name: string;
    /** Name, followed by its group and subcommand if any: `mod config set`. */
    command?: string;
    type?: "autocomplete" | "message" | "slash" | "user";
    focused?: { name: string; value: string };
    guildId?: string;
    commandGuildId?: string;
    options?: Record<string, OptionReading>;
  };
};

const TOKEN = "private-interaction-token";
const createCommand = createCommandFactory<TestModel>("test");
const createSubCommand = createSubCommandFactory<TestModel>("test");

class Step extends CommandMiddleware<TestModel> {
  constructor(readonly name: string, readonly run: CommandMiddleware<TestModel>["run"]) {
    super();
  }
}

let calls: string[];
let sent: [operation: string, message?: unknown][];
let logs: string[];
let failing: Record<string, unknown>;
let manager: CommandManager<TestModel>;

function createResponder(): InteractionResponder<TestModel> {
  const state = { deferred: false, replied: false };
  const send = (operation: string, change: Partial<typeof state> = {}) => async (message?: unknown): Promise<void> => {
    sent.push([operation, message]);
    if (failing[operation]) {
      throw failing[operation];
    }
    Object.assign(state, change);
  };
  return {
    get deferred() { return state.deferred; },
    get replied() { return state.replied; },
    reply: send("reply", { replied: true }),
    editReply: send("editReply", { replied: true }),
    followUp: send("followUp"),
    deferReply: send("deferReply", { deferred: true }),
    fetchReply: async () => ({ id: "message" }),
  };
}

function readInteraction(event: TestModel["event"]): IncomingAutocomplete<TestModel> | IncomingCommand<TestModel> | undefined {
  if (event.command === undefined) {
    return undefined;
  }
  const { type = "slash" } = event;
  const isMenu = type === "user" || type === "message";
  const [name, ...path] = isMenu ? [event.command] : event.command.split(" ");
  const base = {
    name: name!,
    interactionId: "100",
    interaction: { token: TOKEN },
    user: { id: "7" },
    userId: "7",
    guildId: event.guildId ?? null,
    commandGuildId: event.commandGuildId ?? null,
    channelId: "5",
    locale: "fr",
    context: { extra: "from the adapter" },
  } as const;
  const options = {
    subCommand: path.at(-1),
    subCommandGroup: path.length > 1 ? path[0] : undefined,
    readOption: (option: string): OptionReading => event.options?.[option] ?? { status: "missing" },
  };
  const responder = createResponder();
  switch (type) {
    case "autocomplete":
      return {
        ...base,
        ...options,
        type,
        focused: event.focused!,
        sendChoices: async (choices) => {
          sent.push(["sendChoices", choices]);
          if (failing.sendChoices) {
            throw failing.sendChoices;
          }
        },
      };
    case "user":
      return { ...base, type, responder, targetUser: { id: "8" }, targetMember: null };
    case "message":
      return { ...base, type, responder, targetMessage: { id: "9" } };
    default:
      return { ...base, ...options, type, responder };
  }
}

const client = new Client<TestModel>({ transport: createFakeTransport<TestModel>({ modelId: "test", native: {} }) });
const app = new App<TestModel>({ modelId: "test" });
const { signal } = new AbortController();

function handle(command: string, options: Omit<TestModel["event"], "command" | "name"> = {}): Promise<boolean> {
  return manager.handle({ app, client, signal }, { name: "command", command, ...options });
}

function load(...commands: Parameters<typeof manager.load>[0]): void {
  expect(manager.load(commands)[0]).toBeNull();
}

function configure(options: Pick<ConstructorParameters<typeof CommandManager<TestModel>>[0], "errorMessage" | "executionHandlers"> = {}): void {
  manager = new CommandManager<TestModel>({
    adapter: { readInteraction },
    modelId: "test",
    logger: new ArcLogger("test", line => logs.push(String(line)), { level: "trace", format: "json" }),
    ...options,
  });
}

beforeEach(() => {
  calls = [];
  sent = [];
  logs = [];
  failing = {};
  configure();
});

const base = { name: "ping", description: "Ping" };

describe("load", () => {
  const run = (): void => {};
  const sub = createSubCommand({ name: "sub", description: "d", run });
  const string = { type: "string", description: "d" } as const;

  it("adds nothing when one command is invalid", async () => {
    const [err] = manager.load([
      createCommand({ ...base, run }),
      createCommand({ ...base, name: "Invalid Name", run }),
    ]);
    expect(err?.metadata).toMatchObject({ rule: "command-name-invalid", commandName: "Invalid Name" });
    load(createCommand({ ...base, run }));
  });

  it("refuses duplicates, in one call or across calls", () => {
    const command = createCommand({ ...base, run });
    expect(manager.load([command, command])[0]?.metadata.rule).toBe("command-name-unique");
    load(command);
    expect(manager.load([command])[0]?.metadata.rule).toBe("command-name-unique");
  });

  it("refuses a command of another model", () => {
    const foreign = createCommandFactory<TestModel>("other" as "test")({ ...base, run });
    expect(manager.load([foreign])[0]?.metadata.rule).toBe("model-mismatch");
  });

  it("refuses a handler without an option to complete", () => {
    for (const name of ["a", "b", "toString"]) {
      const options: OptionsList = { a: string };
      const command = createCommand({ ...base, options, autocomplete: { [name]: () => {} }, run });
      expect(manager.load([command])[0]?.metadata).toMatchObject({ rule: "autocomplete-option-required", optionName: name });
    }
  });

  it("keeps the names of each surface apart", () => {
    load(createCommand({ ...base, user: { name: "ping" }, message: { name: "ping" }, run }));
    for (const command of [
      createCommand({ ...base, run }),
      createCommand({ user: { name: "ping" }, run }),
      createCommand({ ...base, name: "other", message: { name: "ping" }, run }),
    ]) {
      expect(manager.load([command])[0]?.metadata.rule).toBe("command-name-unique");
    }
    // Nothing of the last command was added.
    load(createCommand({ ...base, name: "other", run }));
  });

  it("checks the names of menus, which accept spaces and uppercase", () => {
    load(createCommand({ user: { name: "Show Avatar" }, run }));
    for (const name of ["", "  ", "a".repeat(33)]) {
      expect(manager.load([createCommand({ message: { name }, run })])[0]?.metadata.rule).toBe("menu-name-invalid");
    }
    expect(manager.load([{ modelId: "test", run } as never])[0]?.metadata.rule).toBe("surface-missing");
  });

  const foreignSub = createSubCommandFactory<TestModel>("other" as "test")({ name: "sub", description: "d", run });
  it.each<[string, string | undefined, Parameters<typeof createCommand>[0] | object]>([
    ["subcommand-count", undefined, { subCommands: [] }],
    ["subcommand-count", "group", { subCommandGroups: { group: { description: "d", subCommands: [] } } }],
    ["subcommand-name-unique", undefined, { subCommands: [sub, sub] }],
    ["subcommand-name-unique", undefined, { subCommands: [sub], subCommandGroups: { sub: { description: "d", subCommands: [sub] } } }],
    ["command-name-invalid", "A b", { subCommandGroups: { "A b": { description: "d", subCommands: [sub] } } }],
    ["command-description-invalid", "group", { subCommandGroups: { group: { description: "", subCommands: [sub] } } }],
    ["model-mismatch", "sub", { subCommands: [foreignSub] }],
    ["option-description-invalid", "group sub", {
      subCommandGroups: { group: { description: "d", subCommands: [{ ...sub, options: { a: { type: "string", description: "" } } }] } },
    }],
  ])("refuses subcommands breaking %s at %s", (rule, path, children) => {
    const [err] = manager.load([createCommand({ ...base, ...children } as never)]);
    expect(err?.metadata).toMatchObject({ rule, commandName: "ping" });
    expect(err?.metadata.path).toBe(path);
  });

  it("accepts names in any alphabet", () => {
    load(createCommand({ ...base, name: "été-2", run }), createCommand({ ...base, name: "ピング", run }));
  });

  it.each<[string, OptionsList]>([
    ["option-name-invalid", { "a b": string }],
    ["option-type-unknown", { a: { ...string, type: "toString" as "string" } }],
    ["option-description-invalid", { a: { ...string, description: "" } }],
    ["autocomplete-handler-required", { a: { ...string, autocomplete: true } }],
    ["autocomplete-type", { a: { type: "user", description: "d", autocomplete: true as never } }],
    ["autocomplete-choices", { a: { ...string, autocomplete: true, choices: ["a"] as never } }],
    ["option-order", { a: string, b: { ...string, required: true } }],
    ["option-count", Object.fromEntries(Array.from({ length: 26 }, (_, index) => [`o${index}`, string]))],
    ["choice-count", { a: { ...string, choices: Array.from({ length: 26 }, (_, index) => `c${index}`) } }],
    ["choice-name-invalid", { a: { ...string, choices: { "": "a" } } }],
    ["choice-value-length", { a: { ...string, choices: { A: "a".repeat(101) } } }],
  ])("refuses options breaking %s", (rule, options) => {
    expect(manager.load([createCommand({ ...base, options, run })])[0]?.metadata.rule).toBe(rule);
  });

  it("applies the same rules to translations", () => {
    const long = "a".repeat(101);
    const cases: [rule: string, definition: object][] = [
      ["command-name-invalid", { nameLocalizations: { fr: "Pas Valide" } }],
      ["command-description-invalid", { descriptionLocalizations: { fr: long } }],
      ["menu-name-invalid", { user: { name: "Menu", nameLocalizations: { fr: "" } }, run }],
      ["option-name-invalid", { options: { a: { ...string, nameLocalizations: { fr: "Majuscule" } } }, run }],
      ["option-description-invalid", { options: { a: { ...string, descriptionLocalizations: { fr: "" } } }, run }],
      ["choice-name-invalid", { options: { a: { ...string, choices: [{ name: "A", nameLocalizations: { fr: long }, value: "a" }] } }, run }],
    ];
    for (const [rule, definition] of cases) {
      const [err] = manager.load([createCommand({ ...base, run, ...definition } as never)]);
      expect(err?.metadata).toMatchObject({ rule, locale: "fr" });
      expect(err?.message).toContain("\"fr\" translation");
    }

    const group = { description: "d", nameLocalizations: { fr: "Pas Valide" }, subCommands: [sub] };
    expect(manager.load([createCommand({ ...base, subCommandGroups: { group } })])[0]?.metadata)
      .toMatchObject({ rule: "command-name-invalid", locale: "fr", path: "group" });
    expect(manager.load([createCommand({ ...base, nameLocalizations: { french: "ok" } as never, run })])[0]?.metadata)
      .toMatchObject({ rule: "locale-unknown", locale: "french" });
    load(createCommand({ ...base, nameLocalizations: { "fr": "été", "de": null, "pt-BR": undefined }, run }));
  });

  it("refuses two middlewares with the same name", () => {
    const use = [new Step("a", () => ({ status: "cancel" })), new Step("a", () => ({ status: "cancel" }))];
    expect(manager.load([createCommand({ ...base, use, run })])[0]?.metadata.rule).toBe("middleware-name-unique");
  });
});

describe("handle", () => {
  it("ignores other events", async () => {
    expect(await manager.handle({ app, client, signal }, { name: "other" })).toBe(false);
    expect(sent).toEqual([]);
  });

  it("gives its context to the command", async () => {
    const run = vi.fn(async (ctx) => {
      expect(ctx).toMatchObject({
        type: "slash",
        app,
        client,
        extra: "from the adapter",
        user: { id: "7" },
        guildId: "9",
        channelId: "5",
        locale: "fr",
        options: { size: 2, note: undefined },
        additional: {},
      });
      expect(ctx.inGuild()).toBe(true);
      expect(ctx.replied).toBe(false);
      expect(await ctx.reply("Pong", { flags: 4 })).toEqual([null, true]);
      expect(ctx.replied).toBe(true);
      expect(await ctx.fetchReply()).toEqual([null, { id: "message" }]);
      return ctx.followUp({ content: "Again" });
    });
    load(createCommand({
      ...base,
      options: { size: { type: "integer", description: "d", required: true }, note: { type: "string", description: "d" } },
      run,
    }));

    expect(await handle("ping", { guildId: "9", options: { size: { status: "found", value: 2 } } })).toBe(true);
    expect(run).toHaveBeenCalledOnce();
    expect(sent).toEqual([["reply", { content: "Pong", flags: 4 }], ["followUp", { content: "Again" }]]);
    expect(logs.join()).toContain("command success");
  });

  it("defers, then runs the middlewares in order, then the command", async () => {
    load(createCommand({
      ...base,
      defer: "ephemeral",
      use: [
        new Step("first", async (ctx) => {
          calls.push(`first ${ctx.deferred}`);
          return { status: "next", value: 1 };
        }),
        new Step("second", () => {
          calls.push("second");
          return { status: "next", value: 2 };
        }),
      ],
      run: (ctx) => {
        calls.push("run");
        expect(ctx.additional).toEqual({ first: 1, second: 2 });
      },
    }));
    await handle("ping");
    expect(sent).toEqual([["deferReply", { flags: MessageFlags.Ephemeral }]]);
    expect(calls).toEqual(["first true", "second", "run"]);
  });

  it("stops without error when a middleware cancels", async () => {
    const run = vi.fn();
    load(createCommand({
      ...base,
      use: [new Step("guard", async ctx => ({ status: "cancel", result: ctx.reply("No") })), new Step("next", run)],
      run,
    }));
    await handle("ping");
    expect(run).not.toHaveBeenCalled();
    expect(sent).toEqual([["reply", { content: "No" }]]);
    expect(logs.join()).toContain("command cancelled");
  });

  it("does not run the command when the defer fails", async () => {
    const run = vi.fn();
    failing.deferReply = new Error("Unknown interaction");
    load(createCommand({ ...base, defer: true, run }));
    expect(await handle("ping")).toBe(true);
    expect(run).not.toHaveBeenCalled();
    expect(sent).toHaveLength(1);
    expect(logs.join()).toContain("INTERACTION_OPERATION_FAILED");
  });
});

describe("menus", () => {
  it("gives its target to the command of each surface", async () => {
    const run = vi.fn(ctx => void calls.push(ctx.type));
    load(createCommand({ ...base, user: { name: "User Menu" }, message: { name: "Message Menu" }, run }));

    await handle("ping");
    await handle("User Menu", { type: "user", guildId: "9" });
    await handle("Message Menu", { type: "message" });
    expect(calls).toEqual(["slash", "user", "message"]);
    const [slash, user, message] = run.mock.calls.map(([ctx]) => ctx);
    expect(slash).toHaveProperty("options", {});
    expect(user).toMatchObject({ targetUser: { id: "8" }, targetMember: null, extra: "from the adapter", guildId: "9" });
    expect(user).not.toHaveProperty("options");
    expect(message).toMatchObject({ targetMessage: { id: "9" } });
  });

  it("shares the defer and the middlewares, without reading the options", async () => {
    load(createCommand({
      ...base,
      options: { size: { type: "integer", description: "d", required: true } },
      user: { name: "Menu" },
      defer: true,
      use: [new Step("a", (ctx) => {
        calls.push(`middleware ${ctx.type}`);
        return { status: "next", value: 1 };
      })],
      run: ctx => ctx.editReply(`${ctx.type} ${ctx.additional.a}`),
    }));
    await handle("Menu", { type: "user" });
    expect(calls).toEqual(["middleware user"]);
    expect(sent).toEqual([["deferReply", {}], ["editReply", { content: "user 1" }]]);
  });

  it("does not confuse surfaces with the same name", async () => {
    const run = vi.fn();
    load(createCommand({ user: { name: "ping" }, run }));
    await handle("ping");
    await handle("ping", { type: "message" });
    expect(run).not.toHaveBeenCalled();
    expect(logs.join().match(/COMMAND_NOT_FOUND/g)?.length).toBeGreaterThanOrEqual(2);
  });
});

describe("subcommands", () => {
  const note = { note: { type: "string", description: "d", required: true } } as const;

  beforeEach(() => {
    const create = (label: string) => createSubCommand({
      name: "set",
      description: "d",
      options: note,
      run: (ctx) => { calls.push(`${label} ${ctx.options.note}`); },
    });
    load(createCommand({
      ...base,
      name: "mod",
      subCommands: [create("direct")],
      subCommandGroups: { config: { description: "d", subCommands: [create("grouped")] } },
    }), createCommand({ ...base, run: () => { calls.push("ping"); } }));
  });

  it("runs the subcommand of the right level", async () => {
    const options = { note: { status: "found", value: "a" } } as const;
    await handle("mod set", { options });
    await handle("mod config set", { options });
    expect(calls).toEqual(["direct a", "grouped a"]);
    expect(logs.join()).toContain("mod config set");
  });

  it("names the subcommand in option errors", async () => {
    await handle("mod config set");
    expect(calls).toEqual([]);
    expect(logs.join()).toContain("of command \\\"mod config set\\\" is required");
  });

  it.each(["mod", "mod missing", "mod missing set", "mod toString set", "mod config missing", "ping set"])("reports the unknown command %s", async (name) => {
    await handle(name);
    expect(calls).toEqual([]);
    expect(sent).toHaveLength(1);
    expect(logs.join()).toContain("COMMAND_NOT_FOUND");
  });
});

describe("autocomplete", () => {
  const suggested = { type: "string", description: "d", autocomplete: true } as const;
  const focused = { name: "anime", value: "nar" };

  it("gives the typed text and the other simple options, then sends the choices", async () => {
    const run = vi.fn();
    const middleware = vi.fn();
    load(createCommand({
      ...base,
      defer: true,
      use: [new Step("guard", middleware)],
      options: {
        anime: suggested,
        episode: { type: "integer", description: "d", max_value: 3 },
        exact: { type: "boolean", description: "d" },
        author: { type: "user", description: "d" },
      },
      autocomplete: {
        anime: async (ctx) => {
          expect(ctx).toMatchObject({ name: "anime", value: "nar", extra: "from the adapter", user: { id: "7" }, client });
          // Not validated, and without the user.
          expect(ctx.options).toEqual({ episode: 99 });
          expect(ctx).not.toHaveProperty("reply");
          expect(await ctx.sendChoices(["Naruto", { name: "B", nameLocalizations: { fr: "C" }, value: "b" }])).toEqual([null, true]);
        },
      },
      run,
    }));

    expect(await handle("ping", {
      type: "autocomplete",
      focused,
      options: {
        anime: { status: "found", value: "nar" },
        episode: { status: "found", value: 99 },
        author: { status: "found", value: { id: "1" } },
      },
    })).toBe(true);
    expect(sent).toEqual([["sendChoices", [
      { name: "Naruto", value: "Naruto" },
      { name: "B", nameLocalizations: { fr: "C" }, value: "b" },
    ]]]);
    expect(run).not.toHaveBeenCalled();
    expect(middleware).not.toHaveBeenCalled();
    expect(logs.join()).toContain("autocomplete success");
  });

  it("finds the handler of a subcommand", async () => {
    load(createCommand({
      ...base,
      subCommands: [createSubCommand({
        name: "sub",
        description: "d",
        options: { anime: suggested },
        autocomplete: { anime: ctx => ctx.sendChoices({ [ctx.value]: "v" }) },
        run: () => {},
      })],
    }));
    await handle("ping sub", { type: "autocomplete", focused });
    expect(sent).toEqual([["sendChoices", [{ name: "nar", value: "v" }]]]);
  });

  it("refuses more than 25 choices without sending them", async () => {
    load(createCommand({
      ...base,
      options: { anime: suggested },
      autocomplete: { anime: ctx => ctx.sendChoices(Array.from({ length: 26 }, (_, index) => `${index}`)) },
      run: () => {},
    }));
    await handle("ping", { type: "autocomplete", focused });
    expect(sent).toEqual([]);
    expect(logs.join()).toContain("up to 25 choices, received 26");
  });

  it("only logs failures, without the typed text nor the token", async () => {
    const url = `https://proxy.local/api/v10/interactions/100/${TOKEN}/callback`;
    failing.sendChoices = Object.assign(new Error(`Unknown interaction: POST ${url}`), { url });
    load(
      createCommand({ ...base, name: "refused", options: { anime: suggested }, autocomplete: { anime: ctx => ctx.sendChoices([]) }, run: () => {} }),
      createCommand({ ...base, name: "thrown", options: { anime: suggested }, autocomplete: { anime: () => { throw new Error("broken handler"); } }, run: () => {} }),
      createCommand({ ...base, name: "none", run: () => {} }),
    );
    for (const name of ["refused", "thrown", "none", "missing"]) {
      expect(await handle(name, { type: "autocomplete", focused: { name: "anime", value: "typed text" } })).toBe(true);
    }
    expect(sent).toEqual([["sendChoices", []]]);
    const text = logs.join();
    for (const expected of ["INTERACTION_OPERATION_FAILED", "broken handler", "AUTOCOMPLETE_HANDLER_NOT_FOUND", "COMMAND_NOT_FOUND"]) {
      expect(text).toContain(expected);
    }
    expect(text).not.toContain("typed text");
    expect(text).not.toContain(TOKEN);
  });
});

describe("failures", () => {
  /** Checks that the user received the ID present in the logs. */
  function expectReport(operation: string, ephemeral: boolean): void {
    const [lastOperation, message] = sent.at(-1) as [string, { content: string; flags?: number }];
    expect(lastOperation).toBe(operation);
    expect(message.flags).toBe(ephemeral ? MessageFlags.Ephemeral : undefined);
    const incidentId = message.content.match(/[\da-f-]{36}/)?.[0];
    expect(incidentId).toBeDefined();
    expect(logs.join()).toContain(incidentId);
  }

  const failure = new ArcscordError({ code: "CLIENT_NOT_FOUND", message: "expected", metadata: { clientName: "a" } });

  it.each([
    ["a returned failure", () => error(failure)],
    ["an exception", () => { throw new Error("expected"); }],
    ["a rejection", async () => { throw new Error("expected"); }],
  ])("reports %s", async (_name, run) => {
    load(createCommand({ ...base, run }));
    expect(await handle("ping")).toBe(true);
    expectReport("reply", true);
    expect(logs.join()).toContain("expected");
  });

  it.each<[string, () => ReturnType<CommandMiddleware["run"]>]>([
    ["a failure", () => ({ status: "failure", failure: Promise.resolve(failure) })],
    ["a failed cancellation", () => ({ status: "cancel", result: error(failure) })],
    ["an exception", () => { throw failure; }],
  ])("reports %s of a middleware", async (_name, middleware) => {
    const run = vi.fn();
    load(createCommand({ ...base, use: [new Step("guard", middleware)], run }));
    await handle("ping");
    expect(run).not.toHaveBeenCalled();
    expectReport("reply", true);
  });

  it("edits a deferred reply", async () => {
    load(createCommand({ ...base, defer: true, run: () => error(failure) }));
    await handle("ping");
    expectReport("editReply", false);
  });

  it("follows up when the command already replied", async () => {
    load(createCommand({
      ...base,
      run: async (ctx) => {
        await ctx.reply("Working");
        return error(failure);
      },
    }));
    await handle("ping");
    expectReport("followUp", true);
  });

  it("reports a broken client filter, for the user and for an autocomplete", async () => {
    const clients = (): boolean => {
      throw new Error("broken filter");
    };
    expect(manager.load([createCommand({ ...base, run: () => {} })], { clients })[0]).toBeNull();
    await handle("ping");
    expectReport("reply", true);
    await handle("ping", { type: "autocomplete", focused: { name: "a", value: "" } });
    expect(sent).toHaveLength(1);
    expect(logs.join().match(/COMMAND_FILTER_FAILED/g)?.length).toBeGreaterThanOrEqual(2);
  });

  it("reports an unknown command", async () => {
    await handle("missing");
    expectReport("reply", true);
    expect(logs.join()).toContain("COMMAND_NOT_FOUND");
  });

  it("reports an invalid option without running the command nor logging its value", async () => {
    const run = vi.fn();
    load(createCommand({ ...base, options: { note: { type: "string", description: "d", max_length: 3 } }, run }));
    await handle("ping", { options: { note: { status: "found", value: "user content" } } });
    expect(run).not.toHaveBeenCalled();
    expectReport("reply", true);
    expect(logs.join()).toContain("COMMAND_OPTION_PARSING_FAILED");
    expect(logs.join()).not.toContain("user content");
  });

  it("does not insist when Discord refuses the answers, and hides the interaction token", async () => {
    const url = `https://proxy.local/api/v10/interactions/100/${TOKEN}/callback`;
    const cause = Object.assign(new Error(`Unknown interaction: POST ${url}`), { url, majorParameter: `100/${TOKEN}` });
    failing.reply = cause;
    let result: unknown;
    load(createCommand({
      ...base,
      run: async (ctx) => {
        const reply = await ctx.reply("Pong");
        result = reply[0];
        return reply;
      },
    }));

    expect(await handle("ping")).toBe(true);
    expect(sent.map(([operation]) => operation)).toEqual(["reply", "reply"]);
    expect(result).toMatchObject({ code: "INTERACTION_OPERATION_FAILED", metadata: { operation: "reply" }, cause });
    expect((result as Error).message).not.toContain(TOKEN);
    expect(cause.url).toBe("https://proxy.local/api/v10/interactions/100/[redacted]/callback");
    expect(cause.majorParameter).toBe("100/[redacted]");
    expect(logs.join()).not.toContain(TOKEN);
  });
});

describe("execution handlers", () => {
  type Handler = CommandExecutionHandler<TestModel>;
  const failure = new Error("original failure");
  const fail = (): never => {
    throw failure;
  };
  const countReports = (): number => sent.filter(([, message]) => JSON.stringify(message).includes("Error ID")).length;

  it("runs them around the middlewares and the command, in order", async () => {
    const trace = (name: string): Handler => async (_execution, next) => {
      calls.push(`${name} before`);
      const outcome = await next();
      calls.push(`${name} after`);
      return outcome;
    };
    configure({ executionHandlers: [trace("a"), trace("b")] });
    load(createCommand({
      ...base,
      defer: true,
      use: [new Step("step", () => {
        calls.push("middleware");
        return { status: "next", value: 1 };
      })],
      run: () => void calls.push("run"),
    }));
    await handle("ping");
    expect(calls).toEqual(["a before", "b before", "middleware", "run", "b after", "a after"]);
    expect(sent.map(([operation]) => operation)).toEqual(["deferReply"]);
    expect(logs.join()).toContain("command success");
  });

  it("describes the execution and its outcome", async () => {
    const handler = vi.fn<Handler>((_execution, next) => next());
    configure({ executionHandlers: [handler] });
    const command = createCommand({ ...base, run: () => "done" });
    load(command);
    await handle("ping", { guildId: "9" });
    const [execution] = handler.mock.calls[0]!;
    expect(execution).toMatchObject({
      app,
      client,
      command,
      commandName: "ping",
      type: "slash",
      interactionId: "100",
      userId: "7",
      guildId: "9",
      channelId: "5",
      locale: "fr",
      context: { extra: "from the adapter" },
    });
    const outcome = await handler.mock.results[0]!.value;
    expect(outcome).toEqual({
      kind: "completed",
      exit: { status: "success", value: "done" },
      startedAt: execution.startedAt,
      endedAt: expect.any(Number),
      durationMs: outcome.endedAt - outcome.startedAt,
    });
  });

  it("gives the commands which could not run as failures", async () => {
    const outcomes: unknown[] = [];
    configure({
      executionHandlers: [async (execution, next) => {
        const outcome = await next();
        outcomes.push([execution.commandName, !!execution.command, !!execution.context, outcome]);
        return outcome;
      }],
    });
    const run = vi.fn();
    load(
      createCommand({ ...base, options: { a: { type: "string", description: "d", required: true } }, run }),
      createCommand({ ...base, name: "slow", defer: true, run }),
    );
    failing.deferReply = new Error("refused");
    await handle("missing");
    await handle("ping");
    await handle("slow");
    const exit = (code: string): object => ({ exit: { status: "failure", failure: { code } }, incidentId: expect.any(String) });
    expect(outcomes).toMatchObject([
      ["missing", false, false, exit("COMMAND_NOT_FOUND")],
      ["ping", true, false, exit("COMMAND_OPTION_PARSING_FAILED")],
      ["slow", true, true, exit("INTERACTION_OPERATION_FAILED")],
    ]);
    expect(run).not.toHaveBeenCalled();
    // Discord may have accepted the defer.
    expect(countReports()).toBe(2);
  });

  it("can skip the command, or replace its outcome", async () => {
    const run = vi.fn(fail);
    configure({ executionHandlers: [execution => execution.cancel()] });
    load(createCommand({ ...base, run }));
    await handle("ping");
    expect(run).not.toHaveBeenCalled();
    expect(logs.join()).toContain("command cancelled");

    configure({
      executionHandlers: [async (execution, next) => {
        await next();
        return execution.complete({ status: "success", value: true });
      }],
    });
    load(createCommand({ ...base, run }));
    await handle("ping");
    expect(run).toHaveBeenCalledOnce();
    expect(sent).toEqual([]);
    expect(logs.join()).not.toContain("original failure");
  });

  it("keeps the same incident ID when a failure is replaced", async () => {
    let reported: string | undefined;
    configure({
      executionHandlers: [async (execution, next) => {
        const outcome = await next();
        reported = outcome.kind === "completed" ? outcome.incidentId : undefined;
        return execution.complete({ status: "failure", failure: "replaced" });
      }],
    });
    load(createCommand({ ...base, run: fail }));
    await handle("ping");
    expect(reported).toBeTypeOf("string");
    expect(JSON.stringify(sent)).toContain(reported);
    expect(logs.join()).toContain(reported);
  });

  it.each<[string, Handler, string]>([
    ["throws", async (_execution, next) => {
      await next();
      throw new Error("broken handler");
    }, "broken handler"],
    ["returns nothing", (async (_execution: unknown, next: () => unknown) => void await next()) as never, "must return an outcome"],
    ["calls next twice", async (_execution, next) => {
      await next();
      return next();
    }, "more than once"],
  ])("reports a handler which %s, without hiding the failure of the command", async (_name, broken, message) => {
    const outer = vi.fn<Handler>((_execution, next) => next());
    configure({ executionHandlers: [outer, broken] });
    const run = vi.fn(fail);
    load(createCommand({ ...base, run }));
    await handle("ping");
    expect(run).toHaveBeenCalledOnce();
    await expect(outer.mock.results[0]!.value).resolves.toMatchObject({ exit: { status: "defect" } });
    expect(logs.join()).toContain(message);
    expect(logs.join()).toContain("original failure");
    expect(countReports()).toBe(1);
  });

  it("does not wait for a command which a handler gave up", async () => {
    const { promise, resolve } = Promise.withResolvers<void>();
    configure({
      executionHandlers: [(_execution, next) => {
        void next();
        throw new Error("too slow");
      }],
    });
    load(createCommand({
      ...base,
      run: async () => {
        await promise;
        throw failure;
      },
    }));
    await handle("ping");
    expect(countReports()).toBe(1);
    expect(logs.join()).not.toContain("original failure");
    resolve();
    await vi.waitFor(() => expect(logs.join()).toContain("original failure"));
  });

  it("does not run around an autocomplete", async () => {
    const handler = vi.fn<Handler>((_execution, next) => next());
    configure({ executionHandlers: [handler] });
    load(createCommand({
      ...base,
      options: { a: { type: "string", description: "d", autocomplete: true } },
      autocomplete: { a: ctx => ctx.sendChoices(["b"]) },
      run: () => {},
    }));
    await handle("ping", { type: "autocomplete", focused: { name: "a", value: "" } });
    expect(sent).toHaveLength(1);
    expect(handler).not.toHaveBeenCalled();
  });
});

describe("error message", () => {
  const fail = (): never => {
    throw new Error("original failure");
  };

  it("receives the failure, its ID and the execution", async () => {
    const errorMessage = vi.fn<CommandErrorMessage<TestModel>>(({ incidentId, locale }) => `${locale} ${incidentId}`);
    configure({ errorMessage });
    load(createCommand({ ...base, run: fail }));
    await handle("ping");
    const [infos] = errorMessage.mock.calls[0]!;
    expect(infos).toMatchObject({ commandName: "ping", userId: "7", exit: { status: "defect", defect: { message: "original failure" } } });
    expect(sent).toEqual([["reply", { content: `fr ${infos.incidentId}`, flags: MessageFlags.Ephemeral }]]);
    expect(logs.join()).toContain(infos.incidentId);
  });

  it.each([
    [undefined, MessageFlags.Ephemeral, undefined],
    [0, 0, 0],
    [MessageFlags.Ephemeral | MessageFlags.SuppressEmbeds, MessageFlags.Ephemeral | MessageFlags.SuppressEmbeds, MessageFlags.SuppressEmbeds],
    ["Ephemeral", "Ephemeral", undefined],
    [["Ephemeral", "SuppressEmbeds"], ["Ephemeral", "SuppressEmbeds"], ["SuppressEmbeds"]],
  ])("sends the flags %j in a reply, but not the ephemeral one in an edit", async (flags, inReply, inEdit) => {
    configure({ errorMessage: () => ({ content: "Oops", flags } as never) });
    load(createCommand({ ...base, run: fail }), createCommand({ ...base, name: "slow", defer: true, run: fail }));
    await handle("ping");
    await handle("slow");
    expect(sent).toEqual([
      ["reply", { content: "Oops", flags: inReply }],
      ["deferReply", {}],
      ["editReply", { content: "Oops", ...(inEdit !== undefined && { flags: inEdit }) }],
    ]);
  });

  it.each<[string, false | (() => false)]>([["the option", false], ["its result", () => false]])("is disabled by %s", async (_name, errorMessage) => {
    configure({ errorMessage });
    load(createCommand({ ...base, run: fail }));
    await handle("ping");
    expect(sent).toEqual([]);
    expect(logs.join()).toContain("original failure");
  });

  it.each<[string, () => unknown, string]>([
    ["throws", () => { throw new Error("broken message"); }, "broken message"],
    ["returns nothing", () => undefined, "errorMessage must return"],
  ])("falls back to the default one when it %s", async (_name, errorMessage, message) => {
    configure({ errorMessage: errorMessage as never });
    load(createCommand({ ...base, run: fail }));
    await handle("ping");
    expect(sent).toEqual([["reply", { content: expect.stringContaining("Error ID"), flags: MessageFlags.Ephemeral }]]);
    expect(logs.join()).toContain(message);
    expect(logs.join()).toContain("original failure");
  });
});

describe("diagnostics", () => {
  let messages: any[];
  const listener = (message: unknown): void => void messages.push(message);

  beforeEach(() => {
    messages = [];
  });

  /** Keeps the messages published while `run` is running. */
  async function observe(name: keyof typeof commandDiagnostics, run: () => unknown): Promise<any[]> {
    commandDiagnostics[name].subscribe(listener);
    await run();
    expect(commandDiagnostics[name].unsubscribe(listener)).toBe(true);
    return messages;
  }

  it("uses documented names, shared by the process", () => {
    for (const name of ["load", "execute", "autocomplete", "publish"] as const) {
      expect(commandDiagnostics[name]).toBe(channel(`arcscord:command:${name}`));
    }
  });

  it("publishes the two phases of a load, with its error", async () => {
    const command = createCommand({ ...base, run: () => {} });
    const scope = { guilds: ["1"] };
    await observe("load", () => {
      manager.load([command], scope);
      manager.load([command], scope);
    });
    expect(messages).toMatchObject([
      { phase: "start", commands: [command], scope },
      { phase: "end", commands: [command] },
      { phase: "start" },
      { phase: "error", error: { code: "COMMAND_VALIDATION_FAILED" } },
    ]);
    expect(messages[0].operationId).toBe(messages[1].operationId);
    expect(messages[1].operationId).not.toBe(messages[2].operationId);
  });

  it("publishes the outcome of a command, with the ID of its failure", async () => {
    load(
      createCommand({ ...base, run: () => {} }),
      createCommand({ ...base, name: "stop", use: [new Step("guard", () => ({ status: "cancel" }))], run: () => {} }),
      createCommand({
        ...base,
        name: "crash",
        run: () => {
          throw new Error("crashed");
        },
      }),
    );
    await observe("execute", async () => {
      for (const name of ["ping", "stop", "crash", "missing"]) {
        await handle(name);
      }
    });
    expect(messages.filter(({ phase }) => phase === "start")).toHaveLength(4);
    const ended = messages.filter(({ phase }) => phase !== "start");
    expect(ended).toMatchObject([
      { commandName: "ping", phase: "end", status: "success", interactionId: "100", shardId: undefined },
      { commandName: "stop", phase: "end", status: "cancelled" },
      { commandName: "crash", phase: "error", status: "defect", error: { message: "crashed" } },
      { commandName: "missing", phase: "error", status: "failure", error: { code: "COMMAND_NOT_FOUND" } },
    ]);
    expect(ended[2].durationMs).toBe(ended[2].endedAt - ended[2].startedAt);
    expect(logs.join()).toContain(ended[2].incidentId);
    expect(inspect(messages, { depth: 8 })).not.toContain(TOKEN);
  });

  it("publishes the failure of an autocomplete", async () => {
    load(createCommand({
      ...base,
      options: { a: { type: "string", description: "d", autocomplete: true } },
      autocomplete: {
        a: () => {
          throw new Error("crashed");
        },
      },
      run: () => {},
    }));
    await observe("autocomplete", () => handle("ping", { type: "autocomplete", focused: { name: "a", value: "typed" } }));
    expect(messages).toMatchObject([{ phase: "start", optionName: "a" }, { phase: "error", status: "defect", error: { message: "crashed" } }]);
    expect(inspect(messages, { depth: 8 })).not.toContain("typed");
  });

  it("never publishes an end without its start", async () => {
    load(createCommand({ ...base, run: () => commandDiagnostics.execute.subscribe(listener) }));
    await handle("ping");
    commandDiagnostics.execute.unsubscribe(listener);
    expect(messages).toEqual([]);
  });
});
