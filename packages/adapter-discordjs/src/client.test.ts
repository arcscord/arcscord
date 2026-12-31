import type { CreateClientOptions } from "./client.func";
import { Client as DiscordClient } from "discord.js";
import { describe, expect, it, vi } from "vitest";
import { createApp, createClient } from ".";

describe("createClient", () => {
  it("owns a native client before the start", () => {
    const client = createClient({ name: "bot", applicationId: "1", token: "token", intents: ["Guilds"] });
    expect(client.name).toBe("bot");
    expect(client.applicationId).toBe("1");
    expect(client.native).toBeInstanceOf(DiscordClient);
    expect(client.native.options.intents.has("Guilds")).toBe(true);
  });

  it("keeps the data given to the client", () => {
    expect(createClient({ token: "token", intents: [], data: { kind: "custom" } }).data).toEqual({ kind: "custom" });
  });

  it("requires a token", () => {
    expect(() => createClient({ intents: [] } as unknown as CreateClientOptions)).toThrow("requires a token");
  });

  it.each([[[0, 1]], [2]])("requires the total number of shards with shards %j", (shards) => {
    expect(() => createClient({ token: "token", intents: [], shards } as unknown as CreateClientOptions))
      .toThrow("shardCount, the total number of shards, is required");
  });

  it.each([[0, [0, 1]], [Number.NaN, [0, 1]], [4, []], [4, 4], [0, "auto"]])("refuses a total of %j with shards %j", (shardCount, shards) => {
    expect(() => createClient({ token: "token", intents: [], shardCount, shards } as CreateClientOptions)).toThrow(TypeError);
  });

  it("accepts an undefined total of shards", () => {
    const client = createClient({ token: "token", intents: [], shardCount: undefined });
    expect(client.native.options.shardCount).toBe(1);
  });

  it("sends REST requests before the connection", async () => {
    const makeRequest = vi.fn(async (_url: string, _init: { headers?: unknown }) => Response.json({ id: "1" }) as never);
    const client = createClient({ token: "Bot token", intents: [], rest: { makeRequest } });
    expect(await client.rest.request({ method: "GET", path: "/users/@me" })).toEqual({ id: "1" });
    expect(new Headers(makeRequest.mock.calls[0][1].headers as Record<string, string>).get("authorization"))
      .toBe("Bot token");
  });

  it("uses an external native client", () => {
    const native = new DiscordClient({ intents: [] });
    const app = createApp({ clients: [createClient({ native })], logger: { loggerFunc: () => {} } });
    expect(app.clients.get("main")?.native).toBe(native);
  });
});
