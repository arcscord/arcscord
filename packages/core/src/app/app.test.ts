import type { BaseContext, LogFunc } from "..";
import type { ArcModelCommand } from "../model";
import type { AppOptions } from "./app.type";
import { describe, expect, it, vi } from "vitest";
import { App, ArcscordError, Client } from "..";
import { createFakeTransport, FakeIngress, FakeRest } from "../testing";

type TestModel = {
  id: "test";
  native: object;
  entities: Record<"attachment" | "channel" | "member" | "message" | "role" | "user", unknown>;
  command: ArcModelCommand;
  event: { name: "PING"; value: number };
};

class TestApp extends App<TestModel> {
  received: { context: BaseContext<TestModel>; value: number }[] = [];
  dispatchError: unknown;

  protected override async dispatch(context: BaseContext<TestModel>, event: TestModel["event"]): Promise<void> {
    if (this.dispatchError) {
      throw this.dispatchError;
    }
    this.received.push({ context, value: event.value });
  }
}

const event = { name: "PING", value: 1 } as const;

function createApp(options: Partial<AppOptions<TestModel>> = {}, loggerFunc: LogFunc = () => {}) {
  return new TestApp({ modelId: "test", logger: { loggerFunc, level: "trace" }, ...options });
}

function direct(name?: string, options: { applicationId?: string } = {}) {
  const ingress = new FakeIngress<TestModel>();
  const client = new Client<TestModel>({
    name,
    ...options,
    transport: createFakeTransport<TestModel>({ modelId: "test", native: {}, ingress }),
  });
  return { client, ingress };
}

function remote(name: string, applicationId?: string) {
  const rest = new FakeRest();
  const client = new Client<TestModel>({
    name,
    applicationId,
    transport: createFakeTransport<TestModel>({ modelId: "test", native: {}, rest }),
  });
  return { client, rest };
}

