import type { APIApplicationCommand } from "discord-api-types/v10";
import type { ArcModel } from "../../model";
import type { RestRequest } from "../../transport";
import type { PublishCommandsOptions } from "./command_publisher";
import { beforeEach, describe, expect, it } from "vitest";
import { Client, commandDiagnostics, commandsToJSON, createCommandFactory, createSubCommandFactory, publishCommands } from "../..";
import { createFakeTransport, FakeRest } from "../../testing";

const createCommand = createCommandFactory<ArcModel>("test");
const createSubCommand = createSubCommandFactory<ArcModel>("test");
function run(): void {}

/** Commands on Discord, for one scope. */
let saved: APIApplicationCommand[];
let rest: FakeRest;
let refused: string | undefined;

beforeEach(() => {
  saved = [];
  refused = undefined;
  rest = new FakeRest(answer);
});

/** Applies the rules of Discord. */
function answer({ body, method, path }: RestRequest): unknown {
  if (path === "/applications/@me") {
    return { id: "10" };
  }
  if (method === "GET") {
    return saved;
  }
  const save = (command: any): APIApplicationCommand => {
    if (command.name === refused) {
      throw new Error("Invalid Form Body");
    }
    const current = saved.find(({ name, type }) => name === command.name && type === command.type);
    return { ...toPublished(command), id: current?.id ?? `new-${command.name}` };
  };
  if (method === "PUT") {
    saved = (body as object[]).map(save);
    return saved;
  }
  const command = save(body);
  saved = [...saved.filter(({ id }) => id !== command.id), command];
  return command;
}

/** Adds the values which Discord fills by itself. */
function toPublished(command: object): APIApplicationCommand {
  return {
    id: "1",
    application_id: "10",
    version: "1",
    default_member_permissions: null,
    description: "",
    name_localizations: null,
    description_localizations: null,
    nsfw: false,
    contexts: null,
    integration_types: [0],
    ...JSON.parse(JSON.stringify(command)),
  };
}

function publish(options: Partial<PublishCommandsOptions>, applicationId: string | undefined = "10") {
  const client = new Client<ArcModel>({
    name: "main",
    applicationId,
    transport: createFakeTransport<ArcModel>({ modelId: "test", native: {}, rest }),
  });
  return publishCommands(client, { commands: [], ...options });
}

function named(name: string, definition: object = {}) {
  return createCommand({ name, description: "Test", run, ...definition });
}

const sent = (): string[] => rest.requests.map(({ method, path }) => `${method} ${path}`);
const entryPoint = toPublished({ id: "99", type: 4, name: "launch", description: "Launch", handler: 2 });

