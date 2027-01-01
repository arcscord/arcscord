import type { AnyCommand, App, Client } from "@arcscord/core";
import { Buffer } from "node:buffer";
import { once } from "node:events";
import { inspect } from "node:util";
import * as api from "@arcscord/adapter-api";
import * as discordjs from "@arcscord/adapter-discordjs";
import { ArcscordError, commandDiagnostics } from "@arcscord/core";
import { MessageFlags } from "discord-api-types/v10";
import { EmbedBuilder } from "discord.js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FakeDiscord, INTERACTION_TOKEN, shardGuildId } from "./fake_discord";

const TOKENS: Record<string, string> = { "token-a": "111", "token-b": "222" };
const CALLBACK = `/interactions/100/${INTERACTION_TOKEN}/callback`;
const WEBHOOK = `/webhooks/111/${INTERACTION_TOKEN}`;
/** Server sent by the fake Gateway, so known by Discord.js. */
const CACHED_GUILD = shardGuildId(0, 1);
const USER_TEXT = "private text of the user";

const entities = {
  user: { id: "11", username: "target", discriminator: "0", avatar: null },
  role: { id: "12", name: "role", permissions: "0", position: 1, color: 0, colors: {}, flags: 0 },
  channel: { id: "13", name: "channel", type: 0, permissions: "0" },
  attachment: { id: "14", filename: "a.png", size: 1, url: "https://cdn.test/a.png", proxy_url: "" },
};
const resolved = {
  users: { 11: entities.user },
  roles: { 12: entities.role },
  channels: { 13: entities.channel },
  attachments: { 14: entities.attachment },
};
const target = { user: entities.user, member: { roles: [], permissions: "0", joined_at: "2026-01-01T00:00:00Z" } };
const message = {
  id: "15",
  channel_id: "5",
  type: 0,
  content: "quoted",
  author: entities.user,
  timestamp: "2026-01-01T00:00:00Z",
  attachments: [],
  components: [],
  embeds: [],
  mentions: [],
  mention_roles: [],
};
const optionTypes = { string: 3, integer: 4, boolean: 5, user: 6, channel: 7, role: 8, mentionable: 9, number: 10, attachment: 11 };
type OptionType = keyof typeof optionTypes;

let discord: FakeDiscord;
let logs: string[];
let running: App<any>[];
let diagnostics: any[];
const channels = [commandDiagnostics.execute, commandDiagnostics.autocomplete, commandDiagnostics.publish];
const onDiagnostic = (message: unknown): void => void diagnostics.push(message);

beforeEach(async () => {
  discord = await FakeDiscord.create(TOKENS);
  logs = [];
  running = [];
  diagnostics = [];
  channels.forEach(channel => channel.subscribe(onDiagnostic));
});

afterEach(async () => {
  await Promise.all(running.map(app => app.stop()));
  await discord.close();
  channels.forEach(channel => channel.unsubscribe(onDiagnostic));
  const published = inspect(diagnostics, { depth: 8 });
  expect(published).not.toContain(INTERACTION_TOKEN);
  expect(published).not.toContain(USER_TEXT);
  expect(logs.join("\n")).not.toContain(INTERACTION_TOKEN);
  expect(logs.join("\n")).not.toContain(USER_TEXT);
});

// The scenarios are the same for both models, which their types cannot express.
const adapters = [
  {
    modelId: "discordjs",
    adapter: discordjs as any,
    other: api as any,
    createClient: (token: string, data?: Record<string, unknown>): Client<any> => discordjs.createClient({
      name: token,
      token,
      data,
      intents: [],
      rest: { makeRequest: discord.makeRequest, retries: 0 },
    }),
    file: { name: "a.txt", attachment: Buffer.from("content") },
  },
  {
    modelId: "api",
    adapter: api as any,
    other: discordjs as any,
    createClient: (token: string, data?: Record<string, unknown>): Client<any> => api.createClient({
      name: token,
      token,
      data,
      intents: 0,
      restOptions: { makeRequest: discord.makeRequest, retries: 0 },
    }),
    file: { name: "a.txt", data: "content" },
  },
];