describe("app lifecycle", () => {
  it("starts, stops and restarts", async () => {
    const { client, ingress } = direct();
    ingress.readyShards = [{ applicationId: "1", id: 0, count: 1, status: "ready" }];
    const app = createApp({ clients: [client] });

    expect(app.state).toBe("idle");
    const [err, report] = await app.start();
    expect(err).toBeNull();
    expect(report?.started).toEqual([client]);
    expect(app.state).toBe("running");
    expect(app.clients.get("main")).toBe(client);
    expect(client.applicationId).toBe("1");
    expect(client.shards.get(0)).toEqual({ id: 0, count: 1, status: "ready" });

    expect(await app.stop()).toEqual([null, true]);
    expect(app.state).toBe("idle");
    expect(client.state).toBe("idle");
    expect(client.shards.size).toBe(0);
    expect(ingress.connected).toBe(false);

    expect((await app.start())[0]).toBeNull();
    expect(ingress.starts).toBe(2);
  });

  it("shares concurrent starts and ignores a start while running", async () => {
    const { client, ingress } = direct();
    const app = createApp({ clients: [client] });

    const first = app.start();
    expect(app.start()).toBe(first);
    await first;
    expect((await app.start())[0]).toBeNull();
    expect(ingress.starts).toBe(1);
  });

  it("accepts an App without clients and a stop before any start", async () => {
    const app = createApp();
    expect(await app.stop()).toEqual([null, true]);
    expect((await app.start())[1]).toEqual({ started: [], failed: [] });
  });

  it("aborts a start in progress when stopped", async () => {
    const { client, ingress } = direct();
    ingress.behavior = { type: "hang" };
    const app = createApp({ clients: [client] });

    const start = app.start();
    await vi.waitFor(() => expect(ingress.starts).toBe(1));
    expect(await app.stop()).toEqual([null, true]);
    expect((await start)[0]?.code).toBe("APP_STATE_INVALID");
    expect(app.state).toBe("idle");
    expect(ingress.connected).toBe(false);
  });

  it("follows the last call when stop and start are chained", async () => {
    const { client } = direct();
    const app = createApp({ clients: [client] });
    await app.start();

    void app.stop();
    const restarted = app.start();
    expect((await restarted)[0]).toBeNull();
    expect(app.state).toBe("running");

    void app.stop();
    const cancelled = app.start();
    await app.stop();
    expect((await cancelled)[0]?.code).toBe("APP_STATE_INVALID");
    expect(app.state).toBe("idle");
  });

  it("stops every client when one fails by default", async () => {
    const valid = direct("valid");
    const hanging = direct("hanging");
    const broken = direct("broken");
    hanging.ingress.behavior = { type: "hang" };
    broken.ingress.behavior = { type: "fail", error: new Error("revoked") };
    const app = createApp({ clients: [valid.client, hanging.client, broken.client] });

    const [err] = await app.start();
    expect(err).toMatchObject({
      code: "CLIENT_START_FAILED",
      metadata: { clientName: "broken", reason: "transport" },
    });
    expect(app.state).toBe("failed");
    expect(valid.ingress.connected).toBe(false);
    expect(hanging.ingress.connected).toBe(false);

    hanging.ingress.behavior = { type: "ready" };
    broken.ingress.behavior = { type: "ready" };
    expect((await app.start())[0]).toBeNull();
  });

  it("keeps the other clients in tolerant mode", async () => {
    const valid = direct("valid");
    const broken = direct("broken");
    broken.ingress.behavior = { type: "fail", error: new Error("revoked") };
    const app = createApp({ clients: [valid.client, broken.client], onClientFailure: "continue" });

    const [err, report] = await app.start();
    expect(err).toBeNull();
    expect(report?.started).toEqual([valid.client]);
    expect(report?.failed).toMatchObject([{ client: broken.client, error: { code: "CLIENT_START_FAILED" } }]);
    expect(broken.client.state).toBe("failed");
  });

  it("fails in tolerant mode when no client starts", async () => {
    const broken = direct();
    broken.ingress.behavior = { type: "fail", error: new Error("revoked") };
    const app = createApp({ clients: [broken.client], onClientFailure: "continue" });
    expect((await app.start())[0]?.code).toBe("CLIENT_START_FAILED");
    expect(app.state).toBe("failed");
  });

  it("times out", async () => {
    const { client, ingress } = direct();
    ingress.behavior = { type: "hang" };
    const app = createApp({ clients: [client], startTimeout: 10 });
    expect((await app.start())[0]).toMatchObject({
      code: "CLIENT_READY_TIMEOUT",
      metadata: { clientName: "main", timeoutMs: 10 },
    });
  });

  it("rejects a client connected as another application", async () => {
    const { client, ingress } = direct("main", { applicationId: "1" });
    ingress.readyShards = [{ applicationId: "2", id: 0, status: "ready" }];
    expect((await createApp({ clients: [client] }).start())[0]?.metadata)
      .toEqual({ clientName: "main", reason: "application-id-mismatch" });
  });

  it.each([
    ["configured", "1", ["2", "1"]],
    ["discovered", undefined, ["1", "2"]],
    ["discovered", undefined, ["1", "2", "1"]],
  ])("rejects contradictory shards with a %s identity %j: %j", async (_label, applicationId, announced) => {
    const { client, ingress } = direct("main", { applicationId });
    ingress.readyShards = announced.map((id, shard) => ({ applicationId: id, id: shard, status: "ready" }));
    const app = createApp({ clients: [client] });
    expect((await app.start())[0]?.metadata).toEqual({ clientName: "main", reason: "application-id-mismatch" });
    expect(ingress.connected).toBe(false);
    expect(client.shards.size).toBe(0);

    // The rejected identity is not kept for the next start.
    ingress.readyShards = [{ applicationId: "1", id: 0, status: "ready" }];
    expect((await app.start())[0]).toBeNull();
    expect(client.applicationId).toBe("1");
  });

  it("reports a failed stop and allows another attempt", async () => {
    const { client, ingress } = direct();
    const app = createApp({ clients: [client] });
    await app.start();

    ingress.stopError = new Error("busy");
    expect((await app.stop())[0]?.code).toBe("CLIENT_STOP_FAILED");
    expect(app.state).toBe("failed");
    ingress.stopError = undefined;
    expect(await app.stop()).toEqual([null, true]);
    expect(app.state).toBe("idle");
  });
});

