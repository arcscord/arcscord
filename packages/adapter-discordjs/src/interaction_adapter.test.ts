import type { Option } from "@arcscord/core";
import type { DiscordJsCommand } from ".";
import { Buffer } from "node:buffer";
import { Client as DiscordClient, EmbedBuilder, GuildMember, Message, MessageFlags, Role, TextChannel, User } from "discord.js";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createApp, createClient, createCommand, createSubCommand } from ".";

const TOKEN = "private-interaction-token";
const user = { id: "7", username: "user", discriminator: "0", avatar: null };
const role = { id: "20", name: "role", permissions: "0", position: 1, color: 0, colors: {}, flags: 0 };
const channel = { id: "30", name: "channel", type: 0, permissions: "0" };
const attachment = { id: "40", filename: "a.png", size: 1, url: "https://cdn.test/a.png", proxy_url: "" };
const resolved = {
  users: { [user.id]: user },
  roles: { [role.id]: role },
  channels: { [channel.id]: channel },
  attachments: { [attachment.id]: attachment },
};

/** Discord option types, by value. */
const types = { string: 3, integer: 4, boolean: 5, user: 6, channel: 7, role: 8, mentionable: 9, number: 10, attachment: 11 };

type Request = { method: string; path: string; body: any };

let native: DiscordClient;
let requests: Request[];
let logs: string[];
let respond: (request: Request) => Response;

beforeEach(() => {
  requests = [];
  logs = [];
  respond = ({ path }) => path.endsWith("/callback")
    ? new Response(null, { status: 204 })
    : Response.json({
        id: "900",
        channel_id: "5",
        type: 0,
        content: "sent",
        author: user,
        attachments: [],
        embeds: [],
        mentions: [],
        mention_roles: [],
        components: [],
      });
  native = new DiscordClient({
    intents: [],
    rest: {
      retries: 0,
      makeRequest: async (url, { method, body }) => {
        const data = body instanceof FormData ? body.get("payload_json") : body;
        const request = {
          method: method!,
          path: decodeURIComponent(new URL(url).pathname.replace("/api/v10", "")),
          body: data ? { ...JSON.parse(String(data)), ...(body instanceof FormData && { file: body.get("files[0]") }) } : undefined,
        };
        requests.push(request);
        return respond(request) as never;
      },
    },
  });
  vi.spyOn(native, "isReady").mockReturnValue(true);
});

function cacheGuild(): void {
  (native.guilds as any)._add({ id: "9", name: "guild", roles: [], channels: [], members: [], emojis: [], stickers: [] });
}

/** Starts an App, then makes Discord.js receive the interaction. */
async function receive(command: DiscordJsCommand, options: { data?: object; guild?: boolean; type?: number } = {}): Promise<void> {
  const app = createApp({
    clients: [createClient({ native })],
    commands: [command],
    logger: { loggerFunc: (...args) => void logs.push(args.join(" ")), level: "trace" },
  });
  expect((await app.start())[0]).toBeNull();
  (native as any).actions.InteractionCreate.handle({
    id: "100",
    application_id: "1",
    token: TOKEN,
    type: options.type ?? 2,
    version: 1,
    channel_id: "5",
    channel: { id: "5", type: 1 },
    locale: "fr",
    entitlements: [],
    authorizing_integration_owners: {},
    app_permissions: "0",
    ...(options.guild
      ? { guild_id: "9", member: { user, roles: [], permissions: "0", flags: 0, joined_at: "2024-01-01" } }
      : { user }),
    data: { id: "50", name: "test", type: 1, ...options.data },
  });
  await vi.waitFor(() => expect(logs.join("\n")).toMatch(/(?:command|autocomplete) success|incidentId|event ignored/));
  await app.stop();
}

function option(type: keyof typeof types, value: unknown) {
  return { data: { options: [{ name: "value", type: types[type], value }], resolved } };
}

/** Runs a command with one option, and returns the value it received. */
async function readOption(type: keyof typeof types, received: ReturnType<typeof option>, guild = true): Promise<unknown> {
  const run = vi.fn<(value: unknown) => void>();
  await receive(createCommand({
    name: "test",
    description: "Test",
    options: { value: { type, description: "Value" } as Option },
    run: ctx => run(ctx.options.value),
  }), { ...received, guild });
  return run.mock.calls[0]?.[0];
}