describe.each(adapters)("$modelId commands", ({ adapter, createClient, file, other }) => {
  function ping(definition: object): AnyCommand<any> {
    return adapter.createCommand({ name: "ping", description: "Ping", ...definition });
  }

  function subCommand(name: string, definition: object): unknown {
    return adapter.createSubCommand({ name, description: "Subcommand", ...definition });
  }

  function middleware(name: string, run: (this: any, ctx: any) => unknown): unknown {
    return new class extends adapter.CommandMiddleware {
      readonly name = name;
      run = run;
    }();
  }

  async function start(commands: AnyCommand<any>[], tokens = ["token-a"], options: object = {}): Promise<App<any>> {
    const app: App<any> = adapter.createApp({
      ...options,
      clients: tokens.map(token => createClient(token)),
      commands,
      logger: { level: "trace", loggerFunc: (...args: unknown[]) => void logs.push(args.join(" ")) },
    });
    running.push(app);
    expect((await app.start())[0]).toBeNull();
    discord.requests.length = 0;
    return app;
  }

  /** Starts an App with one command, then uses it. */
  async function use(definition: object, interaction: Parameters<FakeDiscord["sendInteraction"]>[1] = {}): Promise<void> {
    await start([ping(definition)]);
    discord.sendInteraction("111", interaction);
  }

  async function expectSuccess(): Promise<void> {
    await vi.waitFor(() => expect(logs.join("\n")).toMatch(/command success|incidentId/));
    expect(logs.join("\n")).toContain("command success");
  }

  /** Waits for the error message, whose ID must be in the logs. */
  async function expectReport(expected: { method: string; path: string; body: object }): Promise<void> {
    const request = await vi.waitFor(() => {
      const last = discord.requests.at(-1);
      expect(JSON.stringify(last?.body)).toContain("Error ID");
      return last!;
    });
    expect(request).toMatchObject(expected);
    const incidentId = JSON.stringify(request.body).match(/[\da-f-]{36}/)![0];
    expect(logs.join("\n")).toContain(incidentId);
  }

  const reportAsReply = { method: "POST", path: CALLBACK, body: { type: 4, data: { flags: MessageFlags.Ephemeral } } };

  describe("publication", () => {
    it("publishes without starting the client", async () => {
      discord.commands["/applications/111/commands"] = [
        { id: "1", type: 1, name: "ping", description: "Ping" },
        { id: "2", type: 1, name: "old", description: "Old" },
      ];

      const [err, report] = await adapter.publishCommands(createClient("token-a"), { commands: [ping({ run: () => {} })] });
      expect(err).toBeNull();
      expect(report).toEqual({
        created: [],
        updated: [],
        unchanged: [{ type: "slash", name: "ping", id: "1" }],
        deleted: [{ type: "slash", name: "old", id: "2" }],
      });
      expect(discord.requests).toMatchObject([
        { method: "GET", path: "/applications/@me", authorization: "Bot token-a" },
        { method: "GET", path: "/applications/111/commands", authorization: "Bot token-a" },
        { method: "PUT", path: "/applications/111/commands", body: [{ name: "ping" }] },
      ]);
      expect(discord.connections).toBe(0);
    });

    it("recognizes what it published, for every kind of command", async () => {
      const run = (): void => {};
      const choices = [{ name: "One", value: 1, nameLocalizations: { fr: "Un" } }];
      const commands = [
        ping({
          nameLocalizations: { fr: "pong" },
          options: {
            count: { type: "integer", description: "Count", required: true, min_value: 0, choices },
            place: { type: "channel", description: "Place", channel_types: ["guildText"] },
          },
          user: { name: "Ping user" },
          message: { name: "Ping message" },
          run,
        }),
        adapter.createCommand({
          name: "mod",
          description: "Moderation",
          subCommands: [subCommand("ban", { run })],
          subCommandGroups: { config: { description: "Settings", subCommands: [subCommand("set", { run })] } },
        }),
      ];
      const client = createClient("token-a");
      const names = ["slash:ping", "user:Ping user", "message:Ping message", "slash:mod"];
      const publish = async (options: object): Promise<Record<string, string[]>> => {
        const [err, report] = await adapter.publishCommands(client, { commands, guildId: "9", ...options });
        expect(err).toBeNull();
        return Object.fromEntries(Object.entries<{ name: string; type: string }[]>(report)
          .map(([change, list]) => [change, list.map(({ name, type }) => `${type}:${name}`)]));
      };
      const path = "/applications/111/guilds/9/commands";

      expect(await publish({ dryRun: true })).toMatchObject({ created: names });
      expect(discord.commands[path]).toBeUndefined();
      expect(await publish({})).toMatchObject({ created: names });
      const ids = discord.commands[path].map(({ id }) => id);
      expect(await publish({})).toEqual({ created: [], updated: [], unchanged: names, deleted: [] });
      expect(discord.commands[path].map(({ id }) => id)).toEqual(ids);

      const changed = { commands: [ping({ description: "Changed", run })] };
      expect(await publish({ ...changed, mode: "upsert" })).toMatchObject({ updated: ["slash:ping"], deleted: [] });
      expect(discord.commands[path]).toHaveLength(4);
      expect(await publish(changed)).toMatchObject({ unchanged: ["slash:ping"], deleted: names.slice(1) });
      expect(discord.commands[path]).toMatchObject([{ name: "ping", description: "Changed" }]);
    });

    it("tells which commands were published before a failure", async () => {
      discord.respond = ({ body }) => body?.name === "second"
        ? Response.json({ code: 50035, message: "Invalid Form Body" }, { status: 400 })
        : undefined;
      const commands = ["ping", "second", "third"].map(name => ping({ name, run: () => {} }));
      const [err] = await adapter.publishCommands(createClient("token-a"), { commands, mode: "upsert" });
      expect(err).toMatchObject({
        code: "COMMAND_PUBLISH_FAILED",
        metadata: { step: "publish", published: [{ type: "slash", name: "ping" }] },
      });
      expect(discord.commands["/applications/111/commands"]).toMatchObject([{ name: "ping" }]);
    });

    it("explains a refusal of Discord, without the token", async () => {
      discord.respond = () => Response.json({ code: 50001, message: "Missing Access" }, { status: 403 });
      const [err] = await adapter.publishCommands(createClient("token-a"), { commands: [ping({ run: () => {} })], guildId: "9" });
      expect(err).toMatchObject({ code: "COMMAND_PUBLISH_FAILED", metadata: { step: "read-application", guildId: "9" } });
      expect(err.message).toContain("Missing Access");
      // The name of the client is its token here, so only the cause is checked.
      expect(inspect(err.cause, { depth: 10 })).not.toContain("token-a");
    });
  });

  describe("scope", () => {
    it("runs the command of the server where it is published, not where it is used", async () => {
      const used: string[] = [];
      const app = await start([ping({ run: () => void used.push("global") })]);
      expect(app.loadCommands([ping({ run: () => void used.push("server") })], { guilds: ["9"] })[0]).toBeNull();

      discord.sendInteraction("111", { guildId: "9", data: { guild_id: "9" } });
      await vi.waitFor(() => expect(used).toEqual(["server"]));
      discord.sendInteraction("111", { guildId: "9" });
      await vi.waitFor(() => expect(used).toEqual(["server", "global"]));
    });

    it("comes back to the general command once the batch is unloaded", async () => {
      const used: string[] = [];
      const app = await start([ping({ run: () => void used.push("general") })]);
      const [, batch] = app.loadCommands([ping({ run: () => void used.push("specific") })], { clients: ["token-a"] });
      discord.sendInteraction("111", { id: "1" });
      await vi.waitFor(() => expect(used).toEqual(["specific"]));
      batch!.unload();
      discord.sendInteraction("111", { id: "2" });
      await vi.waitFor(() => expect(used).toEqual(["specific", "general"]));
    });

    it("reports a filter which fails, instead of running another command", async () => {
      const run = vi.fn();
      const app = await start([ping({ run })]);
      app.loadCommands([ping({ run })], {
        clients: () => {
          throw new Error("broken filter");
        },
      });
      discord.sendInteraction("111");
      await expectReport(reportAsReply);
      expect(run).not.toHaveBeenCalled();
      expect(logs.join("\n")).toContain("COMMAND_FILTER_FAILED");
    });

    it("gives its commands to a custom bot added, published, then removed while running", async () => {
      const app = await start([ping({ run: (ctx: any) => ctx.reply(`ping ${ctx.client.name}`) })]);
      const branding = ping({ name: "branding", run: (ctx: any) => ctx.reply(`branding ${ctx.client.name}`) });
      app.loadCommands([branding], { clients: client => client.data.kind === "custom" });
      const publish = async (client: Client<any>): Promise<void> => {
        expect((await adapter.publishCommands(client, { commands: app.commandsFor(client) }))[0]).toBeNull();
      };
      /** Uses a command, and returns the answer of the bot. */
      let interactions = 0;
      const answer = async (applicationId: string, name: string): Promise<string> => {
        const id = String(++interactions);
        discord.sendInteraction(applicationId, { id, data: { name } });
        return vi.waitFor(() => {
          const request = discord.requests.find(({ path }) => path.startsWith(`/interactions/${id}/`));
          expect(request).toBeDefined();
          return request!.body.data.content;
        });
      };

      await publish(app.clients.get("token-a")!);
      const [err, custom] = await app.clients.add(createClient("token-b", { kind: "custom" }));
      expect(err).toBeNull();
      await publish(custom!);
      const publishedNames = (): string[][] => ["111", "222"].map(id =>
        discord.commands[`/applications/${id}/commands`].map(({ name }) => name));
      expect(publishedNames()).toEqual([["ping"], ["ping", "branding"]]);

      expect(await answer("222", "branding")).toBe("branding token-b");
      expect(await answer("222", "ping")).toBe("ping token-b");
      expect(await answer("111", "ping")).toBe("ping token-a");
      expect(await answer("111", "branding")).toContain("Error ID");

      expect((await app.clients.remove("token-b"))[0]).toBeNull();
      await vi.waitFor(() => expect(discord.openConnections).toBe(1));
      expect(await answer("111", "ping")).toBe("ping token-a");
      // Removing a bot changes nothing on Discord, so it can come back without being published.
      expect(publishedNames()).toEqual([["ping"], ["ping", "branding"]]);
      expect((await app.clients.add(createClient("token-b", { kind: "custom" })))[0]).toBeNull();
      expect(await answer("222", "branding")).toBe("branding token-b");
    });
  });

  describe("menus", () => {
    const userMenu = { name: "ping", type: 2, target_id: target.user.id };
    const messageMenu = { name: "ping", type: 3, target_id: message.id, resolved: { messages: { [message.id]: message } } };

    it.each<[string, string | undefined, boolean]>([
      ["a private message", undefined, false],
      ["a known server", CACHED_GUILD, true],
      ["an unknown server", "999", true],
      ["a server which the target left", CACHED_GUILD, false],
    ])("gives the target of a user menu in %s", async (_name, guildId, isMember) => {
      let received: any;
      await start([adapter.createCommand({ user: { name: "ping" }, run: (ctx: any) => void (received = ctx) })]);
      discord.sendInteraction("111", {
        guildId,
        data: {
          ...userMenu,
          resolved: { users: { [target.user.id]: target.user }, ...(isMember && { members: { [target.user.id]: target.member } }) },
        },
      });
      await expectSuccess();
      expect(received).toMatchObject({ type: "user", user: { id: "7" }, targetUser: { id: target.user.id, username: "target" } });
      expect(received.targetMember !== null).toBe(isMember);
    });

    it.each([undefined, CACHED_GUILD, "999"])("gives the target of a message menu in the server %s", async (guildId) => {
      let received: any;
      await start([adapter.createCommand({ message: { name: "ping" }, run: (ctx: any) => void (received = ctx) })]);
      discord.sendInteraction("111", { guildId, data: messageMenu });
      await expectSuccess();
      expect(received).toMatchObject({ type: "message", targetMessage: { id: message.id, content: "quoted", author: { id: target.user.id } } });
    });

    it("shares a handler, its middlewares and its defer between surfaces of the same name", async () => {
      await start([ping({
        user: { name: "ping" },
        message: { name: "ping" },
        defer: true,
        use: [middleware("surface", function (ctx) {
          return this.next(ctx.type);
        })],
        run: (ctx: any) => ctx.editReply(ctx.additional.surface),
      })]);
      const interactions = [
        ["slash", {}],
        ["user", { ...userMenu, resolved: { users: { [target.user.id]: target.user } } }],
        ["message", messageMenu],
      ] as const;
      for (const [index, [surface, data]] of interactions.entries()) {
        discord.requests.length = 0;
        discord.sendInteraction("111", { id: String(index), data });
        await vi.waitFor(() => expect(discord.requests).toHaveLength(2));
        expect(discord.requests).toMatchObject([{ body: { type: 5 } }, { method: "PATCH", body: { content: surface } }]);
      }
    });

    it("does not run a command loaded for another surface", async () => {
      const run = vi.fn();
      await use({ run }, { data: messageMenu });
      await expectReport(reportAsReply);
      expect(run).not.toHaveBeenCalled();
      expect(logs.join("\n")).toContain("COMMAND_NOT_FOUND");
    });
  });

  describe("subcommands", () => {
    const userOption = { type: "user", description: "User", required: true };
    const path = (...names: string[]) => (options: object[] = []): object => ({
      name: "mod",
      options: names.reduceRight((children, name, index) =>
        [{ name, type: index === names.length - 1 ? 1 : 2, options: children }], options),
      resolved,
    });

    async function startMod(run: (name: string, ctx: any) => unknown): Promise<void> {
      await start([adapter.createCommand({
        name: "mod",
        description: "Moderation",
        subCommands: [
          subCommand("ban", { options: { user: userOption }, run: (ctx: any) => run("ban", ctx) }),
          subCommand("set", { run: (ctx: any) => run("set", ctx) }),
        ],
        subCommandGroups: {
          config: {
            description: "Settings",
            subCommands: [subCommand("set", {
              options: { user: userOption },
              defer: "ephemeral",
              use: [middleware("value", function () {
                return this.next("config");
              })],
              run: (ctx: any) => run("config set", ctx),
            })],
          },
        },
      })]);
    }

    it("runs each one with its own options, middlewares and defer", async () => {
      const calls: unknown[] = [];
      await startMod((name, ctx) => void calls.push([name, ctx.options.user?.id, ctx.additional.value, ctx.deferred]));
      const option = { name: "user", type: optionTypes.user, value: "11" };
      const interactions = [path("ban")([option]), path("set")(), path("config", "set")([option])];
      for (const [index, data] of interactions.entries()) {
        discord.sendInteraction("111", { id: String(index), data });
        await vi.waitFor(() => expect(calls).toHaveLength(index + 1));
      }
      expect(calls).toEqual([
        ["ban", "11", undefined, false],
        ["set", undefined, undefined, false],
        ["config set", "11", "config", true],
      ]);
      expect(discord.requests).toMatchObject([{ body: { type: 5, data: { flags: MessageFlags.Ephemeral } } }]);
    });

    it.each<[string, object, string]>([
      ["an unknown subcommand", path("missing")(), "COMMAND_NOT_FOUND"],
      ["an unknown group", path("missing", "set")(), "COMMAND_NOT_FOUND"],
      ["the command alone", { name: "mod" }, "COMMAND_NOT_FOUND"],
      ["a missing option", path("ban")(), "required"],
    ])("reports %s", async (_name, data, reason) => {
      const run = vi.fn();
      await startMod(run);
      discord.sendInteraction("111", { data });
      await expectReport(reportAsReply);
      expect(run).not.toHaveBeenCalled();
      expect(logs.join("\n")).toContain(reason);
    });
  });

  describe("autocomplete", () => {
    const options = {
      query: { type: "string", description: "Query", autocomplete: true },
      count: { type: "integer", description: "Count" },
      user: { type: "user", description: "User" },
    };
    const filled = [
      { name: "query", type: optionTypes.string, value: USER_TEXT, focused: true },
      { name: "count", type: optionTypes.integer, value: 2 },
      { name: "user", type: optionTypes.user, value: "11" },
    ];

    /** Types in the option of a command. */
    async function complete(query: (ctx: any) => unknown, definition: object = {}): Promise<void> {
      await use({ options, autocomplete: { query }, run: () => {}, ...definition }, { type: 4, data: { options: filled, resolved } });
    }

    async function expectLog(text: string): Promise<void> {
      await vi.waitFor(() => expect(logs.join("\n")).toContain(text));
    }

    it("suggests choices from the text and the other options, without middlewares", async () => {
      const guard = vi.fn();
      let received: any;
      await complete((ctx) => {
        received = ctx;
        return ctx.sendChoices([{ name: "One", value: "1", nameLocalizations: { fr: "Un" } }, { name: "Two", value: "2" }]);
      }, { defer: true, use: [middleware("guard", guard)] });
      await expectLog("autocomplete success");
      expect(received).toMatchObject({ name: "query", value: USER_TEXT, user: { id: "7" } });
      expect(received.options).toEqual({ count: 2 });
      expect(received.reply).toBeUndefined();
      expect(guard).not.toHaveBeenCalled();
      expect(discord.requests).toMatchObject([{
        authorization: null,
        method: "POST",
        path: CALLBACK,
        body: {
          type: 8,
          data: { choices: [{ name: "One", value: "1", name_localizations: { fr: "Un" } }, { name: "Two", value: "2" }] },
        },
      }]);
    });

    it("completes a numeric option of a subcommand", async () => {
      await start([adapter.createCommand({
        name: "mod",
        description: "Moderation",
        subCommandGroups: {
          config: {
            description: "Settings",
            subCommands: [subCommand("set", {
              options: { level: { type: "integer", description: "Level", autocomplete: true } },
              autocomplete: { level: (ctx: any) => ctx.sendChoices([Number(ctx.value), Number(ctx.value) * 10]) },
              run: () => {},
            })],
          },
        },
      })]);
      const level = { name: "level", type: optionTypes.integer, value: "4", focused: true };
      discord.sendInteraction("111", {
        type: 4,
        data: { name: "mod", options: [{ name: "config", type: 2, options: [{ name: "set", type: 1, options: [level] }] }] },
      });
      await expectLog("autocomplete success");
      expect(discord.requests).toMatchObject([{ body: { type: 8, data: { choices: [{ name: "4", value: 4 }, { name: "40", value: 40 }] } } }]);
    });

    it("sends choices only once, and up to 25", async () => {
      let results: (string | undefined)[] = [];
      await complete(async (ctx) => {
        const tooMany = await ctx.sendChoices(Array.from({ length: 26 }, (_, index) => String(index)));
        const sent = await Promise.all([ctx.sendChoices(["a"]), ctx.sendChoices(["b"])]);
        results = [tooMany, ...sent].map(([err]) => err?.code);
      });
      await expectLog("autocomplete success");
      expect(results).toEqual(["INTERACTION_OPERATION_FAILED", undefined, "INTERACTION_OPERATION_FAILED"]);
      // Discord.js only notes an answer once sent, so the second one can reach Discord, which refuses it.
      expect(discord.requests[0]).toMatchObject({ body: { data: { choices: [{ name: "a", value: "a" }] } } });
    });

    it.each<[string, (ctx: any) => unknown]>([
      ["a returned failure", ctx => ctx.error(createFailure())],
      ["an exception", () => { throw createFailure(); }],
    ])("only logs %s", async (_name, fail) => {
      await complete(fail);
      await expectLog("expected failure");
      expect(discord.requests).toHaveLength(0);
    });

    it("only logs choices refused by Discord", async () => {
      discord.respond = ({ path }) => path === CALLBACK
        ? Response.json({ code: 10062, message: "Unknown interaction" }, { status: 404 })
        : undefined;
      await complete(ctx => ctx.sendChoices(["a"]));
      await expectLog("Unknown interaction");
      expect(discord.requests).toHaveLength(1);
    });
  });

  describe("options", () => {
    /** Uses a command with one option, and returns the values given to it. */
    async function useOption(option: { type: OptionType; [key: string]: unknown }, value?: unknown, guildId?: string) {
      const run = vi.fn((_value: any) => {});
      await use({
        options: { value: { description: "Value", ...option } },
        run: (ctx: any) => run(ctx.options.value),
      }, {
        guildId,
        data: value === undefined
          ? {}
          : { options: [{ name: "value", type: optionTypes[option.type], value }], resolved },
      });
      return run;
    }

    it.each<[OptionType, unknown]>([
      ["string", "text"],
      ["integer", 0],
      ["number", 0.5],
      ["boolean", false],
    ])("reads a %s", async (type, value) => {
      const run = await useOption({ type, required: true }, value);
      await expectSuccess();
      expect(run).toHaveBeenCalledExactlyOnceWith(value);
    });

    it.each<[OptionType, string]>([
      ["user", "11"],
      ["role", "12"],
      ["channel", "13"],
      ["mentionable", "11"],
      ["mentionable", "12"],
      ["attachment", "14"],
    ])("reads a %s with the ID %s", async (type, id) => {
      const run = await useOption({ type }, id, CACHED_GUILD);
      await expectSuccess();
      expect(run.mock.calls[0][0]).toMatchObject({ id });
    });

    it.each(Object.keys(optionTypes) as OptionType[])("leaves a missing %s undefined", async (type) => {
      const run = await useOption({ type });
      await expectSuccess();
      expect(run).toHaveBeenCalledExactlyOnceWith(undefined);
    });

    it.each<[string, Parameters<typeof useOption>[0], unknown]>([
      ["required", { type: "user", required: true }, undefined],
      ["is out of range", { type: "string", max_length: 3 }, USER_TEXT],
      ["is out of range", { type: "integer", min_value: 2 }, 1],
      ["is not one of the choices", { type: "string", choices: ["a", "b"] }, USER_TEXT],
      ["is a channel of another type", { type: "channel", channel_types: ["guildVoice"] }, "13"],
      ["could not be resolved", { type: "role" }, "404"],
      ["could not be resolved", { type: "channel" }, "404"],
    ])("refuses an option which %s", async (message, option, value) => {
      const run = await useOption(option, value, CACHED_GUILD);
      await expectReport(reportAsReply);
      expect(run).not.toHaveBeenCalled();
      expect(logs.join("\n")).toContain(message);
      expect(discord.requests).toHaveLength(1);
    });
  });

  describe("replies", () => {
    it("sends a text, then JSON, a builder and a file", async () => {
      await use({
        run: async (ctx: any) => {
          await ctx.reply("Pong", { flags: MessageFlags.Ephemeral });
          return ctx.followUp({ embeds: [{ title: "JSON" }, new EmbedBuilder().setTitle("Builder")], files: [file] });
        },
      });
      await expectSuccess();
      expect(discord.requests).toMatchObject([
        { authorization: null, method: "POST", path: CALLBACK, body: { type: 4, data: { content: "Pong", flags: 64 } } },
        {
          authorization: null,
          method: "POST",
          path: WEBHOOK,
          body: { embeds: [{ title: "JSON" }, { title: "Builder" }] },
          files: [{ name: "a.txt", content: "content" }],
        },
      ]);
    });

    it("sends a file in the first reply and in an edit", async () => {
      await use({
        run: async (ctx: any) => {
          await ctx.reply({ files: [file] });
          return ctx.editReply({ content: "Edited", files: [file] });
        },
      });
      await expectSuccess();
      const files = [{ name: "a.txt", content: "content" }];
      expect(discord.requests).toMatchObject([
        { path: CALLBACK, body: { type: 4 }, files },
        { method: "PATCH", path: `${WEBHOOK}/messages/@original`, body: { content: "Edited" }, files },
      ]);
    });

    it.each([[true, false], ["ephemeral", true]] as const)("defers with %j, then edits, follows up and fetches", async (defer, ephemeral) => {
      const states: boolean[][] = [];
      let message: any;
      await use({
        defer,
        run: async (ctx: any) => {
          states.push([ctx.deferred, ctx.replied]);
          await ctx.editReply("Done");
          states.push([ctx.deferred, ctx.replied]);
          await ctx.followUp("More");
          [, message] = await ctx.fetchReply();
        },
      });
      await expectSuccess();
      expect(states).toEqual([[true, false], [true, true]]);
      expect(message.id).toBe("900");
      expect(discord.requests).toMatchObject([
        { path: CALLBACK, body: { type: 5 } },
        { method: "PATCH", path: `${WEBHOOK}/messages/@original`, body: { content: "Done" } },
        { method: "POST", path: WEBHOOK, body: { content: "More" } },
        { method: "GET", path: `${WEBHOOK}/messages/@original` },
      ]);
      expect(discord.requests[0].body.data.flags === MessageFlags.Ephemeral).toBe(ephemeral);
    });

    it("returns an error for a second reply, even simultaneous", async () => {
      let results: (string | undefined)[] = [];
      await use({
        run: async (ctx: any) => {
          const replies = [...await Promise.all([ctx.reply("First"), ctx.reply("Second")]), await ctx.reply("Third")];
          results = replies.map(([err]) => err?.code);
        },
      });
      await expectSuccess();
      expect(results).toEqual([undefined, "INTERACTION_OPERATION_FAILED", "INTERACTION_OPERATION_FAILED"]);
    });

    it("can reply again after a message which could not be built", async () => {
      const toJSON = (): never => {
        throw new Error("invalid embed");
      };
      let failure: any;
      await use({
        run: async (ctx: any) => {
          [failure] = await ctx.reply({ embeds: [{ toJSON }] });
          return ctx.reply("Valid");
        },
      });
      await expectSuccess();
      expect(failure).toMatchObject({ code: "INTERACTION_OPERATION_FAILED", metadata: { operation: "reply" } });
      expect(discord.requests).toMatchObject([{ body: { data: { content: "Valid" } } }]);
    });

    it("reports a reply refused by Discord", async () => {
      discord.respond = ({ body }) => body?.data?.content === "Refused"
        ? Response.json({ code: 50035, message: "Invalid Form Body" }, { status: 400 })
        : undefined;
      await use({ run: (ctx: any) => ctx.reply("Refused") });
      await expectReport(reportAsReply);
      expect(logs.join("\n")).toContain("Invalid Form Body");
    });
  });

  describe("middlewares", () => {
    it("runs them in order and gives their values", async () => {
      const calls: string[] = [];
      let additional: unknown;
      await use({
        use: [
          middleware("first", function () {
            calls.push("first");
            return this.next(1);
          }),
          middleware("second", async function () {
            calls.push("second");
            return this.next({ two: 2 });
          }),
        ],
        run: (ctx: any) => {
          calls.push("run");
          additional = ctx.additional;
        },
      });
      await expectSuccess();
      expect(calls).toEqual(["first", "second", "run"]);
      expect(additional).toEqual({ first: 1, second: { two: 2 } });
    });

    it("stops when one cancels", async () => {
      const run = vi.fn();
      await use({
        use: [middleware("guard", function (ctx) {
          return this.cancel(ctx.reply("Not allowed"));
        })],
        run,
      });
      await vi.waitFor(() => expect(logs.join("\n")).toContain("command cancelled"));
      expect(run).not.toHaveBeenCalled();
      expect(discord.requests).toMatchObject([{ body: { data: { content: "Not allowed" } } }]);
    });

    it.each<[string, (this: any) => unknown]>([
      ["fails", function () { return this.fail(createFailure()); }],
      ["throws", () => { throw createFailure(); }],
    ])("reports one which %s", async (_name, guard) => {
      const run = vi.fn();
      await use({ use: [middleware("guard", guard)], run });
      await expectReport(reportAsReply);
      expect(run).not.toHaveBeenCalled();
      expect(logs.join("\n")).toContain("expected failure");
    });
  });

  describe("failures", () => {
    describe.each<[string, (ctx: any) => unknown]>([
      ["returned failure", ctx => ctx.error(createFailure())],
      ["exception", () => { throw createFailure(); }],
    ])("%s", (_name, fail) => {
      it("is reported before any reply", async () => {
        await use({ run: fail });
        await expectReport(reportAsReply);
        expect(logs.join("\n")).toContain("expected failure");
      });

      it("is reported in a deferred reply", async () => {
        await use({ defer: true, run: fail });
        await expectReport({ method: "PATCH", path: `${WEBHOOK}/messages/@original`, body: {} });
      });

      it("is reported after a reply", async () => {
        await use({
          run: async (ctx: any) => {
            await ctx.reply("Working");
            return fail(ctx);
          },
        });
        await expectReport({ method: "POST", path: WEBHOOK, body: { flags: MessageFlags.Ephemeral } });
      });
    });

    it.each<[string, object, object[]]>([
      ["a reply", {}, [{ path: CALLBACK, body: { type: 4, data: { content: "fr", flags: MessageFlags.Ephemeral } } }]],
      ["a deferred reply", { defer: true }, [
        { path: CALLBACK, body: { type: 5 } },
        { method: "PATCH", path: `${WEBHOOK}/messages/@original`, body: { content: "fr" } },
      ]],
    ])("sends a custom message with a file as %s", async (_name, definition, requests) => {
      const errorMessage = ({ locale }: any): object => ({ content: locale, files: [file], flags: MessageFlags.Ephemeral });
      await start([ping({ ...definition, run: (ctx: any) => ctx.error(createFailure()) })], undefined, { errorMessage });
      discord.sendInteraction("111");
      await vi.waitFor(() => expect(discord.requests).toHaveLength(requests.length));
      expect(discord.requests).toMatchObject(requests);
      expect(discord.requests.at(-1)!.files).toEqual([{ name: "a.txt", content: "content" }]);
    });

    it("runs the execution handlers around known and unknown commands", async () => {
      const outcomes: unknown[] = [];
      const handler = async (execution: any, next: () => Promise<any>): Promise<unknown> => {
        const outcome = await next();
        outcomes.push([execution.commandName, execution.client.name, outcome.exit.status]);
        return outcome;
      };
      await start([ping({ run: () => {} })], undefined, { executionHandlers: [handler], errorMessage: false });
      discord.sendInteraction("111", { id: "1" });
      await vi.waitFor(() => expect(outcomes).toHaveLength(1));
      discord.sendInteraction("111", { id: "2", data: { name: "missing" } });
      await vi.waitFor(() => expect(logs.join("\n")).toContain("COMMAND_NOT_FOUND"));
      expect(outcomes).toEqual([["ping", "token-a", "success"], ["missing", "token-a", "failure"]]);
      expect(discord.requests).toHaveLength(0);
    });

    it("reports an unknown command", async () => {
      await use({ run: () => {} }, { data: { name: "missing" } });
      await expectReport(reportAsReply);
      expect(logs.join("\n")).toContain("COMMAND_NOT_FOUND");
    });

    it("does not insist when Discord no longer knows the interaction", async () => {
      discord.respond = ({ path }) => path === CALLBACK
        ? Response.json({ code: 10062, message: "Unknown interaction" }, { status: 404 })
        : undefined;
      const run = vi.fn();
      await use({ defer: true, run });
      await vi.waitFor(() => expect(logs.join("\n")).toContain("Unknown interaction"));
      expect(run).not.toHaveBeenCalled();
      expect(discord.requests).toHaveLength(1);
    });
  });

  it("gives methods which can be taken out of the context", async () => {
    const states: unknown[] = [];
    await use({
      run: async (ctx: any) => {
        const { inGuild, ok, reply } = ctx;
        states.push(ctx.replied, inGuild());
        await reply("Pong");
        states.push(ctx.replied);
        return ok("done");
      },
    });
    await expectSuccess();
    expect(states).toEqual([false, false, true]);
  });

  describe("stop", () => {
    /** Waits until the App stops, then answers. */
    const answerLate = async (ctx: any): Promise<unknown> => {
      await once(ctx.signal, "abort");
      await ctx.editReply(ctx.client.name);
      return ctx.followUp("Done");
    };

    async function expectStarted(count: number): Promise<void> {
      await vi.waitFor(() => expect(diagnostics.filter(({ phase }) => phase === "start")).toHaveLength(count));
    }

    it("lets a command answer, then closes the connection and can start again", async () => {
      const app = await start([ping({ defer: true, run: answerLate })]);
      for (const id of ["1", "2"]) {
        discord.requests.length = 0;
        discord.sendInteraction("111", { id });
        await vi.waitFor(() => expect(discord.requests).toHaveLength(1));
        expect(await app.stop()).toEqual([null, true]);
        expect(discord.requests).toMatchObject([
          { body: { type: 5 } },
          { method: "PATCH", body: { content: "token-a" } },
          { method: "POST", path: WEBHOOK, body: { content: "Done" } },
        ]);
        await vi.waitFor(() => expect(discord.openConnections).toBe(0));
        expect((await app.start())[0]).toBeNull();
      }
      expect(logs.join("\n")).not.toContain("still in progress");
    });

    it("lets an autocomplete answer", async () => {
      const app = await start([ping({
        options: { query: { type: "string", description: "Query", autocomplete: true } },
        autocomplete: {
          query: async (ctx: any) => {
            await once(ctx.signal, "abort");
            return ctx.sendChoices(["a"]);
          },
        },
        run: () => {},
      })]);
      discord.sendInteraction("111", { type: 4, data: { options: [{ name: "query", type: 3, value: "", focused: true }] } });
      await expectStarted(1);
      expect(await app.stop()).toEqual([null, true]);
      expect(discord.requests).toMatchObject([{ path: CALLBACK, body: { type: 8 } }]);
    });

    it("does not run the commands received meanwhile", async () => {
      const end = Promise.withResolvers<void>();
      const run = vi.fn(() => end.promise);
      const app = await start([ping({ run })]);
      discord.sendInteraction("111", { id: "1" });
      await expectStarted(1);
      const stopped = app.stop();
      discord.sendInteraction("111", { id: "2" });
      await new Promise(resolve => setTimeout(resolve, 50));
      end.resolve();
      expect(await stopped).toEqual([null, true]);
      expect(run).toHaveBeenCalledOnce();
    });

    it("gives up a command which never ends", async () => {
      const app = await start([ping({ run: () => new Promise(() => {}) })], undefined, { stopTimeout: 50 });
      discord.sendInteraction("111");
      await expectStarted(1);
      expect(await app.stop()).toEqual([null, true]);
      await vi.waitFor(() => expect(discord.openConnections).toBe(0));
      expect(logs.join("\n")).toContain("still in progress after 50ms");
    });

    it("waits for the commands of a removed bot, while the other one works", async () => {
      const app = await start([
        ping({ defer: true, run: answerLate }),
        ping({ name: "fast", run: (ctx: any) => ctx.reply(ctx.client.name) }),
      ], ["token-a", "token-b"]);
      discord.sendInteraction("222", { id: "1" });
      await vi.waitFor(() => expect(discord.requests).toHaveLength(1));
      expect((await app.clients.remove("token-b"))[0]).toBeNull();
      expect(discord.requests.slice(1)).toMatchObject([{ body: { content: "token-b" } }, { body: { content: "Done" } }]);
      await vi.waitFor(() => expect(discord.openConnections).toBe(1));

      discord.sendInteraction("111", { id: "2", data: { name: "fast" } });
      await vi.waitFor(() => expect(discord.requests).toHaveLength(4));
      expect(discord.requests[3]).toMatchObject({ body: { data: { content: "token-a" } } });
    });
  });

  it("publishes diagnostics about commands, autocomplete and publication", async () => {
    await start([ping({
      options: { query: { type: "string", description: "Query", autocomplete: true } },
      autocomplete: { query: (ctx: any) => ctx.sendChoices([]) },
      run: (ctx: any) => ctx.error(createFailure()),
    })]);
    discord.sendInteraction("111", { guildId: CACHED_GUILD });
    await expectReport(reportAsReply);
    discord.sendInteraction("111", {
      id: "101",
      type: 4,
      data: { options: [{ name: "query", type: optionTypes.string, value: USER_TEXT, focused: true }] },
    });
    await vi.waitFor(() => expect(diagnostics).toHaveLength(4));
    await adapter.publishCommands(createClient("token-a"), { commands: [ping({ run: () => {} })] });

    const origin = { commandName: "ping", clientName: "token-a", shardId: 0, userId: "7", channelId: "5" };
    expect(diagnostics).toMatchObject([
      { ...origin, phase: "start", type: "slash", interactionId: "100", guildId: CACHED_GUILD },
      { ...origin, phase: "error", status: "failure", error: { message: "expected failure" }, incidentId: expect.any(String) },
      { ...origin, phase: "start", optionName: "query", interactionId: "101", guildId: null },
      { ...origin, phase: "end", optionName: "query" },
      { phase: "start", clientName: "token-a", mode: "replace", dryRun: false },
      { phase: "end", report: { created: [{ type: "slash", name: "ping" }] } },
    ]);
  });

  it("runs in private messages, and in known or unknown servers", async () => {
    const contexts: any[] = [];
    await start([ping({ run: (ctx: any) => void contexts.push(ctx) })]);
    for (const [index, guildId] of [undefined, CACHED_GUILD, "999"].entries()) {
      discord.sendInteraction("111", { id: `${index}`, guildId });
      await vi.waitFor(() => expect(contexts).toHaveLength(index + 1));
    }

    expect(contexts.map(ctx => [ctx.guildId, ctx.inGuild(), ctx.member !== null])).toEqual([
      [null, false, false],
      [CACHED_GUILD, true, true],
      ["999", true, true],
    ]);
    for (const ctx of contexts) {
      expect(ctx).toMatchObject({ user: { id: "7" }, channelId: "5", locale: "fr" });
    }
  });

  it("answers with the bot which received the command", async () => {
    await start([ping({
      run: async (ctx: any) => {
        await ctx.reply(ctx.client.name);
        return ctx.followUp(ctx.client.name);
      },
    })], ["token-a", "token-b"]);

    for (const [id, applicationId, name] of [["1", "222", "token-b"], ["2", "111", "token-a"]]) {
      discord.requests.length = 0;
      discord.sendInteraction(applicationId, { id });
      await vi.waitFor(() => expect(discord.requests).toHaveLength(2));
      expect(discord.requests).toMatchObject([
        { path: `/interactions/${id}/${INTERACTION_TOKEN}/callback`, body: { data: { content: name } } },
        { path: `/webhooks/${applicationId}/${INTERACTION_TOKEN}`, body: { content: name } },
      ]);
    }
  });

  it("loads commands while running, but not those of the other adapter", async () => {
    const app = await start([]);
    const run = vi.fn();
    const foreign = other.createCommand({ name: "foreign", description: "Foreign", run });
    expect(app.loadCommands([ping({ run }), foreign])[0]?.metadata.rule).toBe("model-mismatch");
    expect(app.loadCommands([ping({ run })])[0]).toBeNull();
    discord.sendInteraction("111");
    await vi.waitFor(() => expect(run).toHaveBeenCalledOnce());
  });
});

function createFailure(): ArcscordError {
  return new ArcscordError({ code: "CLIENT_NOT_FOUND", message: "expected failure", metadata: { clientName: "a" } });
}