describe("app clients", () => {
  it("throws on an invalid initial configuration and releases the clients", () => {
    const first = direct();
    expect(() => createApp({ clients: [first.client, direct().client] })).toThrow(TypeError);
    expect(first.client.attached).toBe(false);

    createApp({ clients: [first.client] });
    expect(() => createApp({ clients: [first.client] })).toThrow("already belongs to an App");
  });

  it("refuses a client from another model at runtime", async () => {
    const client = new Client<TestModel>({
      transport: createFakeTransport<TestModel>({ modelId: "other" as "test", native: {} }),
    });
    expect((await createApp().clients.add(client))[0]?.metadata)
      .toEqual({ clientName: "main", reason: "model-mismatch" });
  });

  it("adds and removes clients while running", async () => {
    const app = createApp();
    await app.start();
    const { client, ingress } = direct("custom");

    expect(await app.clients.add(client)).toEqual([null, client]);
    expect(client.state).toBe("running");
    expect((await app.clients.add(direct("custom").client))[0]?.code).toBe("CLIENT_NAME_DUPLICATE");

    const removals = await Promise.all([app.clients.remove("custom"), app.clients.remove("custom")]);
    expect(removals).toEqual([[null, client], [null, client]]);
    expect(ingress.stops).toBe(1);
    expect(app.clients.has("custom")).toBe(false);
    expect((await app.clients.remove("custom"))[0]?.code).toBe("CLIENT_NOT_FOUND");
    expect((await app.clients.add(client))[0]).toBeNull();
  });

  it("only registers a client added before the start", async () => {
    const app = createApp();
    const { client, ingress } = direct();
    await app.clients.add(client);
    expect(ingress.starts).toBe(0);
    await app.start();
    expect(client.state).toBe("running");
  });

  it("does not register a client which fails to start", async () => {
    const app = createApp();
    await app.start();
    const { client, ingress } = direct();
    ingress.behavior = { type: "fail", error: new Error("revoked") };

    expect((await app.clients.add(client))[0]?.code).toBe("CLIENT_START_FAILED");
    expect(app.clients.size).toBe(0);
    expect(client.attached).toBe(false);
    expect(app.state).toBe("running");
  });

  it("does not let a hanging client block the others, and can abort it", async () => {
    const app = createApp();
    await app.start();
    const hanging = direct("hanging");
    hanging.ingress.behavior = { type: "hang" };
    const adding = app.clients.add(hanging.client);
    expect((await app.clients.add(direct("valid").client))[0]).toBeNull();

    expect(await app.clients.remove("hanging")).toEqual([null, hanging.client]);
    expect((await adding)[0]?.metadata).toEqual({ clientName: "hanging", reason: "aborted" });
  });

  it("aborts the clients being added when stopped", async () => {
    const app = createApp();
    await app.start();
    const { client, ingress } = direct();
    ingress.behavior = { type: "hang" };
    const adding = app.clients.add(client);
    await vi.waitFor(() => expect(ingress.starts).toBe(1));

    expect(await app.stop()).toEqual([null, true]);
    expect((await adding)[0]?.code).toBe("CLIENT_START_FAILED");
    expect(ingress.connected).toBe(false);
  });
});

