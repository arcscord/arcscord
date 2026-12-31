import type { Option, RestClient, RestRequest } from "@arcscord/core";
import type { ApiCommand, ApiModel } from ".";
import { FakeIngress, FakeRest } from "@arcscord/core/testing";
import { MessageFlags } from "discord-api-types/v10";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createApp, createClient, createCommand } from ".";

const TOKEN = "private-interaction-token";
const CALLBACK = `/interactions/100/${TOKEN}/callback`;
const WEBHOOK = `/webhooks/1/${TOKEN}`;

const user = { id: "7", username: "user" };
const role = { id: "20", name: "role" };
const channel = { id: "30", name: "channel", type: 0 };
const attachment = { id: "40", filename: "a.png" };
const resolved = {
  users: { [user.id]: user },
  roles: { [role.id]: role },
  channels: { [channel.id]: channel },
  attachments: { [attachment.id]: attachment },
};

/** Discord option types, by value. */
const types = { string: 3, integer: 4, boolean: 5, user: 6, channel: 7, role: 8, mentionable: 9, number: 10, attachment: 11 };

let rest: FakeRest;
let logs: string[];

beforeEach(() => {
  rest = new FakeRest();
  logs = [];
});

type ReceiveOptions = { data?: object; guild?: boolean; type?: number; rest?: RestClient };

/** Runs a command in an App without any connection to Discord. */
async function receive(command: ApiCommand, options: ReceiveOptions = {}): Promise<void> {
  const ingress = new FakeIngress<ApiModel>();
  const app = createApp({
    clients: [createClient({ applicationId: "1", rest: options.rest ?? rest })],
    commands: [command],
    ingress,
    logger: { loggerFunc: (...args) => void logs.push(args.join(" ")), level: "trace" },
  });
  expect((await app.start())[0]).toBeNull();
  const delivery = await ingress.emit({
    applicationId: "1",
    event: {
      name: "INTERACTION_CREATE",
      data: {
        id: "100",
        application_id: "1",
        token: TOKEN,
        type: options.type ?? 2,
        channel: { id: "5", type: 0 },
        locale: "fr",
        ...(options.guild ? { guild_id: "9", member: { user, permissions: "0" } } : { user }),
        data: { id: "50", name: "test", type: 1, ...options.data },
      } as unknown as ApiModel["event"]["data"],
    },
  });
  expect(delivery).toEqual({ status: "handled" });
  await app.stop();
}

/** Runs a command with one option, and returns the value it received. */
async function readOption(type: keyof typeof types, value: unknown, options: { sentAs?: number; resolved?: object } = {}): Promise<unknown> {
  const run = vi.fn<(value: unknown) => void>();
  await receive(createCommand({
    name: "test",
    description: "Test",
    options: { value: { type, description: "Value" } as Option },
    run: ctx => run(ctx.options.value),
  }), {
    data: {
      options: [{ name: "value", type: options.sentAs ?? types[type], value }],
      resolved: "resolved" in options ? options.resolved : resolved,
    },
  });
  return run.mock.calls[0]?.[0];
}

describe("options", () => {
  it.each([
    ["string", "text", "text"],
    ["integer", 0, 0],
    ["number", 0.5, 0.5],
    ["boolean", false, false],
    ["user", user.id, user],
    ["role", role.id, role],
    ["channel", channel.id, channel],
    ["mentionable", user.id, user],
    ["mentionable", role.id, role],
    ["attachment", attachment.id, attachment],
  ] as const)("reads a %s %j", async (type, value, expected) => {
    expect(await readOption(type, value)).toBe(expected);
  });

  it.each(["user", "role", "channel", "mentionable", "attachment"] as const)("refuses a %s without its data", async (type) => {
    for (const data of [undefined, {}]) {
      expect(await readOption(type, "1", { resolved: data })).toBeUndefined();
    }
    expect(logs.join("\n")).toContain("could not be resolved");
    // Only the error messages.
    expect(rest.requests.map(({ path }) => path)).toEqual([CALLBACK, CALLBACK]);
  });

  it("refuses a value of another type, or a subcommand", async () => {
    await readOption("user", "text", { sentAs: types.string });
    await readOption("string", undefined, { sentAs: 1 });
    expect(logs.join("\n").match(/does not have the expected type/g)?.length).toBeGreaterThanOrEqual(2);
  });

  it("checks the type of a channel", async () => {
    const run = vi.fn();
    await receive(createCommand({
      name: "test",
      description: "Test",
      options: { value: { type: "channel", description: "Value", channel_types: ["guildVoice"] } },
      run,
    }), { data: { options: [{ name: "value", type: types.channel, value: channel.id }], resolved } });
    expect(run).not.toHaveBeenCalled();
    expect(logs.join("\n")).toContain("is a channel of another type");
  });
});

