import type { AppOptions, ArcModel, InteractionAdapter } from "..";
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

function command(name: string, run: () => void = () => {}) {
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
