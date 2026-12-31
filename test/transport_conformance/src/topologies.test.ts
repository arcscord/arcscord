import type { ApiModel } from "@arcscord/adapter-api";
import type {
  AppOptions,
  BaseContext,
  Client,
  EventDelivery,
  EventIngress,
  EventSink,
  IncomingEvent,
  LogFunc,
} from "@arcscord/core";
import { createClient as createApiClient } from "@arcscord/adapter-api";
import { createClient as createDiscordJsClient } from "@arcscord/adapter-discordjs";
import { App } from "@arcscord/core";
import { FakeRest } from "@arcscord/core/testing";
import { GatewayIntentBits } from "discord-api-types/v10";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FakeDiscord, shardGuildId } from "./fake_discord";

const TOKEN = "token";
const APPLICATION_ID = "111";
const loggerFunc: LogFunc = () => {};

class RecordingApp extends App<any> {
  received: { id: string; shard: number | undefined }[] = [];

  protected override async dispatch(context: BaseContext<any>, event: { data: { id: string } }): Promise<void> {
    this.received.push({ id: event.data.id, shard: context.shard?.id });
    await context.client.rest.request({ method: "POST", path: `/interactions/${event.data.id}/t/callback`, auth: false });
  }
}

let discord: FakeDiscord;
const running: App<any>[] = [];

beforeEach(async () => {
  discord = await FakeDiscord.create({ [TOKEN]: APPLICATION_ID });
});

afterEach(async () => {
  await Promise.all(running.splice(0).map(app => app.stop()));
  await discord.close();
});

function createApp(options: Partial<AppOptions<any>>): RecordingApp {
  const app = new RecordingApp({ modelId: "api", logger: { loggerFunc }, ...options });
  running.push(app);
  return app;
}

type Sharding = { shardCount: number; shardIds: number[] } | { shardCount?: undefined; shardIds?: undefined };

const direct = [
  {
    modelId: "discordjs",
    create: ({ shardCount, shardIds }: Sharding = {}): Client<any> => createDiscordJsClient({
      token: TOKEN,
      intents: ["Guilds"],
      rest: { makeRequest: discord.makeRequest },
      ...(shardIds ? { shardCount, shards: shardIds } : { shards: "auto" }),
    }),
  },
  {
    modelId: "api",
    create: (sharding: Sharding = {}): Client<any> => createApiClient({
      token: TOKEN,
      intents: GatewayIntentBits.Guilds,
      restOptions: { makeRequest: discord.makeRequest },
      ...sharding,
    }),
  },
];

describe.each(direct)("$modelId with a direct connection", ({ create, modelId }) => {
  it("runs one instance with a single shard", async () => {
    const app = createApp({ modelId, clients: [create()] });
    expect((await app.start())[0]).toBeNull();
    discord.sendInteraction(APPLICATION_ID, { id: "1", guildId: shardGuildId(0, 1) });
    discord.sendInteraction(APPLICATION_ID, { id: "2" });
    await vi.waitFor(() => expect(app.received).toEqual([{ id: "1", shard: 0 }, { id: "2", shard: 0 }]));
  });

  it("splits the shards between two instances", async () => {
    const apps = [[0, 1], [2, 3]].map(shardIds =>
      createApp({ modelId, clients: [create({ shardCount: 4, shardIds })] }));
    for (const app of apps) {
      expect((await app.start())[0]).toBeNull();
    }
    expect(apps.map(app => [...app.clients.get("main")!.shards.keys()].sort())).toEqual([[0, 1], [2, 3]]);

    for (const shardId of [0, 1, 2, 3]) {
      discord.sendInteraction(APPLICATION_ID, { id: `${shardId}`, shardId, guildId: shardGuildId(shardId, 4) });
    }
    await vi.waitFor(() => expect(apps.map(app => app.received.toSorted((a, b) => a.shard! - b.shard!))).toEqual([
      [{ id: "0", shard: 0 }, { id: "1", shard: 1 }],
      [{ id: "2", shard: 2 }, { id: "3", shard: 3 }],
    ]));

    // The other instance keeps its shards.
    await apps[0].stop();
    await vi.waitFor(() => expect(discord.openConnections).toBe(2));
  });

  it("runs every recommended shard in one instance", async () => {
    discord.recommendedShards = 4;
    const app = createApp({ modelId, clients: [create()] });
    expect((await app.start())[0]).toBeNull();
    expect([...app.clients.get("main")!.shards.values()].map(({ count, id, status }) => [id, count, status]).sort())
      .toEqual([0, 1, 2, 3].map(id => [id, 4, "ready"]));

    for (const shardId of [0, 1, 2, 3]) {
      discord.sendInteraction(APPLICATION_ID, { id: `${shardId}`, shardId, guildId: shardGuildId(shardId, 4) });
    }
    await vi.waitFor(() => expect(app.received.map(({ id, shard }) => id === String(shard))).toEqual([true, true, true, true]));
  });

  it("does not time out while shards keep getting ready one after another", async () => {
    discord.recommendedShards = 5;
    discord.readyDelayPerShard = 200;
    const app = createApp({ modelId, clients: [create()], startTimeout: 500 });
    expect((await app.start())[0]).toBeNull();
    expect(app.clients.get("main")!.shards.size).toBe(5);
  });
});