describe("options", () => {
  it.each([
    ["string", "text"],
    ["integer", 0],
    ["number", 0.5],
    ["boolean", false],
  ] as const)("reads a %s", async (type, value) => {
    expect(await readOption(type, option(type, value))).toBe(value);
  });

  it.each([
    ["user", user.id, User],
    ["role", role.id, Role],
    ["channel", channel.id, TextChannel],
    ["mentionable", user.id, User],
    ["mentionable", role.id, Role],
  ] as const)("reads a %s %s as a Discord.js object", async (type, id, expected) => {
    cacheGuild();
    const value = await readOption(type, option(type, id));
    expect(value).toBeInstanceOf(expected);
    expect(value).toMatchObject({ id });
  });

  it("reads an attachment", async () => {
    expect(await readOption("attachment", option("attachment", attachment.id))).toMatchObject({ id: "40", name: "a.png" });
  });

  it("reads a user when the server is not cached", async () => {
    expect(await readOption("mentionable", option("mentionable", user.id))).toBeInstanceOf(User);
  });

  it.each([
    ["role", role.id],
    ["channel", channel.id],
    ["mentionable", role.id],
  ] as const)("refuses a raw %s without fetching it", async (type, id) => {
    expect(await readOption(type, option(type, id))).toBeUndefined();
    expect(logs.join("\n")).toContain("could not be resolved");
    // Only the error message.
    expect(requests.map(({ path }) => path)).toEqual([`/interactions/100/${TOKEN}/callback`]);
  });

  it("refuses a value of another type", async () => {
    await readOption("user", option("string", "text"));
    expect(logs.join("\n")).toContain("does not have the expected type");
  });

  it("checks the type of a channel", async () => {
    cacheGuild();
    const run = vi.fn();
    await receive(createCommand({
      name: "test",
      description: "Test",
      options: { value: { type: "channel", description: "Value", channel_types: ["guildVoice"] } },
      run,
    }), { ...option("channel", channel.id), guild: true });
    expect(run).not.toHaveBeenCalled();
    expect(logs.join("\n")).toContain("is a channel of another type");
  });
});

describe("context", () => {
  it("gives the server and the member when they are cached", async () => {
    cacheGuild();
    const run = vi.fn((ctx: any) => {
      expect(ctx).toMatchObject({ guildId: "9", channelId: "5", locale: "fr" });
      expect(ctx.guild).toBe(native.guilds.cache.get("9"));
      expect(ctx.member).toBe(ctx.guild.members.cache.get("7"));
      expect(ctx.user).toBe(native.users.cache.get("7"));
      expect(ctx.interaction.isChatInputCommand()).toBe(true);
    });
    await receive(createCommand({ name: "test", description: "Test", run }), { guild: true });
    expect(run).toHaveBeenCalledOnce();
    expect(logs.join("\n")).toContain("command success");
  });

  it("gives API data for a server which is not cached, and nothing in a private message", async () => {
    const contexts: any[] = [];
    const command = createCommand({ name: "test", description: "Test", run: ctx => void contexts.push(ctx) });
    await receive(command, { guild: true });
    expect(contexts[0]).toMatchObject({ guildId: "9", guild: null, member: { permissions: "0" } });
    logs = [];
    await receive(command);
    expect(contexts[1]).toMatchObject({ guildId: null, guild: null, member: null });
  });

  it("ignores other interactions, such as an entry point", async () => {
    const run = vi.fn();
    await receive(createCommand({ name: "test", description: "Test", run }), { data: { type: 4 } });
    expect(run).not.toHaveBeenCalled();
    expect(requests).toEqual([]);
  });
});

