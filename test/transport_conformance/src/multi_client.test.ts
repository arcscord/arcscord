import type { ApiModel } from "@arcscord/adapter-api";
import type { AppOptions, BaseContext, Client, EventDelivery, EventIngress, EventSink } from "@arcscord/core";
import { createClient as createApiClient } from "@arcscord/adapter-api";
import { createClient as createDiscordJsClient } from "@arcscord/adapter-discordjs";
import { App } from "@arcscord/core";
import { FakeIngress, FakeRest } from "@arcscord/core/testing";
import { GatewayIntentBits } from "discord-api-types/v10";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FakeDiscord, shardGuildId } from "./fake_discord";

const TOKENS: Record<string, string> = { a: "token-a", b: "token-b", c: "token-c" };
const IDS: Record<string, string> = { a: "111", b: "222", c: "333" };

/** Records `client:shard` and answers through the REST client of the origin. */
class RecordingApp extends App<any> {
  received: string[] = [];

  protected override async dispatch(context: BaseContext<any>): Promise<void> {
    this.received.push(`${context.client.name}:${context.shard?.id}`);
    await context.client.rest.request({ method: "POST", path: `/channels/${context.client.applicationId}/messages` });
  }
}

let discord: FakeDiscord;
const running: App<any>[] = [];

beforeEach(async () => {
  discord = await FakeDiscord.create(Object.fromEntries(Object.keys(TOKENS).map(bot => [TOKENS[bot], IDS[bot]])));
});

afterEach(async () => {
  await Promise.all(running.splice(0).map(app => app.stop()));
  await discord.close();
});

async function startApp(options: Partial<AppOptions<any>>): Promise<RecordingApp> {
  const app = new RecordingApp({ modelId: "api", logger: { loggerFunc: () => {} }, ...options });
  running.push(app);
  expect((await app.start())[0]).toBeNull();
  return app;
}

type BotOptions = { name?: string } & ({ shardCount: number; shardIds: number[] } | { shardCount?: undefined; shardIds?: undefined });

const adapters = [
  {
    modelId: "discordjs",
    create: (bot: string, { name = bot, shardCount, shardIds }: BotOptions = {}): Client<any> => createDiscordJsClient({
      name,
      token: TOKENS[bot],
      intents: ["Guilds"],
      rest: { makeRequest: discord.makeRequest },
      ...(shardIds ? { shardCount, shards: shardIds } : { shards: "auto" }),
    }),
  },
  {
    modelId: "api",
    create: (bot: string, { name = bot, ...sharding }: BotOptions = {}): Client<any> => createApiClient({
      name,
      token: TOKENS[bot],
      intents: GatewayIntentBits.Guilds,
      restOptions: { makeRequest: discord.makeRequest },
      ...sharding,
    }),
  },
];

function sendToShards(bot: string, count: number): void {
  for (let shardId = 0; shardId < count; shardId++) {
    discord.sendInteraction(IDS[bot], { shardId, guildId: shardGuildId(shardId, count) });
  }
}

/** Every answer must use the token of the bot which received the event. */
function expectOwnTokens(): void {
  const answers = discord.requests.filter(({ path }) => path.endsWith("/messages"));
  expect(answers.length).toBeGreaterThan(0);
  for (const { authorization, path } of answers) {
    const bot = Object.keys(IDS).find(key => path.includes(IDS[key]))!;
    expect(authorization).toBe(`Bot ${TOKENS[bot]}`);
  }
}

