import type { Client } from "@arcscord/core";
import type { LiveApp } from "./live";
import { createClient as createApiClient } from "@arcscord/adapter-api";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import {
  adapters,
  bots,
  checkMessages,
  connect,
  createApp,
  deleteMessage,
  expectNoToken,
  guildShard,
  logs,
  postMessage,
  startApp,
  stopApps,
} from "./live";
import { Relay } from "./relay";

const [first, second, third] = bots;
let relay: Relay;

beforeAll(async () => {
  relay = new Relay();
  await connect([second, third], () => Promise.all([relay.connect(second, 2), relay.connect(third)]));
});

afterAll(async () => {
  await stopApps();
  await relay.close();
  expectNoToken(logs.join("\n"));
});

function remote({ id, name }: typeof first): Client<any> {
  return createApiClient({ name, applicationId: id, rest: relay.createRest(id) });
}

function eventsOf(app: LiveApp, messageId: string): string[] {
  return app.received.filter(({ data }) => data.id === messageId).map(({ client, shard }) => `${client}:${shard}`);
}

it("runs workers without any token, and balances real events between them", async () => {
  const workers = [0, 1].map(() => createApp({ clients: [remote(second), remote(third)], ingress: relay.createIngress() }));
  for (const app of workers) {
    await startApp(app, []);
  }
  await checkMessages(workers[0].clients.get(second.name)!, second);

  const { rest } = createApiClient({ applicationId: first.id, token: first.token });
  const message = await postMessage(rest, { content: "[arcscord live] event" });
  try {
    await vi.waitFor(() => expect(workers.flatMap(app => eventsOf(app, message.id)).toSorted())
      .toEqual([`${second.name}:${guildShard(2)}`, `${third.name}:0`]), { timeout: 10_000 });
    expect(workers.every(app => app.received.length > 0)).toBe(true);
    expect(relay.deliveries.every(({ status }) => status === "handled")).toBe(true);
  }
  finally {
    await deleteMessage(rest, message.id);
  }

  // The other worker takes over.
  await workers[0].stop();
  const next = await postMessage(rest, { content: "[arcscord live] event" });
  try {
    await vi.waitFor(() => expect(eventsOf(workers[1], next.id)).toHaveLength(2), { timeout: 10_000 });
  }
  finally {
    await deleteMessage(rest, next.id);
    await workers[1].stop();
  }
});

it("mixes a direct bot and a relayed bot", async () => {
  const app = createApp({ clients: [adapters[1].create(first), remote(third)], ingress: relay.createIngress() });
  await startApp(app, [first]);
  await checkMessages(app.clients.get(first.name)!, first);
  await checkMessages(app.clients.get(third.name)!, third);
});
