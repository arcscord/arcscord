import type { IncomingCommand, InteractionResponder, OptionReading } from "../interaction";
import type { ArcModel } from "../model";
import type { OptionsList } from "./option.type";
import { error } from "@arcscord/error";
import { MessageFlags } from "discord-api-types/v10";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { App, ArcLogger, ArcscordError, Client, CommandMiddleware, createCommandFactory } from "..";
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
  event: { name: string; command?: string; guildId?: string; options?: Record<string, OptionReading> };
};

const TOKEN = "private-interaction-token";
const createCommand = createCommandFactory<TestModel>("test");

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

function readCommand(event: TestModel["event"]): IncomingCommand<TestModel> | undefined {
  return event.command === undefined
    ? undefined
    : {
        name: event.command,
        interactionId: "100",
        interaction: { token: TOKEN },
        user: { id: "7" },
        userId: "7",
        guildId: event.guildId ?? null,
        channelId: "5",
        locale: "fr",
        context: { extra: "from the adapter" },
        responder: createResponder(),
        readOption: name => event.options?.[name] ?? { status: "missing" },
      };
}

const client = new Client<TestModel>({ transport: createFakeTransport<TestModel>({ modelId: "test", native: {} }) });
const app = new App<TestModel>({ modelId: "test" });

function handle(command: string, options: Omit<TestModel["event"], "command" | "name"> = {}): Promise<boolean> {
  return manager.handle({ app, client }, { name: "command", command, ...options });
}

function load(...commands: Parameters<typeof manager.load>[0]): void {
  expect(manager.load(commands)).toEqual([null, true]);
}

beforeEach(() => {
  calls = [];
  sent = [];
  logs = [];
  failing = {};
  manager = new CommandManager<TestModel>({
    adapter: { readCommand },
    modelId: "test",
    logger: new ArcLogger("test", line => logs.push(String(line)), { level: "trace", format: "json" }),
  });
});

const base = { name: "ping", description: "Ping" };

describe("load", () => {
  const run = (): void => {};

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

  it("refuses the surfaces which it cannot run yet", () => {
    const user = { name: "Avatar" };
    for (const command of [
      createCommand({ user, run }),
      createCommand({ ...base, user, run }),
      createCommand({ ...base, subCommands: [] }),
    ]) {
      expect(manager.load([command])[0]?.metadata.rule).toBe("surface-unsupported");
    }
  });

  it("accepts names in any alphabet", () => {
    load(createCommand({ ...base, name: "été-2", run }), createCommand({ ...base, name: "ピング", run }));
  });

  const string = { type: "string", description: "d" } as const;
  it.each<[string, OptionsList]>([
    ["option-name-invalid", { "a b": string }],
    ["option-type-unknown", { a: { ...string, type: "toString" as "string" } }],
    ["option-description-invalid", { a: { ...string, description: "" } }],
    ["autocomplete-unsupported", { a: { ...string, autocomplete: true } }],
    ["option-order", { a: string, b: { ...string, required: true } }],
    ["option-count", Object.fromEntries(Array.from({ length: 26 }, (_, index) => [`o${index}`, string]))],
    ["choice-count", { a: { ...string, choices: Array.from({ length: 26 }, (_, index) => `c${index}`) } }],
  ])("refuses options breaking %s", (rule, options) => {
    expect(manager.load([createCommand({ ...base, options, run })])[0]?.metadata.rule).toBe(rule);
  });

  it("refuses two middlewares with the same name", () => {
    const use = [new Step("a", () => ({ status: "cancel" })), new Step("a", () => ({ status: "cancel" }))];
    expect(manager.load([createCommand({ ...base, use, run })])[0]?.metadata.rule).toBe("middleware-name-unique");
  });
});

describe("handle", () => {
  it("ignores other events", async () => {
    expect(await manager.handle({ app, client }, { name: "other" })).toBe(false);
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
