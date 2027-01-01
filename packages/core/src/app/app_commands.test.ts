import type { AppOptions, ArcModel, BaseContext, InteractionAdapter, SlashCommandContext } from "..";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { App, Client, createCommandFactory } from "..";
import { createFakeTransport, FakeIngress } from "../testing";

type TestModel = Omit<ArcModel, "event" | "id"> & {
  id: "test";
  event: { name: string; command?: string };
};

const createCommand = createCommandFactory<TestModel>("test");
const reply = vi.fn(async () => {});

const interactions: InteractionAdapter<TestModel> = {
  readInteraction: ({ name, command }) => {
    if (name === "broken") {
      throw new Error("unreadable event");
    }
    return command === undefined
      ? undefined
      : {
          type: "slash",
          name: command,
          interactionId: "1",
          interaction: {},
          user: {},
          userId: "2",
          guildId: null,
          commandGuildId: null,
          channelId: "3",
          locale: "en-US",
          context: {},
          readOption: () => ({ status: "missing" }),
          responder: {
            deferred: false,
            replied: false,
            reply,
            editReply: reply,
            followUp: reply,
            deferReply: reply,
            fetchReply: reply,
          },
        };
  },
};

function createClient(name: string, data?: Record<string, unknown>) {
  const ingress = new FakeIngress<TestModel>();
  const client = new Client<TestModel>({
    name,
    data,
    transport: createFakeTransport<TestModel>({ modelId: "test", native: {}, ingress }),
  });
  return { client, ingress };
}

function createApp(options: Partial<AppOptions<TestModel>> = {}) {
  const logs: string[] = [];
  const app = new App<TestModel>({
    modelId: "test",
    interactions,
    logger: { loggerFunc: (...args) => void logs.push(args.join(" ")), level: "trace" },
    ...options,
  });
  return { app, logs };
}

function command(name: string, run: (ctx: SlashCommandContext<TestModel>) => void | Promise<void> = () => {}) {
  return createCommand({ name, description: "Test", run });
}