describe("context", () => {
  it("gives the data of a server and of a private message", async () => {
    const contexts: unknown[] = [];
    const command = createCommand({ name: "test", description: "Test", run: ctx => void contexts.push(ctx) });
    await receive(command, { guild: true });
    await receive(command);
    expect(contexts).toMatchObject([
      { user, guildId: "9", channelId: "5", locale: "fr", channel: { id: "5" }, member: { user, permissions: "0" } },
      { user, guildId: null, channelId: "5", channel: { id: "5" }, member: null },
    ]);
  });

  it.each([
    ["an autocomplete", { type: 4 }],
    ["a user command", { data: { type: 2 } }],
  ])("ignores %s", async (_name, options) => {
    const run = vi.fn();
    await receive(createCommand({ name: "test", description: "Test", run }), options);
    expect(run).not.toHaveBeenCalled();
    expect(rest.requests).toEqual([]);
  });
});

describe("replies", () => {
  function createTest(run: Parameters<typeof createCommand>[0]["run"], defer?: "ephemeral" | true): ApiCommand {
    return createCommand({ name: "test", description: "Test", defer, run });
  }

  it("replies with builders and files, then follows up", async () => {
    const toJSON = vi.fn(() => ({ title: "Builder" }));
    const files = [{ name: "a.txt", data: "file" }];
    await receive(createTest(async (ctx) => {
      await ctx.reply({ embeds: [{ toJSON }, { title: "JSON" }], files, allowed_mentions: { parse: [] } });
      expect([ctx.replied, ctx.deferred]).toEqual([true, false]);
      return ctx.followUp("Again", { flags: MessageFlags.Ephemeral });
    }));

    expect(rest.requests).toEqual([
      {
        method: "POST",
        path: CALLBACK,
        auth: false,
        body: { type: 4, data: { embeds: [{ title: "Builder" }, { title: "JSON" }], allowed_mentions: { parse: [] } } },
        files,
      },
      { method: "POST", path: WEBHOOK, auth: false, body: { content: "Again", flags: 64 }, files: undefined },
    ]);
    expect(toJSON).toHaveBeenCalledOnce();
    expect(logs.join("\n")).toContain("command success");
  });

  it("defers, edits, then fetches the reply", async () => {
    const message = { id: "900" };
    rest = new FakeRest(({ method }) => method === "GET" ? message : undefined);
    await receive(createTest(async (ctx) => {
      expect([ctx.replied, ctx.deferred]).toEqual([false, true]);
      await ctx.editReply({ content: "Done", embeds: null });
      expect(ctx.replied).toBe(true);
      expect(await ctx.fetchReply()).toEqual([null, message]);
    }, "ephemeral"));

    expect(rest.requests).toMatchObject([
      { method: "POST", path: CALLBACK, auth: false, body: { type: 5, data: { flags: 64 } } },
      { method: "PATCH", path: `${WEBHOOK}/messages/@original`, auth: false, body: { content: "Done", embeds: null } },
      { method: "GET", path: `${WEBHOOK}/messages/@original`, auth: false },
    ]);
    expect(logs.join("\n")).toContain("command success");
  });

  it("sends a single first answer, even with simultaneous calls", async () => {
    await receive(createTest(async (ctx) => {
      const results = await Promise.all([ctx.reply("First"), ctx.reply("Second"), ctx.deferReply()]);
      expect(results.map(([err]) => err?.code)).toEqual([undefined, "INTERACTION_OPERATION_FAILED", "INTERACTION_OPERATION_FAILED"]);
      expect((await ctx.reply("Third"))[0]).not.toBeNull();
    }));
    expect(rest.requests).toMatchObject([{ body: { data: { content: "First" } } }]);
    expect(logs.join("\n")).toContain("command success");
  });

  it("refuses to edit or follow up before the first answer", async () => {
    await receive(createTest(async (ctx) => {
      expect((await ctx.editReply("a"))[0]).not.toBeNull();
      expect((await ctx.followUp("a"))[0]).not.toBeNull();
    }));
    expect(rest.requests).toEqual([]);
    expect(logs.join("\n")).toContain("command success");
  });

  it("can answer again after a failed answer", async () => {
    let failures = 1;
    rest = new FakeRest(() => {
      if (failures-- > 0) {
        throw new Error("Invalid message");
      }
    });
    await receive(createTest(async (ctx) => {
      expect((await ctx.reply("Invalid"))[0]).not.toBeNull();
      expect(ctx.replied).toBe(false);
      return ctx.reply("Valid");
    }));
    expect(rest.requests).toHaveLength(2);
    expect(logs.join("\n")).toContain("command success");
  });

  it("hides the interaction token from the errors of @discordjs/rest", async () => {
    const requests: string[] = [];
    const direct = createClient({
      applicationId: "1",
      token: "token",
      restOptions: {
        makeRequest: async (url, { headers }) => {
          requests.push(url);
          expect(new Headers(headers as Record<string, string>).has("authorization")).toBe(false);
          return Response.json({ code: 10062, message: "Unknown interaction" }, { status: 404 }) as never;
        },
      },
    });
    let result: any;
    await receive(createTest(async (ctx) => {
      const reply = await ctx.reply("Pong");
      [result] = reply;
      return reply;
    }), { rest: { request: (request: RestRequest) => direct.rest.request(request) } });

    expect(result.cause).toMatchObject({ code: 10062, url: expect.stringContaining("/interactions/100/[redacted]/callback") });
    // The failed reply, then the failed error message.
    expect(requests).toHaveLength(2);
    expect(logs.join("\n")).toContain("Unknown interaction");
    expect(logs.join("\n")).not.toContain(TOKEN);
  });
});
