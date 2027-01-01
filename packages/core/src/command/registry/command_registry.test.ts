import type { ArcModel } from "../../model";
import type { CommandScope } from "./command_scope.type";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ArcLogger, Client, createCommandFactory } from "../..";
import { createFakeTransport } from "../../testing";
import { validateCommand } from "../definition/command_validation";
import { CommandRegistry } from "./command_registry.class";

const createCommand = createCommandFactory<ArcModel>("test");
function run(): void {}

let logs: string[];
let registry: CommandRegistry;

beforeEach(() => {
  logs = [];
  registry = new CommandRegistry("test", new ArcLogger("test", line => logs.push(String(line)), { level: "trace", format: "json" }));
});

function createClient(name: string, data?: Record<string, unknown>): Client {
  return new Client<ArcModel>({ name, data, transport: createFakeTransport<ArcModel>({ modelId: "test", native: {} }) });
}

/** The description identifies the command which is found. */
function ping(description: string, definition: object = {}) {
  return createCommand({ name: "ping", description, run, ...definition });
}

function load(description: string, scope?: CommandScope) {
  const [err, batch] = registry.load([ping(description)], scope);
  expect(err).toBeNull();
  return batch!;
}

function find(client: Client, guildId: string | null = null): string | undefined {
  return registry.find(client, "slash", "ping", guildId)?.slash?.description;
}

const main = createClient("main");
const custom = createClient("bot-42", { kind: "custom" });
const isCustom = (client: Client): boolean => client.data.kind === "custom";

describe("find", () => {
  it("prefers the most precise scope, whatever the loading order", () => {
    load("everywhere");
    load("guild", { guilds: ["1"] });
    load("client", { clients: ["main"] });
    load("custom", { clients: isCustom });
    load("guild and client", { guilds: ["1", "2"], clients: ["main"] });

    expect(find(main)).toBe("client");
    expect(find(main, "1")).toBe("guild and client");
    expect(find(main, "3")).toBe("client");
    expect(find(custom)).toBe("custom");
    expect(find(custom, "1")).toBe("guild");
    expect(find(createClient("other"), "2")).toBe("everywhere");
    expect(logs).toEqual([]);
  });

  it("does not offer the command of a server elsewhere", () => {
    load("guild", { guilds: ["1"] });
    expect(find(main)).toBeUndefined();
    expect(find(main, "2")).toBeUndefined();
  });

  it("only calls the filters of the requested command", () => {
    const filter = vi.fn(() => false);
    load("filtered", { clients: filter });
    registry.find(main, "slash", "other", null);
    registry.find(main, "user", "ping", null);
    expect(filter).not.toHaveBeenCalled();
    expect(find(main)).toBeUndefined();
    expect(filter).toHaveBeenCalledExactlyOnceWith(main);
  });

  it("uses the first command when several filters match, and warns once", () => {
    load("first", { clients: isCustom });
    load("second", { clients: () => true });
    load("third", { clients: ["bot-42"] });
    expect([find(custom), find(custom)]).toEqual(["first", "first"]);
    expect(logs).toHaveLength(1);
    expect(logs[0]).toContain("several commands named");
  });

  it.each<[string, () => unknown]>([
    ["throws", () => { throw new Error("broken filter"); }],
    ["is asynchronous", async () => false],
  ])("fails when a filter %s", (_name, clients) => {
    load("filtered", { clients: clients as () => boolean });
    load("everywhere");
    expect(() => find(main)).toThrow(expect.objectContaining({
      code: "COMMAND_FILTER_FAILED",
      metadata: { commandName: "ping", clientName: "main" },
    }));
    expect(() => registry.list(main)).toThrow("client filter");
  });
});

describe("load", () => {
  const filter = (): boolean => true;
  it.each<[CommandScope | undefined, CommandScope | undefined]>([
    [undefined, {}],
    [{ guilds: ["1", "2"] }, { guilds: ["2", "3"] }],
    [{ clients: ["a", "b"] }, { clients: ["b"] }],
    [{ guilds: ["1"], clients: ["a"] }, { guilds: ["1"], clients: ["a"] }],
    [{ clients: filter }, { clients: filter }],
  ])("refuses the same name for %j and %j", (first, second) => {
    load("first", first);
    expect(registry.load([ping("second")], second)[0]?.metadata.rule).toBe("command-name-unique");
  });

  it.each<[CommandScope | undefined, CommandScope]>([
    [undefined, { guilds: ["1"] }],
    [{ guilds: ["1"] }, { guilds: ["2"] }],
    [{ clients: ["a"] }, { clients: ["b"] }],
    [{ clients: ["a"] }, { clients: filter }],
    [{ guilds: ["1"], clients: ["a"] }, { guilds: ["2"], clients: ["a"] }],
  ])("accepts the same name for %j and %j", (first, second) => {
    load("first", first);
    load("second", second);
  });

  it("refuses a name twice in one batch", () => {
    expect(registry.load([ping("a"), ping("b")], { clients: filter })[0]?.metadata.rule).toBe("command-name-unique");
    expect(registry.list(main)).toEqual([]);
  });

  it.each<[string, CommandScope]>([
    ["scope-empty", { guilds: [] }],
    ["scope-empty", { clients: [] }],
    ["scope-guild-invalid", { guilds: ["1", undefined as unknown as string] }],
    ["scope-guild-invalid", { guilds: ["guild"] }],
  ])("refuses a scope breaking %s", (rule, scope) => {
    expect(registry.load([ping("a")], scope)[0]?.metadata.rule).toBe(rule);
  });
});

describe("unload", () => {
  it("only removes its own commands, once", () => {
    const everywhere = load("everywhere");
    const branding = load("branding", { clients: isCustom });
    expect(find(custom)).toBe("branding");

    branding.unload();
    expect(find(custom)).toBe("everywhere");
    everywhere.unload();
    expect(find(custom)).toBeUndefined();

    load("again");
    everywhere.unload();
    expect(find(custom)).toBe("again");
  });
});

describe("list", () => {
  it("separates global commands from those of a server", () => {
    load("everywhere");
    load("custom", { clients: isCustom });
    load("guild", { guilds: ["1"] });
    const list = (client: Client, guildId?: string) => registry.list(client, guildId).map(({ slash }) => slash?.description);

    expect(list(main)).toEqual(["everywhere"]);
    expect(list(custom)).toEqual(["custom"]);
    expect(list(custom, "1")).toEqual(["guild"]);
    expect(list(custom, "2")).toEqual([]);
  });

  it("leaves out the autocomplete of a slash command which is replaced", () => {
    registry.load([ping("shared", {
      user: { name: "Ping" },
      options: { query: { type: "string", description: "Query", autocomplete: true } },
      autocomplete: { query: () => {} },
    })]);
    load("custom", { clients: isCustom });
    for (const command of registry.list(custom)) {
      expect(validateCommand(command, "test")).toBeUndefined();
    }
  });

  it("only keeps the surfaces which another command does not replace", () => {
    const shared = ping("shared", { user: { name: "Ping" } });
    registry.load([shared]);
    load("custom", { clients: isCustom });

    expect(registry.list(main)).toEqual([shared]);
    expect(registry.list(main)[0]).toBe(shared);
    expect(registry.list(custom)).toEqual([
      expect.objectContaining({ slash: { name: "ping", description: "custom" } }),
      { modelId: "test", slash: undefined, user: { name: "Ping" }, run },
    ]);
  });
});