describe("app commands", () => {
  beforeEach(() => {
    reply.mockClear();
  });

  it("runs a command for every client, with the origin of the event", async () => {
    const first = createClient("first");
    const second = createClient("second");
    const run = vi.fn();
    const { app } = createApp({ clients: [first.client, second.client], commands: [command("ping", run)] });
    await app.start();

    const event = { name: "command", command: "ping" };
    expect(await first.ingress.emit({ event, shard: { id: 4 } })).toEqual({ status: "handled" });
    expect(await second.ingress.emit({ event })).toEqual({ status: "handled" });
    expect(run.mock.calls).toMatchObject([
      [{ app, client: first.client, shard: { id: 4 } }],
      [{ app, client: second.client }],
    ]);
  });

  it("loads commands while running, all or none", async () => {
    const { client, ingress } = createClient("main");
    const run = vi.fn();
    const { app } = createApp({ clients: [client], commands: [command("ping")] });
    await app.start();

    const [err] = app.loadCommands([command("late", run), command("ping")]);
    expect(err?.metadata).toMatchObject({ rule: "command-name-unique", commandName: "ping" });
    expect(app.loadCommands([command("late", run)])[0]).toBeNull();
    await ingress.emit({ event: { name: "command", command: "late" } });
    expect(run).toHaveBeenCalledOnce();
  });

  it("gives its commands to a client added while running", async () => {
    const { app } = createApp({ commands: [command("common")] });
    const run = vi.fn();
    const [, batch] = app.loadCommands([command("branding", run)], { clients: ({ data }) => data.kind === "custom" });
    await app.start();

    const main = createClient("main");
    const custom = createClient("bot-42", { kind: "custom" });
    await app.clients.add(main.client);
    await app.clients.add(custom.client);
    const names = (client: Client<TestModel>) => app.commandsFor(client).map(({ slash }) => slash?.name);
    expect(names(main.client)).toEqual(["common"]);
    expect(names(custom.client)).toEqual(["common", "branding"]);

    const event = { name: "command", command: "branding" };
    await main.ingress.emit({ event });
    expect(run).not.toHaveBeenCalled();
    await custom.ingress.emit({ event });
    expect(run).toHaveBeenCalledOnce();

    batch!.unload();
    await custom.ingress.emit({ event });
    expect(run).toHaveBeenCalledOnce();
    expect(names(custom.client)).toEqual(["common"]);
  });

  it("lets a running command finish when it is unloaded", async () => {
    const { client, ingress } = createClient("main");
    const { app, logs } = createApp({ clients: [client] });
    let finish = (): void => {};
    const [, batch] = app.loadCommands([createCommand({
      name: "slow",
      description: "Test",
      run: () => new Promise<void>((resolve) => { finish = resolve; }),
    })]);
    await app.start();

    const delivery = ingress.emit({ event: { name: "command", command: "slow" } });
    batch!.unload();
    finish();
    expect(await delivery).toEqual({ status: "handled" });
    expect(logs.join("\n")).toContain("command success");
  });

  it("copies the data of a client, empty by default", () => {
    const data: Record<string, unknown> = { kind: "custom" };
    const { client } = createClient("a", data);
    data.kind = "changed";
    expect(client.data).toEqual({ kind: "custom" });
    expect(Object.isFrozen(client.data)).toBe(true);
    expect(createClient("b").client.data).toEqual({});
  });

  it("throws for an invalid command, without keeping the clients", () => {
    const { client } = createClient("main");
    expect(() => createApp({ clients: [client], commands: [command("Not Valid")] })).toThrow(TypeError);
    expect(client.attached).toBe(false);
  });

  it("refuses commands without an interaction adapter", () => {
    const { app } = createApp({ interactions: undefined });
    expect(app.loadCommands([command("ping")])[0]?.metadata.rule).toBe("interaction-adapter-missing");
    expect(app.commandsFor(createClient("main").client)).toEqual([]);
    expect(() => createApp({ interactions: undefined, commands: [command("ping")] })).toThrow(TypeError);
  });

  it("counts a failed command as handled, so that it is not delivered again", async () => {
    const { client, ingress } = createClient("main");
    const failing = command("ping", () => {
      throw new Error("failed command");
    });
    const { app, logs } = createApp({ clients: [client], commands: [failing] });
    await app.start();

    expect(await ingress.emit({ event: { name: "command", command: "ping" } })).toEqual({ status: "handled" });
    expect(reply).toHaveBeenCalledOnce();
    expect(logs.join("\n")).toContain("failed command");
  });

  it("only traces other events, and reports an unreadable one", async () => {
    const { client, ingress } = createClient("main");
    const { app, logs } = createApp({ clients: [client] });
    await app.start();

    expect(await ingress.emit({ event: { name: "other" } })).toEqual({ status: "handled" });
    expect(logs.join("\n")).toContain("event ignored");
    expect((await ingress.emit({ event: { name: "broken" } })).status).toBe("failed");
  });
});