describe("replace", () => {
  it("publishes the whole list and reports the differences", async () => {
    saved = [
      toPublished({ ...commandsToJSON([named("same")])[0], id: "1" }),
      toPublished({ ...commandsToJSON([named("changed")])[0], id: "2", description: "Before" }),
      toPublished({ id: "3", type: 1, name: "old", description: "Old" }),
      toPublished({ id: "4", type: 2, name: "same" }),
    ];
    const commands = [named("same"), named("changed"), named("added", { user: { name: "Menu" } })];

    const [err, report] = await publish({ commands });
    expect(err).toBeNull();
    expect(report).toEqual({
      created: [{ type: "slash", name: "added", id: "new-added" }, { type: "user", name: "Menu", id: "new-Menu" }],
      updated: [{ type: "slash", name: "changed", id: "2" }],
      unchanged: [{ type: "slash", name: "same", id: "1" }],
      deleted: [{ type: "slash", name: "old", id: "3" }, { type: "user", name: "same", id: "4" }],
    });
    expect(rest.requests).toMatchObject([
      { method: "GET", path: "/applications/10/commands" },
      { method: "PUT", path: "/applications/10/commands", body: commandsToJSON(commands) },
    ]);
    expect(String(rest.requests[0].query)).toBe("with_localizations=true");
  });

  it("only touches the commands of the server", async () => {
    await publish({ commands: [named("a")], guildId: "5" });
    expect(sent()).toEqual(["GET /applications/10/guilds/5/commands", "PUT /applications/10/guilds/5/commands"]);
  });

  it("reads the application when its ID is unknown", async () => {
    const client = new Client<ArcModel>({ transport: createFakeTransport<ArcModel>({ modelId: "test", native: {}, rest }) });
    expect((await publishCommands(client, { commands: [named("a")] }))[0]).toBeNull();
    expect(sent()).toEqual(["GET /applications/@me", "GET /applications/10/commands", "PUT /applications/10/commands"]);
  });

  it("keeps the Entry Point command of an Activity", async () => {
    saved = [entryPoint];
    const [, report] = await publish({ commands: [named("a")] });
    expect(report).toMatchObject({ created: [{ name: "a" }], deleted: [] });
    expect(rest.requests[1].body).toMatchObject([{ name: "a" }, { id: "99", type: 4, name: "launch", handler: 2 }]);
    expect(rest.requests[1].body).not.toMatchObject([{}, { version: "1" }]);
  });

  it("refuses to delete everything by mistake", async () => {
    saved = [toPublished({ type: 1, name: "old" })];
    expect((await publish({}))[0]?.metadata).toMatchObject({ rule: "publish-empty" });
    expect(sent()).toEqual([]);

    const [, report] = await publish({ allowEmpty: true });
    expect(report?.deleted).toMatchObject([{ name: "old" }]);
    expect(saved).toEqual([]);
  });
});

describe("upsert", () => {
  it("keeps the other commands", async () => {
    saved = [toPublished({ id: "3", type: 1, name: "old", description: "Old" }), entryPoint];
    const [, report] = await publish({ commands: [named("a"), named("b")], mode: "upsert" });
    expect(report).toEqual({
      created: [{ type: "slash", name: "a", id: "new-a" }, { type: "slash", name: "b", id: "new-b" }],
      updated: [],
      unchanged: [],
      deleted: [],
    });
    expect(sent()).toEqual(["GET /applications/10/commands", "POST /applications/10/commands", "POST /applications/10/commands"]);
    expect(saved.map(({ name }) => name)).toEqual(["old", "launch", "a", "b"]);
  });

  it("tells which commands are published when one is refused", async () => {
    refused = "b";
    const [err] = await publish({ commands: [named("a"), named("b"), named("c")], mode: "upsert", guildId: "5" });
    expect(err).toMatchObject({
      code: "COMMAND_PUBLISH_FAILED",
      message: "Could not publish the commands of \"main\" in the server 5: Invalid Form Body",
      metadata: { clientName: "main", guildId: "5", step: "publish", published: [{ type: "slash", name: "a", id: "new-a" }] },
    });
    expect(rest.requests).toHaveLength(3);
  });
});

describe("dryRun", () => {
  it.each(["replace", "upsert"] as const)("only reads with %s", async (mode) => {
    saved = [toPublished({ id: "3", type: 1, name: "old", description: "Old" })];
    const [, report] = await publish({ commands: [named("a")], mode, dryRun: true });
    expect(report).toEqual({
      created: [{ type: "slash", name: "a" }],
      updated: [],
      unchanged: [],
      deleted: mode === "replace" ? [{ type: "slash", name: "old", id: "3" }] : [],
    });
    expect(sent()).toEqual(["GET /applications/10/commands"]);
  });

  it("accepts an empty list", async () => {
    expect((await publish({ dryRun: true }))[0]).toBeNull();
  });
});