describe("menus", () => {
  const resolvedMember = { roles: [], permissions: "0", flags: 0, joined_at: "2024-01-01" };
  const target = { ...user, id: "8", username: "target" };

  it.each([
    ["a cached server", { cached: true, guild: true }],
    ["another server", { cached: false, guild: true }],
    ["a private message", { cached: false, guild: false }],
  ])("reads the user of a menu in %s", async (_name, { cached, guild }) => {
    if (cached) {
      cacheGuild();
    }
    const run = vi.fn<(targetUser: unknown, targetMember: unknown) => void>();
    await receive(createCommand({
      user: { name: "Test user" },
      run: (ctx) => {
        run(ctx.targetUser, ctx.targetMember);
        return ctx.reply("Pong");
      },
    }), {
      guild,
      data: {
        name: "Test user",
        type: 2,
        target_id: target.id,
        resolved: { users: { [target.id]: target }, ...(guild && { members: { [target.id]: resolvedMember } }) },
      },
    });

    const [targetUser, targetMember] = run.mock.calls[0];
    expect(targetUser).toBe(native.users.cache.get(target.id));
    if (cached) {
      expect(targetMember).toBeInstanceOf(GuildMember);
    }
    else {
      expect(targetMember).toEqual(guild ? resolvedMember : null);
    }
    expect(requests).toMatchObject([{ body: { type: 4, data: { content: "Pong" } } }]);
  });

  it("reads the message of a menu", async () => {
    const message = {
      id: "60",
      channel_id: "5",
      type: 0,
      content: "Hello",
      author: user,
      attachments: [],
      embeds: [],
      mentions: [],
      mention_roles: [],
      components: [],
    };
    const run = vi.fn<(message: unknown) => void>();
    await receive(createCommand({ message: { name: "Test message" }, run: ctx => run(ctx.targetMessage) }), {
      data: { name: "Test message", type: 3, target_id: message.id, resolved: { messages: { [message.id]: message } } },
    });
    expect(run.mock.calls[0][0]).toBeInstanceOf(Message);
    expect(run.mock.calls[0][0]).toMatchObject({ id: "60", content: "Hello" });
  });
});

describe("subcommands", () => {
  const nested = (options: object[], group?: string): object => ({
    options: group
      ? [{ name: group, type: 2, options: [{ name: "set", type: 1, options }] }]
      : [{ name: "set", type: 1, options }],
  });

  it.each([undefined, "config"])("runs a subcommand with its options, in the group %s", async (group) => {
    const run = vi.fn<(value: string) => void>();
    const set = createSubCommand({
      name: "set",
      description: "Set",
      options: { value: { type: "string", description: "Value", required: true } },
      run: ctx => run(ctx.options.value),
    });
    await receive(createCommand({
      name: "test",
      description: "Test",
      ...(group ? { subCommandGroups: { [group]: { description: "Group", subCommands: [set] } } } : { subCommands: [set] }),
    }), { data: nested([{ name: "value", type: types.string, value: "text" }], group) });
    expect(run).toHaveBeenCalledExactlyOnceWith("text");
  });

  it("suggests choices for a subcommand", async () => {
    const run = vi.fn();
    await receive(createCommand({
      name: "test",
      description: "Test",
      subCommands: [createSubCommand({
        name: "set",
        description: "Set",
        options: {
          count: { type: "integer", description: "Count", autocomplete: true },
          name: { type: "string", description: "Name" },
        },
        autocomplete: {
          count: (ctx) => {
            run(ctx.value, ctx.options);
            return ctx.sendChoices([1]);
          },
        },
        run: () => {},
      })],
    }), {
      type: 4,
      data: nested([
        { name: "name", type: types.string, value: "text" },
        { name: "count", type: types.integer, value: "4", focused: true },
      ]),
    });
    expect(run).toHaveBeenCalledExactlyOnceWith("4", { name: "text" });
    expect(requests).toMatchObject([{ body: { type: 8, data: { choices: [{ name: "1", value: 1 }] } } }]);
  });
});