describe.each(adapters)("$modelId with several direct clients", ({ create, modelId }) => {
  it("runs bots with different shard counts in one instance", async () => {
    Object.assign(discord.shardsByApplication, { [IDS.a]: 4, [IDS.b]: 1, [IDS.c]: 2 });
    const app = await startApp({ modelId, clients: ["a", "b", "c"].map(bot => create(bot)) });
    expect([...app.clients].map(client => client.shards.size)).toEqual([4, 1, 2]);

    sendToShards("a", 4);
    sendToShards("b", 1);
    sendToShards("c", 2);
    await vi.waitFor(() => expect(app.received.toSorted()).toEqual(["a:0", "a:1", "a:2", "a:3", "b:0", "c:0", "c:1"]));
    expectOwnTokens();
  });

  it("splits the shards of every bot between two instances", async () => {
    const instances = await Promise.all([[0], [1]].map(shardIds => startApp({
      modelId,
      clients: ["a", "b"].map(bot => create(bot, { shardCount: 2, shardIds })),
    })));
    sendToShards("a", 2);
    sendToShards("b", 2);
    await vi.waitFor(() => expect(instances.map(app => app.received.toSorted()))
      .toEqual([["a:0", "b:0"], ["a:1", "b:1"]]));
    expectOwnTokens();
  });

  it("dedicates one instance to each bot", async () => {
    const instances = await Promise.all(["a", "b"].map(bot => startApp({ modelId, clients: [create(bot)] })));
    sendToShards("a", 1);
    sendToShards("b", 1);
    await vi.waitFor(() => expect(instances.map(app => app.received)).toEqual([["a:0"], ["b:0"]]));
  });

  it("splits one bot into several clients of the same App", async () => {
    const app = await startApp({
      modelId,
      clients: [
        create("a", { name: "a-first", shardCount: 2, shardIds: [0] }),
        create("a", { name: "a-second", shardCount: 2, shardIds: [1] }),
      ],
    });
    sendToShards("a", 2);
    await vi.waitFor(() => expect(app.received.toSorted()).toEqual(["a-first:0", "a-second:1"]));
  });

  it("keeps the other bots when a token is revoked at runtime", async () => {
    const app = await startApp({ modelId, clients: [create("a"), create("b")] });
    discord.disconnect(IDS.a, 4004);
    await vi.waitFor(() => expect(app.clients.get("a")!.shards.get(0)?.status).toBe("disconnected"));

    sendToShards("b", 1);
    await vi.waitFor(() => expect(app.received).toEqual(["b:0"]));
    expect((await app.clients.remove("a"))[0]).toBeNull();
    expect((await app.clients.add(create("a")))[0]).toBeNull();
    sendToShards("a", 1);
    await vi.waitFor(() => expect(app.received).toEqual(["b:0", "a:0"]));
  });
});

it("runs a Discord.js App and an API App in the same process", async () => {
  const [native, api] = await Promise.all([
    startApp({ modelId: "discordjs", clients: [adapters[0].create("a")] }),
    startApp({ modelId: "api", clients: [adapters[1].create("b")] }),
  ]);
  sendToShards("a", 1);
  sendToShards("b", 1);
  await vi.waitFor(() => expect([native.received, api.received]).toEqual([["a:0"], ["b:0"]]));
  expectOwnTokens();
});

describe("custom Gateway with several bots", () => {
  const remote = (bot: string, rest = new FakeRest()): Client<ApiModel> =>
    createApiClient({ name: bot, applicationId: IDS[bot], rest });

  const incoming = (bot: string, shardId: number, count: number): any => ({
    applicationId: IDS[bot],
    shard: { id: shardId, count },
    event: { name: "INTERACTION_CREATE", data: { id: "1" } },
  });

  it("mixes a direct bot and relayed bots in one App", async () => {
    const ingress = new FakeIngress<ApiModel>();
    const rest = new FakeRest();
    const app = await startApp({ clients: [adapters[1].create("a"), remote("b", rest), remote("c", rest)], ingress });

    sendToShards("a", 1);
    await vi.waitFor(() => expect(app.received).toEqual(["a:0"]));
    await ingress.emit(incoming("b", 0, 1));
    await ingress.emit(incoming("c", 3, 4));
    expect(app.received).toEqual(["a:0", "b:0", "c:3"]);
    expect(rest.requests.map(({ path }) => path)).toEqual(["/channels/222/messages", "/channels/333/messages"]);

    // The shared ingress cannot act as a bot which has its own connection.
    expect(await ingress.emit(incoming("a", 0, 1))).toEqual({ status: "rejected", reason: "unknown-client" });
  });

  it("balances several bots between workers, and retries when a worker does not know a bot", async () => {
    const sinks: EventSink<ApiModel>[] = [];
    const createIngress = (): EventIngress<ApiModel> => ({
      start: async sink => void sinks.push(sink),
      stop: async () => {},
    });
    const workers = [
      await startApp({ clients: [remote("a"), remote("b")], ingress: createIngress() }),
      await startApp({ clients: [remote("a"), remote("b")], ingress: createIngress() }),
    ];
    let next = 0;
    const send = async (event: any): Promise<EventDelivery[]> => {
      const deliveries: EventDelivery[] = [];
      for (let attempt = 0; attempt < sinks.length; attempt++) {
        const delivery = await sinks[next++ % sinks.length].deliver(event);
        deliveries.push(delivery);
        if (delivery.status !== "rejected") {
          break;
        }
      }
      return deliveries;
    };

    for (const [bot, shard] of [["a", 0], ["b", 0], ["a", 1], ["b", 1]] as const) {
      await send(incoming(bot, shard, 2));
    }
    expect(workers.map(app => app.received)).toEqual([["a:0", "a:1"], ["b:0", "b:1"]]);

    // The new bot only exists in the second worker so far.
    await workers[1].clients.add(remote("c"));
    expect((await send(incoming("c", 0, 1))).map(({ status }) => status)).toEqual(["rejected", "handled"]);
    expect(workers[1].received.at(-1)).toBe("c:0");
  });
});
