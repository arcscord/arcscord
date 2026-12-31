import type { AppOptions, BaseContext, Client, RestClient } from "@arcscord/core";
import type { APIMessage } from "discord-api-types/v10";
import { Buffer } from "node:buffer";
import process from "node:process";
import { setTimeout as sleep } from "node:timers/promises";
import { createClient as createApiClient } from "@arcscord/adapter-api";
import { createClient as createDiscordJsClient } from "@arcscord/adapter-discordjs";
import { App } from "@arcscord/core";
import { GatewayIntentBits, MessageFlags } from "discord-api-types/v10";
import { expect } from "vitest";

function readVariable(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing ${name}: see test/live_discord/README.md`);
  }
  return value;
}

export type Bot = { name: string; token: string; id: string };

export const GUILD_ID = readVariable("TEST_GUILD");
export const CHANNEL_ID = readVariable("TEST_CHANNEL");
export const bots: [Bot, Bot, Bot] = [1, 2, 3].map(index => ({
  name: `bot-${index}`,
  token: readVariable(`DISCORD_TOKEN_${index}`),
  id: readVariable(`DISCORD_CLIENT_ID_${index}`),
})) as [Bot, Bot, Bot];

export type Received = { client: string; shard: number | undefined; data: any };

export class LiveApp extends App<any> {
  readonly received: Received[] = [];
  onEvent: ((context: BaseContext<any>, data: any) => Promise<void>) | undefined;

  protected override async dispatch(context: BaseContext<any>, event: { data: any }): Promise<void> {
    this.received.push({ client: context.client.name, shard: context.shard?.id, data: event.data });
    await this.onEvent?.(context, event.data);
  }
}

const running = new Set<LiveApp>();

/** Everything the Apps logged, to check that it holds no token. */
export const logs: string[] = [];

export function createApp(options: Partial<AppOptions<any>>): LiveApp {
  const app = new LiveApp({
    modelId: "api",
    logger: { loggerFunc: (...data) => void logs.push(data.map(String).join(" ")), format: "json", level: "trace" },
    ...options,
  });
  running.add(app);
  return app;
}

export async function stopApps(): Promise<void> {
  await Promise.all([...running].map(app => app.stop()));
  running.clear();
}

export type Sharding = { shardCount: number; shardIds: number[] } | { shardCount?: number; shardIds?: undefined };

export const adapters = [
  {
    modelId: "discordjs",
    create: ({ name, token }: Bot, { shardCount, shardIds }: Sharding = {}, intents: number = GatewayIntentBits.Guilds): Client<any> =>
      createDiscordJsClient({
        name,
        token,
        intents,
        ...(shardIds ? { shardCount: shardCount!, shards: shardIds } : { shardCount }),
      }),
  },
  {
    modelId: "api",
    create: ({ name, token }: Bot, sharding: Sharding = {}, intents: number = GatewayIntentBits.Guilds): Client<any> =>
      createApiClient({ name, token, intents, ...sharding }),
  },
];

const lastConnection = new Map<string, number>();

/** Discord only accepts one connection every five seconds per bot. */
export async function connect<T>(used: Bot[], run: () => Promise<T>): Promise<T> {
  const available = Math.max(...used.map(({ id }) => (lastConnection.get(id) ?? 0) + 5_500));
  await sleep(Math.max(0, available - Date.now()));
  try {
    return await run();
  }
  finally {
    for (const { id } of used) {
      lastConnection.set(id, Date.now());
    }
  }
}

export async function startApp(app: App<any>, used: Bot[]): Promise<void> {
  const [failure] = await connect(used, () => app.start());
  expect(failure).toBeNull();
}

/** Posts a silent message, reads it back, then deletes it. */
export async function checkMessages(client: Client<any>, bot: Bot): Promise<void> {
  const content = `[arcscord live] ${client.modelId} ${bot.name}`;
  const message = await postMessage(client.rest, { content }, true);
  try {
    expect(message.author.id).toBe(bot.id);
    expect(message.attachments).toHaveLength(1);
    const read = await client.rest.request({ method: "GET", path: `/channels/${CHANNEL_ID}/messages/${message.id}` }) as APIMessage;
    expect(read.content).toBe(content);
  }
  finally {
    await deleteMessage(client.rest, message.id);
  }
}

export async function postMessage(rest: RestClient, body: object, withFile = false): Promise<APIMessage> {
  return await rest.request({
    method: "POST",
    path: `/channels/${CHANNEL_ID}/messages`,
    body: { flags: MessageFlags.SuppressNotifications, allowed_mentions: { parse: [] }, ...body },
    ...(withFile ? { files: [{ name: "live.txt", data: Buffer.from("arcscord") }] } : {}),
  }) as APIMessage;
}

export async function deleteMessage(rest: RestClient, id: string): Promise<void> {
  await rest.request({ method: "DELETE", path: `/channels/${CHANNEL_ID}/messages/${id}` });
}

/** Shard which receives the events of the test server. */
export function guildShard(count: number): number {
  return Number((BigInt(GUILD_ID) >> 22n) % BigInt(count));
}

/** Avoids printing the value, which would reveal the token in the report. */
export function expectNoToken(text: string): void {
  for (const { name, token } of bots) {
    expect(text.includes(token), `the token of ${name} is visible`).toBe(false);
  }
}
