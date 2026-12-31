import type { Client } from "@arcscord/core";
import { inspect } from "node:util";
import { createClient as createApiClient } from "@arcscord/adapter-api";
import { createClient as createDiscordJsClient } from "@arcscord/adapter-discordjs";
import { App } from "@arcscord/core";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { FakeDiscord } from "./fake_discord";

const TOKEN = "very-secret-token";

let discord: FakeDiscord;
let app: App<any> | undefined;

beforeEach(async () => {
  discord = await FakeDiscord.create({ [TOKEN]: "111" });
});

afterEach(async () => {
  await app?.stop();
  app = undefined;
  await discord.close();
});

const adapters = [
  {
    modelId: "discordjs",
    create: (): Client<any> => createDiscordJsClient({
      token: TOKEN,
      intents: ["Guilds"],
      rest: { makeRequest: discord.makeRequest },
    }),
  },
  {
    modelId: "api",
    create: (): Client<any> => createApiClient({
      token: TOKEN,
      intents: 1,
      restOptions: { makeRequest: discord.makeRequest },
    }),
  },
];

describe.each(adapters)("$modelId", ({ create, modelId }) => {
  it("never reveals the token when a client is inspected", async () => {
    const client = create();
    const expectNoToken = (): void => {
      const { native } = client;
      // Everything reachable by console.log(), whatever its depth.
      for (const value of [client, app, native, native.rest, native.ws]) {
        expect(inspect(value, { depth: Infinity, maxArrayLength: null, maxStringLength: null }).includes(TOKEN)).toBe(false);
      }
      expect(inspect(client, { depth: Infinity, showHidden: true }).includes(TOKEN)).toBe(false);
    };

    expectNoToken();
    app = new App<any>({ modelId, clients: [client], logger: { loggerFunc: () => {} } });
    expect((await app.start())[0]).toBeNull();
    expectNoToken();
    await app.stop();
    expect((await app.start())[0]).toBeNull();
    expectNoToken();
  });

  it("stops at once when a client is added right before", async () => {
    app = new App<any>({ modelId, logger: { loggerFunc: () => {} } });
    await app.start();
    const before = performance.now();
    const adding = app.clients.add(create());
    expect((await app.stop())[0]).toBeNull();
    expect((await adding)[0]).not.toBeNull();
    expect(performance.now() - before).toBeLessThan(1_000);
    expect(discord.connections).toBe(0);
  });

  it("rejects a presence update which cannot be sent", async () => {
    const client = create();
    app = new App<any>({ modelId, clients: [client], logger: { loggerFunc: () => {} } });
    expect((await app.start())[0]).toBeNull();
    const presence = { status: "idle", afk: false, since: null, activities: [] } as never;
    await expect(client.gateway!.updatePresence(presence)).resolves.toBeUndefined();
    await expect(client.gateway!.updatePresence(presence, 7)).rejects.toThrow(RangeError);

    await app.stop();
    await expect(client.gateway!.updatePresence(presence, 0)).rejects.toThrow();
  });
});
