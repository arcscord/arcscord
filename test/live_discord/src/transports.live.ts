import type { APIApplication, APIGatewayBotInfo } from "discord-api-types/v10";
import { setTimeout as sleep } from "node:timers/promises";
import { inspect } from "node:util";
import { createClient as createApiClient } from "@arcscord/adapter-api";
import { afterEach, describe, expect, it } from "vitest";
import {
  adapters,
  bots,
  CHANNEL_ID,
  checkMessages,
  connect,
  createApp,
  expectNoToken,
  GUILD_ID,
  guildShard,
  logs,
  startApp,
  stopApps,
} from "./live";

afterEach(async () => {
  await stopApps();
  expectNoToken(logs.join("\n"));
});

it.each(bots)("$name is ready for these checks", async ({ id, token }) => {
  const { rest } = createApiClient({ applicationId: id, token });
  const application = await rest.request({ method: "GET", path: "/applications/@me" }) as APIApplication;
  expect(application.id).toBe(id);
  expect(await rest.request({ method: "GET", path: `/channels/${CHANNEL_ID}` })).toMatchObject({ guild_id: GUILD_ID });
  const gateway = await rest.request({ method: "GET", path: "/gateway/bot" }) as APIGatewayBotInfo;
  expect(gateway.session_start_limit.remaining).toBeGreaterThan(50);
});

describe.each(adapters)("$modelId", ({ create, modelId }) => {
  const [first, second, third] = bots;

  it("starts, sends requests, stops and restarts one bot", async () => {
    const client = create(first);
    const app = createApp({ modelId, clients: [client] });

    for (let run = 0; run < 2; run++) {
      await startApp(app, [first]);
      expect(client.applicationId).toBe(first.id);
      expect([...client.shards.values()]).toEqual([{ id: 0, count: 1, status: "ready" }]);
      await client.gateway!.updatePresence({ status: "idle" as never, afk: false, since: null, activities: [] });
      await checkMessages(client, first);
      expectNoToken(inspect([client, client.native, client.native.ws], { depth: Infinity, maxArrayLength: null }));

      expect((await app.stop())[0]).toBeNull();
      expect(client.shards.size).toBe(0);
    }
  });

  it("runs three bots in one App", async () => {
    const app = createApp({ modelId, clients: bots.map(bot => create(bot)) });
    await startApp(app, bots);
    await Promise.all(bots.map(bot => checkMessages(app.clients.get(bot.name)!, bot)));
  });

  it("runs every shard in one instance", async () => {
    const client = create(second, { shardCount: 2 });
    const app = createApp({ modelId, clients: [client] });
    await startApp(app, [second]);
    expect([...client.shards.values()].map(({ count, id, status }) => [id, count, status]).sort())
      .toEqual([[0, 2, "ready"], [1, 2, "ready"]]);
    if (modelId === "discordjs") {
      expect(client.native.guilds.cache.get(GUILD_ID)?.shardId).toBe(guildShard(2));
    }
  });

  it("splits the shards between two instances", async () => {
    const instances = [0, 1].map(id =>
      createApp({ modelId, clients: [create(third, { shardCount: 2, shardIds: [id] })] }));
    for (const app of instances) {
      await startApp(app, [third]);
    }
    expect(instances.map(app => [...app.clients.get(third.name)!.shards.keys()])).toEqual([[0], [1]]);
    if (modelId === "discordjs") {
      const owners = instances.map(app => app.clients.get(third.name)!.native.guilds.cache.has(GUILD_ID));
      expect(owners).toEqual([0, 1].map(id => id === guildShard(2)));
    }

    await instances[0].stop();
    expect(instances[1].clients.get(third.name)!.shards.get(1)?.status).toBe("ready");
  });

  it("adds and removes a bot while the App is running", async () => {
    const app = createApp({ modelId, clients: [create(first)] });
    await startApp(app, [first]);
    expect((await connect([second], () => app.clients.add(create(second))))[0]).toBeNull();
    await checkMessages(app.clients.get(second.name)!, second);
    expect((await app.clients.remove(second.name))[0]).toBeNull();
    await checkMessages(app.clients.get(first.name)!, first);
  });

  it("keeps the valid bots when another token is refused", async () => {
    const invalid = { ...second, name: "invalid", token: "invalid" };
    const strict = createApp({ modelId, clients: [create(invalid)] });
    expect((await strict.start())[0]?.code).toBe("CLIENT_START_FAILED");

    const tolerant = createApp({ modelId, clients: [create(third), create(invalid)], onClientFailure: "continue" });
    const [failure, report] = await connect([third], () => tolerant.start());
    expect(failure).toBeNull();
    expect(report!.started.map(({ name }) => name)).toEqual([third.name]);
    expect(report!.failed.map(({ client }) => client.name)).toEqual(["invalid"]);
  });

  it("fails when the Gateway refuses the intents", async () => {
    const app = createApp({ modelId, clients: [create(first, {}, 2 ** 30)] });
    const [failure] = await connect([first], () => app.start());
    expect(failure?.code).toBe("CLIENT_START_FAILED");
    expect(String(failure?.cause)).toContain("4013");
  });

  it.each([0, 200, 600])("does not connect after a stop %i ms into the start", async (delay) => {
    const client = create(second);
    const app = createApp({ modelId, clients: [client] });
    await connect([second], async () => {
      const starting = app.start();
      await sleep(delay);
      const before = performance.now();
      expect((await app.stop())[0]).toBeNull();
      expect(performance.now() - before).toBeLessThan(6_000);
      expect((await starting)[0]?.code).toBe("APP_STATE_INVALID");
      // A defect of @discordjs/ws would reconnect after 500 ms.
      await sleep(2_500);
    });
    expect(client.shards.size).toBe(0);
    if (modelId === "discordjs") {
      expect(client.native.isReady()).toBe(false);
    }
    else {
      expect([...(await client.native.ws.fetchStatus()).values()].filter(status => status !== 0)).toEqual([]);
    }
  });
});
