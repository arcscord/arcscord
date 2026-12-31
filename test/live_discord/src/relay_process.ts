/**
 * Stands for the services of a custom deployment, in its own process: it owns
 * the tokens and the Gateway connections, and sends REST requests for workers.
 */
import type { RequestMethod } from "@discordjs/rest";
import type { RelayInput, RelayOutput } from "./relay.ts";
import process from "node:process";
import { REST } from "@discordjs/rest";
import { WebSocketManager, WebSocketShardEvents } from "@discordjs/ws";
import { GatewayIntentBits } from "discord-api-types/v10";

const send = (message: RelayOutput): void => void process.send?.(message);
const services = new Map<string, { rest: REST; ws: WebSocketManager }>();

async function handle(input: RelayInput): Promise<unknown> {
  if (input.type === "connect") {
    const { applicationId, shardCount, token } = input;
    const rest = new REST({ version: "10" }).setToken(token);
    const sessions = new Map<number, any>();
    const ws = new WebSocketManager({
      token,
      rest,
      shardCount,
      intents: GatewayIntentBits.Guilds | GatewayIntentBits.GuildMessages,
      retrieveSessionInfo: id => sessions.get(id) ?? null,
      updateSessionInfo: (id, session) => void sessions.set(id, session),
    });
    ws.on(WebSocketShardEvents.Error, () => {});
    ws.on(WebSocketShardEvents.Dispatch, (payload, id) => {
      // Bots cannot create interactions, so messages stand for them.
      if (payload.t === "INTERACTION_CREATE" || payload.t === "MESSAGE_CREATE") {
        send({ type: "event", event: { applicationId, shard: { id, count: shardCount }, event: { name: payload.t, data: payload.d } } });
      }
    });
    services.set(applicationId, { rest, ws });
    await ws.connect();
    return undefined;
  }
  if (input.type === "request") {
    const { body, files, method, path, auth } = input.request;
    return services.get(input.applicationId)!.rest.request({
      body,
      auth,
      files: files?.map(({ data, name }) => ({ name, data: data as string })),
      method: method as RequestMethod,
      fullRoute: path,
    });
  }
  await Promise.all([...services.values()].map(({ ws }) => ws.destroy()));
  return undefined;
}

process.on("message", (message: { id: number; input: RelayInput }) => {
  handle(message.input).then(
    result => send({ type: "result", id: message.id, result }),
    (error: Error) => send({ type: "result", id: message.id, error: error.message }),
  );
});
process.on("disconnect", () => process.exit());
