import type { AnyCommand, App, Client } from "@arcscord/core";
import { Buffer } from "node:buffer";
import { inspect } from "node:util";
import * as api from "@arcscord/adapter-api";
import * as discordjs from "@arcscord/adapter-discordjs";
import { ArcscordError } from "@arcscord/core";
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
const optionTypes = { string: 3, integer: 4, boolean: 5, user: 6, channel: 7, role: 8, mentionable: 9, number: 10, attachment: 11 };
type OptionType = keyof typeof optionTypes;

let discord: FakeDiscord;
let logs: string[];
let running: App<any>[];

beforeEach(async () => {
  discord = await FakeDiscord.create(TOKENS);
  logs = [];
  running = [];
});

afterEach(async () => {
  await Promise.all(running.map(app => app.stop()));
  await discord.close();
  expect(logs.join("\n")).not.toContain(INTERACTION_TOKEN);
  expect(logs.join("\n")).not.toContain(USER_TEXT);
});

// The scenarios are the same for both models, which their types cannot express.
const adapters = [
  {
    modelId: "discordjs",
    adapter: discordjs as any,
    other: api as any,
    createClient: (token: string): Client<any> => discordjs.createClient({
      name: token,
      token,
      intents: [],
      rest: { makeRequest: discord.makeRequest, retries: 0 },
    }),
    file: { name: "a.txt", attachment: Buffer.from("content") },
  },
  {
    modelId: "api",
    adapter: api as any,
    other: discordjs as any,
    createClient: (token: string): Client<any> => api.createClient({
      name: token,
      token,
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

  function middleware(name: string, run: (this: any, ctx: any) => unknown): unknown {
    return new class extends adapter.CommandMiddleware {
      readonly name = name;
      run = run;
    }();
  }

  async function start(commands: AnyCommand<any>[], tokens = ["token-a"]): Promise<App<any>> {
    const app: App<any> = adapter.createApp({
      clients: tokens.map(createClient),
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
      const saved = [{ id: "1", type: 1, name: "ping", description: "Ping" }, { id: "2", type: 1, name: "old", description: "Old" }];
      discord.respond = ({ method, path }) => {
        if (path === "/applications/@me") {
          return Response.json({ id: "111" });
        }
        return path === "/applications/111/commands" ? Response.json(method === "GET" ? saved : [saved[0]]) : undefined;
      };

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