describe("cancellation", () => {
  it("aborts a client added right before a stop", async () => {
    const app = createApp();
    await app.start();
    const { client, ingress } = direct();
    ingress.behavior = { type: "hang" };

    const adding = app.clients.add(client);
    expect(await app.stop()).toEqual([null, true]);
    expect((await adding)[0]?.metadata).toEqual({ clientName: "main", reason: "aborted" });
    expect(ingress.connected).toBe(false);
    expect(app.state).toBe("idle");
  });

  it("closes a transport which finishes opening after its start was aborted", async () => {
    const calls: string[] = [];
    let opened = Promise.withResolvers<void>();
    const ingress = new FakeIngress<TestModel>();
    const client = new Client<TestModel>({
      transport: {
        ...createFakeTransport<TestModel>({ modelId: "test", native: {}, ingress }),
        open: async () => {
          calls.push("opening");
          await opened.promise;
          calls.push("opened");
        },
        close: () => {
          calls.push("close");
        },
      },
    });
    const app = createApp({ clients: [client] });

    const starting = app.start();
    await vi.waitFor(() => expect(calls).toEqual(["opening"]));
    await app.stop();
    expect((await starting)[0]?.code).toBe("APP_STATE_INVALID");
    expect(calls.at(-1)).toBe("close");

    // A restart waits for the late opening to be closed before it opens again.
    calls.length = 0;
    const restarting = app.start();
    const late = opened;
    opened = Promise.withResolvers<void>();
    opened.resolve();
    late.resolve();
    expect((await restarting)[0]).toBeNull();
    expect(calls).toEqual(["opened", "close", "opening", "opened"]);
    expect(ingress.starts).toBe(1);
  });
});

it("never closes a transport twice at the same time", async () => {
  const opened = Promise.withResolvers<void>();
  let active = 0;
  let maximum = 0;
  let closes = 0;
  let opening = false;
  const client = new Client<TestModel>({
    transport: {
      ...createFakeTransport<TestModel>({ modelId: "test", native: {}, ingress: new FakeIngress() }),
      open: () => {
        opening = true;
        return opened.promise;
      },
      close: async () => {
        closes++;
        maximum = Math.max(maximum, ++active);
        // The opening ends while the first close is still running.
        opened.resolve();
        await new Promise(resolve => setTimeout(resolve, 10));
        active--;
      },
    },
  });
  const app = createApp({ clients: [client] });
  const starting = app.start();
  await vi.waitFor(() => expect(opening).toBe(true));
  await app.stop();
  await starting;
  // The failed start, the late opening, then the stop of the App.
  await vi.waitFor(() => expect(closes).toBe(3));
  await vi.waitFor(() => expect(active).toBe(0));
  expect(maximum).toBe(1);
});