describe("comparison", () => {
  const string = { type: "string", description: "Text" } as const;

  it("recognizes a complete command as Discord returns it", async () => {
    const sub = createSubCommand({ name: "sub", description: "Sub", options: { text: { ...string, required: false } }, run });
    const commands = [
      named("full", {
        nameLocalizations: { fr: "complet" },
        defaultMemberPermissions: ["BanMembers"],
        contexts: ["guild", "botDm"],
        options: {
          text: { ...string, required: true, choices: [{ name: "A", nameLocalizations: { fr: "Un" }, value: "a" }] },
          channel: { type: "channel", description: "Channel", channel_types: ["guildVoice", "guildText"] },
          count: { type: "integer", description: "Count", min_value: 0 },
        },
      }),
      createCommand({ name: "parent", description: "Parent", subCommandGroups: { group: { description: "Group", subCommands: [sub] } } }),
      createCommand({ message: { name: "Menu" }, run }),
    ];
    await publish({ commands });
    saved = saved.map((command: any) => ({
      ...command,
      contexts: command.contexts?.toReversed() ?? null,
      options: command.options?.map((option: any) => ({
        name_localized: "x",
        ...option,
        channel_types: option.channel_types?.toReversed(),
      })),
    }));
    const [, report] = await publish({ commands, dryRun: true });
    expect(report).toMatchObject({ created: [], updated: [], deleted: [] });
    expect(report?.unchanged).toHaveLength(3);
  });

  it.each<[string, object]>([
    ["description", { description: "Other" }],
    ["translation", { nameLocalizations: { fr: "autre" } }],
    ["permission", { defaultMemberPermissions: ["BanMembers"] }],
    ["context", { contexts: ["guild"] }],
    ["age restriction", { nsfw: true }],
    ["option", { options: { a: { ...string, required: true } } }],
    ["order of the options", { options: { b: string, a: string } }],
    ["limit", { options: { a: { ...string, min_length: 0 }, b: string } }],
  ])("detects another %s", async (_name, definition) => {
    const before = { options: { a: string, b: string } };
    await publish({ commands: [named("a", before)] });
    const [, report] = await publish({ commands: [named("a", { ...before, ...definition })], dryRun: true });
    expect(report?.updated).toMatchObject([{ name: "a" }]);
  });

  it("detects a removed restriction, but ignores the contexts of a server command", async () => {
    saved = [
      toPublished({ type: 1, name: "a", description: "Test", nsfw: true }),
      toPublished({ type: 1, name: "b", description: "Test", guild_id: "5" }),
    ];
    const [, report] = await publish({ commands: [named("a"), named("b", { contexts: ["guild"] })], dryRun: true });
    expect(report).toMatchObject({ updated: [{ name: "a" }], unchanged: [{ name: "b" }] });
  });
});

describe("validation", () => {
  it.each<[string, Partial<PublishCommandsOptions>]>([
    ["publish-guild-invalid", { commands: [named("a")], guildId: "" }],
    ["command-name-invalid", { commands: [named("Not Valid")] }],
    ["command-name-unique", { commands: [named("a"), named("a")] }],
    ["model-mismatch", { commands: [createCommandFactory<ArcModel>("other")({ name: "a", description: "d", run })] }],
  ])("refuses %s without any request", async (rule, options) => {
    expect((await publish(options))[0]?.metadata).toMatchObject({ rule });
    expect(sent()).toEqual([]);
  });

  it("reports an unexpected answer", async () => {
    rest = new FakeRest();
    expect((await publish({ commands: [named("a")] }))[0]?.metadata).toMatchObject({ step: "read-commands", published: [] });
  });
});

it("publishes diagnostics, even when nothing could be sent", async () => {
  const messages: unknown[] = [];
  const listener = (message: unknown): void => void messages.push(message);
  commandDiagnostics.publish.subscribe(listener);
  const [, report] = await publish({ commands: [named("a")], guildId: "5", mode: "upsert" });
  const [err] = await publish({});
  commandDiagnostics.publish.unsubscribe(listener);
  expect(messages).toMatchObject([
    { phase: "start", clientName: "main", guildId: "5", mode: "upsert", dryRun: false },
    { phase: "end", report },
    { phase: "start", guildId: undefined, mode: "replace" },
    { phase: "error", error: err },
  ]);
});