describe("stop with commands in progress", () => {
  const ping = { event: { name: "command", command: "ping" } };
  const rejected = { status: "rejected", reason: "not-running" };

  /** Command which ends when the test says so, or never. */
  function createSlowCommand() {
    const end = Promise.withResolvers<void>();
    const contexts: BaseContext<TestModel>[] = [];
    const slow = command("ping", async (ctx) => {
      contexts.push(ctx);
      await end.promise;
      await ctx.reply("Done");
    });
    return { contexts, end: end.resolve, slow };
  }

  beforeEach(() => {
    reply.mockClear();
  });

  it("waits for them with the connection open, and refuses the others", async () => {
    const { client, ingress } = createClient("main");
    const { contexts, end, slow } = createSlowCommand();
    const { app, logs } = createApp({ clients: [client], commands: [slow] });
    await app.start();
    const delivery = ingress.emit(ping);
    expect(contexts[0]!.signal.aborted).toBe(false);

    const stopped = app.stop();
    await vi.waitFor(() => expect(contexts[0]!.signal.aborted).toBe(true));
    expect([app.state, client.state, ingress.connected]).toEqual(["stopping", "stopping", true]);
    expect(await ingress.emit(ping)).toEqual(rejected);

    end();
    expect(await stopped).toEqual([null, true]);
    expect(await delivery).toEqual({ status: "handled" });
    expect(reply).toHaveBeenCalledOnce();
    expect(ingress.connected).toBe(false);
    expect(logs.join()).not.toContain("still in progress");

    await app.start();
    await ingress.emit(ping);
    expect(contexts[1]!.signal.aborted).toBe(false);
    await app.stop();
  });

  it("gives up after the timeout, and tells which commands are left", async () => {
    const { client, ingress } = createClient("main");
    const { slow } = createSlowCommand();
    const { app, logs } = createApp({ clients: [client], commands: [slow], stopTimeout: 20 });
    await app.start();
    const delivery = ingress.emit(ping);
    expect(await app.stop()).toEqual([null, true]);
    // A queue must not deliver it again.
    expect(await delivery).toEqual({ status: "handled" });
    expect(logs.join("\n")).toMatch(/still in progress after 20ms[\s\S]*ping/);
  });

  it("releases a command which waits for the stop of its own App", async () => {
    const { client, ingress } = createClient("main");
    const { app } = createApp({
      clients: [client],
      commands: [command("ping", async (ctx) => {
        await ctx.app.stop();
      })],
      stopTimeout: 20,
    });
    await app.start();
    expect(await ingress.emit(ping)).toEqual({ status: "handled" });
    await vi.waitFor(() => expect(app.state).toBe("idle"));
  });

  it("does not wait with a timeout of zero, and refuses an invalid one", async () => {
    const { client, ingress } = createClient("main");
    const { slow } = createSlowCommand();
    const { app } = createApp({ clients: [client], commands: [slow], stopTimeout: 0 });
    await app.start();
    void ingress.emit(ping);
    expect(await app.stop()).toEqual([null, true]);
    for (const stopTimeout of [-1, Number.NaN, Infinity]) {
      expect(() => createApp({ stopTimeout })).toThrow("stopTimeout");
    }
  });

  it("only stops the removed client", async () => {
    const custom = createClient("custom");
    const main = createClient("main");
    const { contexts, end, slow } = createSlowCommand();
    const run = vi.fn();
    const { app } = createApp({ clients: [custom.client, main.client], commands: [slow, command("fast", run)] });
    await app.start();
    void custom.ingress.emit(ping);
    void main.ingress.emit(ping);

    const removed = app.clients.remove("custom");
    await vi.waitFor(() => expect(contexts[0]!.signal.aborted).toBe(true));
    expect(contexts[1]!.signal.aborted).toBe(false);
    expect(await custom.ingress.emit(ping)).toEqual(rejected);
    await main.ingress.emit({ event: { name: "command", command: "fast" } });
    expect(run).toHaveBeenCalledOnce();
    expect(app.clients.has("custom")).toBe(true);

    end();
    expect((await removed)[0]).toBeNull();
    expect(app.clients.has("custom")).toBe(false);
    expect([custom.ingress.connected, main.ingress.connected]).toEqual([false, true]);
    await app.stop();
  });

  it("stops a shared ingress which waits for its deliveries", async () => {
    const client = new Client<TestModel>({ applicationId: "1", transport: createFakeTransport<TestModel>({ modelId: "test", native: {} }) });
    const { slow } = createSlowCommand();
    const ingress = new FakeIngress<TestModel>();
    const { app } = createApp({ clients: [client], commands: [slow], ingress, stopTimeout: 20 });
    await app.start();
    const delivery = ingress.emit({ applicationId: "1", ...ping });
    const stop = ingress.stop.bind(ingress);
    ingress.stop = async () => {
      await delivery;
      await stop();
    };
    expect(await app.stop()).toEqual([null, true]);
    expect(ingress.connected).toBe(false);
  });

  it("waits for a command received while the client was still starting", async () => {
    const { client, ingress } = createClient("main");
    const { contexts, end, slow } = createSlowCommand();
    const { app } = createApp({ clients: [client], commands: [slow] });
    ingress.behavior = { type: "hang" };
    const started = app.start();
    await vi.waitFor(() => expect(ingress.connected).toBe(true));
    void ingress.emit(ping);

    const stopped = app.stop();
    await vi.waitFor(() => expect(contexts[0]!.signal.aborted).toBe(true));
    expect(ingress.connected).toBe(true);
    end();
    expect((await started)[0]?.code).toBe("APP_STATE_INVALID");
    expect(await stopped).toEqual([null, true]);
    expect(reply).toHaveBeenCalledOnce();
  });
});