describe("event routing", () => {
  it("rejects an event of another application from the source of a client", async () => {
    const lines: string[] = [];
    const { client, ingress } = direct("main", { applicationId: "1" });
    const app = createApp({ clients: [client] }, (...args) => void lines.push(args.join(" ")));
    await app.start();

    expect(await ingress.emit({ applicationId: "2", event })).toEqual({ status: "rejected", reason: "application-mismatch" });
    expect(app.received).toEqual([]);
    expect(lines.join("\n")).toContain("application mismatch");
    expect((await ingress.emit({ applicationId: "1", event })).status).toBe("handled");
    expect((await ingress.emit({ event })).status).toBe("handled");

    ingress.updateShard({ applicationId: "2", id: 0, status: "ready" });
    expect(client.shards.size).toBe(0);
  });

  it("rejects an event of another application once the identity is discovered", async () => {
    const { client, ingress } = direct();
    ingress.readyShards = [{ applicationId: "1", id: 0, status: "ready" }];
    const app = createApp({ clients: [client] });
    await app.start();
    expect((await ingress.emit({ applicationId: "2", event })).status).toBe("rejected");
    expect(client.applicationId).toBe("1");
  });

  it("keeps the origin of two directly connected clients with a shard 0", async () => {
    const first = direct("first");
    const second = direct("second");
    const app = createApp({ clients: [first.client, second.client] });
    await app.start();

    await second.ingress.emit({ shard: { id: 0 }, event });
    expect(await first.ingress.emit({ shard: { id: 0 }, event })).toEqual({ status: "handled" });
    expect(app.received.map(({ context }) => context.client.name)).toEqual(["second", "first"]);
    expect(app.received[0].context.app).toBe(app);
    expect(app.received[0].context.shard).toEqual({ id: 0 });
  });

  it("reports a dispatch failure to the source", async () => {
    const { client, ingress } = direct();
    const app = createApp({ clients: [client] });
    await app.start();
    app.dispatchError = new Error("broken");
    expect(await ingress.emit({ event })).toEqual({ status: "failed", error: app.dispatchError });
  });

  it("runs two bots behind a shared ingress without any token", async () => {
    const ingress = new FakeIngress<TestModel>();
    const a = remote("a", "1");
    const b = remote("b", "2");
    const app = createApp({ clients: [a.client, b.client], ingress });
    await app.start();

    ingress.updateShard({ applicationId: "2", id: 0, count: 1, status: "ready" });
    expect(a.client.shards.size).toBe(0);
    expect(b.client.shards.get(0)?.status).toBe("ready");

    await ingress.emit({ applicationId: "1", shard: { id: 0 }, event });
    await ingress.emit({ applicationId: "2", shard: { id: 0 }, event });
    for (const { context } of app.received) {
      await context.client.rest.request({ method: "GET", path: `/${context.client.name}` });
    }
    expect(a.rest.requests.map(({ path }) => path)).toEqual(["/a"]);
    expect(b.rest.requests.map(({ path }) => path)).toEqual(["/b"]);
  });

  it("rejects and reports events for an unknown bot without logging their data", async () => {
    const lines: unknown[] = [];
    const ingress = new FakeIngress<TestModel>();
    const app = createApp({ ingress }, line => lines.push(line));
    await app.start();

    const rejected = { status: "rejected", reason: "unknown-client" };
    expect(await ingress.emit({ applicationId: "9", event: { name: "PING", value: 424242 } })).toEqual(rejected);
    expect(await ingress.emit({ event })).toEqual(rejected);
    expect(lines.join("\n")).toContain("unknown client");
    expect(lines.join("\n")).not.toContain("424242");
  });

  it("validates application IDs with a shared ingress", async () => {
    const app = createApp({ clients: [remote("a", "1").client], ingress: new FakeIngress() });
    expect((await app.clients.add(remote("b").client))[0]?.metadata).toMatchObject({ reason: "application-id-missing" });
    expect((await app.clients.add(remote("b", "1").client))[0]?.metadata).toMatchObject({ reason: "application-id-duplicate" });
    expect((await createApp().clients.add(remote("b", "1").client))[0]?.metadata).toMatchObject({ reason: "ingress-missing" });
  });

  it("adds and removes a bot on a running shared ingress", async () => {
    const ingress = new FakeIngress<TestModel>();
    const app = createApp({ ingress });
    await app.start();
    await app.clients.add(remote("a", "1").client);
    expect((await ingress.emit({ applicationId: "1", event })).status).toBe("handled");
    await app.clients.remove("a");
    expect((await ingress.emit({ applicationId: "1", event })).status).toBe("rejected");
    expect(ingress.stops).toBe(0);
  });

  it("fails on a shared ingress failure even in tolerant mode", async () => {
    const ingress = new FakeIngress<TestModel>();
    ingress.behavior = { type: "fail", error: new Error("queue down") };
    const { client } = remote("a", "1");
    const app = createApp({ clients: [client], ingress, onClientFailure: "continue" });

    const [err] = await app.start();
    expect(err).toBeInstanceOf(ArcscordError);
    expect(err?.code).toBe("INGRESS_START_FAILED");
    expect(client.state).toBe("idle");
    expect(ingress.connected).toBe(false);
  });

  it("stops the shared ingress before the clients", async () => {
    const ingress = new FakeIngress<TestModel>();
    const { client } = remote("a", "1");
    const app = createApp({ clients: [client], ingress });
    await app.start();
    const states: string[] = [];
    const stop = ingress.stop.bind(ingress);
    ingress.stop = async () => {
      states.push(client.state);
      await stop();
    };
    await app.stop();
    expect(states).toEqual(["stopping"]);
  });
});