/** Relay delivering each event to one of its workers, like a load balancer or a consumer group. */
class FakeRelay {
  private readonly sinks: EventSink<ApiModel>[] = [];
  private next = 0;

  createIngress(): EventIngress<ApiModel> {
    let own: EventSink<ApiModel> | undefined;
    return {
      start: async (sink) => {
        own = sink;
        this.sinks.push(sink);
      },
      stop: async () => {
        if (own) {
          this.sinks.splice(this.sinks.indexOf(own), 1);
        }
      },
    };
  }

  send(id: string, shardId: number, count: number): Promise<EventDelivery> {
    // Goes through JSON, as it would between two processes.
    const event = JSON.parse(JSON.stringify({
      applicationId: APPLICATION_ID,
      shard: { id: shardId, count },
      event: { name: "INTERACTION_CREATE", data: { id } },
    })) as IncomingEvent<ApiModel>;
    return this.sinks[this.next++ % this.sinks.length].deliver(event);
  }
}

describe("custom Gateway", () => {
  function createWorker(relay: FakeRelay): { app: RecordingApp; rest: FakeRest } {
    const rest = new FakeRest();
    const client = createApiClient({ applicationId: APPLICATION_ID, rest });
    return { app: createApp({ clients: [client], ingress: relay.createIngress() }), rest };
  }

  it.each([1, 4])("feeds one worker from %i shard(s)", async (count) => {
    const relay = new FakeRelay();
    const { app, rest } = createWorker(relay);
    await app.start();
    for (let shard = 0; shard < count; shard++) {
      expect(await relay.send(`${shard}`, shard, count)).toEqual({ status: "handled" });
    }
    expect(app.received).toEqual(Array.from({ length: count }, (_, shard) => ({ id: `${shard}`, shard })));
    expect(rest.requests).toHaveLength(count);
    expect(discord.connections).toBe(0);
  });

  it("balances the events of every shard between workers, and survives the stop of one", async () => {
    const relay = new FakeRelay();
    const workers = [createWorker(relay), createWorker(relay)];
    for (const { app } of workers) {
      await app.start();
    }
    for (const shard of [0, 1, 2, 3]) {
      await relay.send(`${shard}`, shard, 4);
    }
    expect(workers.map(({ app }) => app.received.map(({ shard }) => shard))).toEqual([[0, 2], [1, 3]]);

    await workers[0].app.stop();
    expect(await relay.send("4", 0, 4)).toEqual({ status: "handled" });
    expect(workers[1].app.received.at(-1)).toEqual({ id: "4", shard: 0 });
    expect(workers[1].rest.requests).toHaveLength(3);
  });
});
