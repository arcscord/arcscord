import type { AppOptions, ArcModel, BaseContext, Client } from "@arcscord/core";
import { createClient as createApiClient } from "@arcscord/adapter-api";
import { createClient as createDiscordJsClient } from "@arcscord/adapter-discordjs";
import { App } from "@arcscord/core";
import { GatewayOpcodes, PresenceUpdateStatus } from "discord-api-types/v10";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FakeDiscord } from "./fake_discord";

type ClientSettings = { name?: string; token: string };

class RecordingApp<Model extends ArcModel> extends App<Model> {
  received: { context: BaseContext<Model>; event: Model["event"] }[] = [];

  protected override async dispatch(context: BaseContext<Model>, event: Model["event"]): Promise<void> {
    this.received.push({ context, event });
  }
}

const TOKEN_A = "very-private-token-a";
const TOKEN_B = "very-private-token-b";

let discord: FakeDiscord;
let logs: string[];
const running: App<any>[] = [];

beforeEach(async () => {
  discord = await FakeDiscord.create({ [TOKEN_A]: "111", [TOKEN_B]: "222" });
  logs = [];
});

afterEach(async () => {
  await Promise.all(running.splice(0).map(app => app.stop()));
  await discord.close();
});

const adapters = [
  {
    modelId: "discordjs",
    create: ({ name, token }: ClientSettings): Client<any> => createDiscordJsClient({
      name,
      token,
      intents: [],
      rest: { makeRequest: discord.makeRequest },
    }),
  },
  {
    modelId: "api",
    create: ({ name, token }: ClientSettings): Client<any> => createApiClient({
      name,
      token,
      intents: 0,
      restOptions: { makeRequest: discord.makeRequest },
    }),
  },
];

describe.each(adapters)("$modelId transport", ({ create, modelId }) => {
  function createApp(options: Partial<AppOptions<any>>): RecordingApp<any> {
    const app = new RecordingApp<any>({
      modelId,
      logger: { level: "trace", loggerFunc: line => logs.push(String(line)) },
      ...options,
    });
    running.push(app);
    return app;
  }

  it("connects, discovers its identity, stops and restarts", async () => {
    const client = create({ token: TOKEN_A });
    const app = createApp({ clients: [client] });

    expect((await app.start())[0]).toBeNull();
    expect(client.applicationId).toBe("111");
    expect(client.shards.get(0)).toEqual({ id: 0, count: 1, status: "ready" });
    const { native } = client;

    expect((await app.stop())[0]).toBeNull();
    await vi.waitFor(() => expect(discord.openConnections).toBe(0));

    expect((await app.start())[0]).toBeNull();
    expect(client.native).not.toBe(native);
    discord.sendInteraction("111");
    await vi.waitFor(() => expect(app.received).toHaveLength(1));
  });

  it("keeps two bots with a shard 0 apart, for events and REST", async () => {
    const app = createApp({
      clients: [create({ name: "a", token: TOKEN_A }), create({ name: "b", token: TOKEN_B })],
    });
    expect((await app.start())[0]).toBeNull();

    discord.sendInteraction("222");
    await vi.waitFor(() => expect(app.received).toHaveLength(1));
    discord.sendInteraction("111");
    await vi.waitFor(() => expect(app.received).toHaveLength(2));

    expect(app.received.map(({ context }) => context.client.name)).toEqual(["b", "a"]);
    for (const { context } of app.received) {
      expect(context.shard).toEqual({ id: 0, count: 1 });
      expect(await context.client.rest.request({ method: "GET", path: `/channels/${context.client.applicationId}` }))
        .toEqual({ path: `/channels/${context.client.applicationId}` });
    }
    expect(discord.requests.slice(-2).map(({ authorization, path }) => [authorization, path])).toEqual([
      [`Bot ${TOKEN_B}`, "/channels/222"],
      [`Bot ${TOKEN_A}`, "/channels/111"],
    ]);
  });

  it("omits authentication when asked", async () => {
    const client = create({ token: TOKEN_A });
    await client.rest.request({ method: "POST", path: "/interactions/1/abc/callback", auth: false, body: { type: 5 } });
    expect(discord.requests).toEqual([
      { authorization: null, method: "POST", path: "/interactions/1/abc/callback", body: { type: 5 } },
    ]);
  });

  it.each([4004, 4014])("fails promptly when the Gateway refuses the bot with %i", async (code) => {
    discord.refuseWith = code;
    const app = createApp({ clients: [create({ token: TOKEN_A })] });
    const [err] = await app.start();
    expect(err?.code).toBe("CLIENT_START_FAILED");
    expect(String((err?.cause as Error).message)).toContain(String(code));
    app.logger.logError(err);
    expect(logs.join("\n")).not.toContain("very-private");
    await vi.waitFor(() => expect(discord.openConnections).toBe(0));
  });

  it("does not affect the other bots when one is refused in tolerant mode", async () => {
    const app = createApp({
      clients: [create({ name: "a", token: TOKEN_A }), create({ name: "revoked", token: "very-private-revoked" })],
      onClientFailure: "continue",
    });
    const [err, report] = await app.start();
    expect(err).toBeNull();
    expect(report?.failed.map(({ client }) => client.name)).toEqual(["revoked"]);
    discord.sendInteraction("111");
    await vi.waitFor(() => expect(app.received).toHaveLength(1));
    expect(logs.join("\n")).not.toContain("very-private");
  });

  it("leaves no connection when stopped before reaching the Gateway", async () => {
    const app = createApp({ clients: [create({ token: TOKEN_A })] });
    let stopping: Promise<unknown> | undefined;
    discord.onGatewayRequest = () => {
      stopping ??= app.stop();
    };
    expect((await app.start())[0]?.code).toBe("APP_STATE_INVALID");
    expect(await stopping).toEqual([null, true]);
    await new Promise(resolve => setTimeout(resolve, 800));
    expect(discord.openConnections).toBe(0);
  });

  it("leaves no connection when stopped while identifying", async () => {
    discord.silent = true;
    const app = createApp({ clients: [create({ token: TOKEN_A })] });
    const starting = app.start();
    await vi.waitFor(() => expect(discord.payloads).toHaveLength(1));
    const stoppedAt = Date.now();
    expect((await app.stop())[0]).toBeNull();
    expect(Date.now() - stoppedAt).toBeLessThan(1_000);
    expect((await starting)[0]?.code).toBe("APP_STATE_INVALID");
    await new Promise(resolve => setTimeout(resolve, 800));
    expect(discord.openConnections).toBe(0);
    expect(discord.connections).toBe(1);
  });

  it("adds and removes a bot while running", async () => {
    const app = createApp({ clients: [create({ name: "a", token: TOKEN_A })] });
    await app.start();
    expect((await app.clients.add(create({ name: "b", token: TOKEN_B })))[0]).toBeNull();
    expect(discord.openConnections).toBe(2);
    expect((await app.clients.remove("b"))[0]).toBeNull();
    await vi.waitFor(() => expect(discord.openConnections).toBe(1));
    expect(app.clients.get("a")?.state).toBe("running");
  });

  it("updates the presence through the Gateway", async () => {
    const client = create({ token: TOKEN_A });
    await createApp({ clients: [client] }).start();
    const presence = { activities: [], afk: false, since: null, status: PresenceUpdateStatus.Idle };
    await client.gateway?.updatePresence(presence);
    await vi.waitFor(() => expect(discord.payloads).toContainEqual({ op: GatewayOpcodes.PresenceUpdate, d: presence }));
  });
});
