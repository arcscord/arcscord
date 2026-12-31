import { createApp, createClient } from "@arcscord/adapter-discordjs";
import { Client } from "discord.js";
import { afterEach, beforeEach, expect, it } from "vitest";
import { FakeDiscord } from "./fake_discord";

let discord: FakeDiscord;
let native: Client;

beforeEach(async () => {
  discord = await FakeDiscord.create({ token: "111" });
  native = new Client({ intents: [], rest: { makeRequest: discord.makeRequest } });
});

afterEach(async () => {
  await native.destroy();
  await discord.close();
});

function countListeners(): number {
  return native.eventNames().reduce((total, name) => total + native.listenerCount(name as string), 0);
}

it("waits for an external client, then leaves it connected without listeners", async () => {
  const before = countListeners();
  const app = createApp({ clients: [createClient({ native })] });
  const starting = app.start();
  await native.login("token");
  expect((await starting)[0]).toBeNull();
  expect(app.clients.get("main")?.native).toBe(native);

  expect((await app.stop())[0]).toBeNull();
  expect(native.isReady()).toBe(true);
  expect(countListeners()).toBe(before);
  expect(discord.openConnections).toBe(1);

  expect((await app.start())[0]).toBeNull();
  await app.stop();
  expect(countListeners()).toBe(before);
});

it("removes its listeners when an external client never becomes ready", async () => {
  const before = countListeners();
  const app = createApp({ clients: [createClient({ native })], startTimeout: 20 });
  expect((await app.start())[0]?.code).toBe("CLIENT_READY_TIMEOUT");
  expect(countListeners()).toBe(before);
});