describe("autocomplete", () => {
  it("sends localized choices once, and reads the other options", async () => {
    const results: unknown[] = [];
    const run = vi.fn();
    await receive(createCommand({
      name: "test",
      description: "Test",
      options: {
        query: { type: "string", description: "Query", autocomplete: true },
        count: { type: "integer", description: "Count" },
        user: { type: "user", description: "User" },
      },
      autocomplete: {
        query: async (ctx) => {
          run(ctx.name, ctx.value, ctx.options);
          const choices = [{ name: "Cat", nameLocalizations: { fr: "Chat" }, value: "cat" }];
          results.push((await ctx.sendChoices(choices))[0], (await ctx.sendChoices(choices))[0]?.metadata);
        },
      },
      run: () => {},
    }), {
      type: 4,
      data: {
        options: [
          { name: "count", type: types.integer, value: "3" },
          { name: "user", type: types.user, value: user.id },
          { name: "query", type: types.string, value: "ca", focused: true },
        ],
      },
    });

    // The number was sent as text.
    expect(run).toHaveBeenCalledExactlyOnceWith("query", "ca", { count: 3 });
    expect(results).toMatchObject([null, { operation: "sendChoices" }]);
    expect(requests).toEqual([{ method: "POST", path: `/interactions/100/${TOKEN}/callback`, body: { type: 8, data: { choices: [{ name: "Cat", name_localizations: { fr: "Chat" }, value: "cat" }] } } }]);
  });
});

describe("replies", () => {
  it("replies with builders and files, then follows up", async () => {
    await receive(createCommand({
      name: "test",
      description: "Test",
      run: async (ctx) => {
        const embed = new EmbedBuilder().setTitle("Builder");
        await ctx.reply({ embeds: [embed, { title: "JSON" }], files: [{ name: "a.txt", attachment: Buffer.from("file") }] });
        expect([ctx.replied, ctx.deferred]).toEqual([true, false]);
        return ctx.followUp("Again", { flags: "Ephemeral" });
      },
    }));

    expect(requests).toMatchObject([
      {
        method: "POST",
        path: `/interactions/100/${TOKEN}/callback`,
        body: { type: 4, data: { embeds: [{ title: "Builder" }, { title: "JSON" }] } },
      },
      { method: "POST", path: `/webhooks/1/${TOKEN}`, body: { content: "Again", flags: MessageFlags.Ephemeral } },
    ]);
    expect(await requests[0].body.file.text()).toBe("file");
    expect(logs.join("\n")).toContain("command success");
  });

  it("defers, edits, then fetches the reply", async () => {
    let fetched: unknown;
    await receive(createCommand({
      name: "test",
      description: "Test",
      defer: "ephemeral",
      run: async (ctx) => {
        expect([ctx.replied, ctx.deferred]).toEqual([false, true]);
        await ctx.editReply("Done");
        [, fetched] = await ctx.fetchReply();
      },
    }));

    expect(requests).toMatchObject([
      { path: `/interactions/100/${TOKEN}/callback`, body: { type: 5, data: { flags: MessageFlags.Ephemeral } } },
      { method: "PATCH", path: `/webhooks/1/${TOKEN}/messages/@original`, body: { content: "Done" } },
      { method: "GET", path: `/webhooks/1/${TOKEN}/messages/@original` },
    ]);
    expect(fetched).toBeInstanceOf(Message);
    expect(logs.join("\n")).toContain("command success");
  });

  it("knows the answers sent directly with the interaction", async () => {
    let result: unknown;
    await receive(createCommand({
      name: "test",
      description: "Test",
      run: async (ctx) => {
        await ctx.interaction.reply("Native");
        expect(ctx.replied).toBe(true);
        [result] = await ctx.reply("Again");
      },
    }));
    expect(result).toMatchObject({ code: "INTERACTION_OPERATION_FAILED", metadata: { operation: "reply" } });
    expect(requests).toHaveLength(1);
    expect(logs.join("\n")).toContain("command success");
  });

  it("returns the errors of Discord without the interaction token", async () => {
    respond = () => Response.json({ code: 10062, message: "Unknown interaction" }, { status: 404 });
    let result: any;
    await receive(createCommand({
      name: "test",
      description: "Test",
      run: async (ctx) => {
        const reply = await ctx.reply("Pong");
        [result] = reply;
        return reply;
      },
    }));
    expect(result.cause).toMatchObject({ code: 10062, url: expect.stringContaining("/interactions/100/[redacted]/callback") });
    // The failed reply, then the failed error message.
    await vi.waitFor(() => expect(requests).toHaveLength(2));
    expect(logs.join("\n")).toContain("Unknown interaction");
    expect(logs.join("\n")).not.toContain(TOKEN);
  });
});
