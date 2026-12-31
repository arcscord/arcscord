import type { ApiModel } from ".";
import type { CreateClientOptions } from "./client.func";
import { FakeIngress, FakeRest } from "@arcscord/core/testing";
import { REST } from "@discordjs/rest";
import { WebSocketManager } from "@discordjs/ws";
import { describe, expect, it, vi } from "vitest";
import { createApp, createClient } from ".";

describe("createClient", () => {
  it("creates both libraries for a direct connection", () => {
    const client = createClient({ token: "token", intents: 0 });
    expect(client.name).toBe("main");
    expect(client.hasOwnIngress).toBe(true);
    expect(client.native.rest).toBeInstanceOf(REST);
    expect(client.native.ws).toBeInstanceOf(WebSocketManager);
  });

  it("only creates the REST client behind a Gateway service", () => {
    const client = createClient({ applicationId: "1", token: "token" });
    expect(client.hasOwnIngress).toBe(false);
    expect(client.gateway).toBeUndefined();
    expect(client.native.rest).toBeInstanceOf(REST);
    expect(client.native.ws).toBeUndefined();
  });

  it("keeps the data given to the client", () => {
    expect(createClient({ token: "token", intents: 0, data: { kind: "custom" } }).data).toEqual({ kind: "custom" });
  });

  it("rejects incomplete options", () => {
    expect(() => createClient({ intents: 0 } as unknown as CreateClientOptions)).toThrow("requires a token");
    expect(() => createClient({ applicationId: "1" } as unknown as CreateClientOptions)).toThrow("external rest client");
    expect(() => createClient({ token: "token", intents: 0, shardIds: [0, 1] } as unknown as CreateClientOptions))
      .toThrow("shardCount, the total number of shards, is required");
    for (const [shardCount, shardIds] of [[0, [0, 1]], [Number.NaN, [0, 1]], [4, []], [4, [4]], [4, { start: 3, end: 1 }]] as const) {
      expect(() => createClient({ token: "token", intents: 0, shardCount, shardIds } as CreateClientOptions)).toThrow(TypeError);
    }
  });

  it("sends files and binary data as multipart", async () => {
    const makeRequest = vi.fn(async (_url: string, _init: { body?: unknown }) => Response.json({ id: "1" }) as never);
    const client = createClient({ applicationId: "1", token: "token", restOptions: { makeRequest } });
    await client.rest.request({
      method: "POST",
      path: "/channels/1/messages",
      body: { content: "hello" },
      files: [{ name: "a.txt", data: "text" }, { name: "b.bin", data: new Uint8Array([1, 2]) }],
    });
    const form = makeRequest.mock.calls[0][1].body as FormData;
    expect([...form.keys()]).toEqual(["files[0]", "files[1]", "payload_json"]);
    expect((form.get("files[1]") as File).size).toBe(2);
  });
});

it("runs several bots without contacting Discord nor using a token", async () => {
  const ingress = new FakeIngress<ApiModel>();
  const rest = new FakeRest();
  const updatePresence = vi.fn(async () => {});
  const app = createApp({
    clients: [
      createClient({ name: "a", applicationId: "1", rest, gateway: { updatePresence } }),
      createClient({ name: "b", applicationId: "2", rest }),
    ],
    ingress,
    logger: { loggerFunc: () => {} },
  });

  expect((await app.start())[0]).toBeNull();
  const client = app.clients.get("a")!;
  expect(client.native).toEqual({});
  await client.rest.request({ method: "GET", path: "/users/@me" });
  expect(rest.requests).toHaveLength(1);
  expect(client.gateway).toBeDefined();
  expect((await app.stop())[0]).toBeNull();
});
