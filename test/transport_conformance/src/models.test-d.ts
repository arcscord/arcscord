import * as api from "@arcscord/adapter-api";
import * as discordjs from "@arcscord/adapter-discordjs";
import { it } from "vitest";

it("requires the total number of shards along with shard IDs", () => {
  api.createClient({ token: "t", intents: 0, shardCount: 4, shardIds: [0, 1] });
  discordjs.createClient({ token: "t", intents: [], shardCount: 4, shards: [0, 1] });
  // @ts-expect-error shardCount is missing.
  void (() => api.createClient({ token: "t", intents: 0, shardIds: [0, 1] }));
  // @ts-expect-error shardCount is missing.
  void (() => discordjs.createClient({ token: "t", intents: [], shards: [0, 1] }));
});

it("refuses clients from another model", () => {
  const apiClient = api.createClient({ token: "", intents: 0 });
  const nativeClient = discordjs.createClient({ token: "", intents: [] });

  api.createApp({ clients: [apiClient] });
  discordjs.createApp({ clients: [nativeClient] });
  // @ts-expect-error a Discord.js client cannot join an API App.
  api.createApp({ clients: [nativeClient] });
  // @ts-expect-error an API client cannot join a Discord.js App.
  discordjs.createApp({ clients: [apiClient] });
});

it("refuses commands from another model", () => {
  const apiCommand = api.createCommand({ name: "a", description: "", run: ctx => ctx.reply("") });
  const nativeCommand = discordjs.createCommand({ name: "a", description: "", run: ctx => ctx.reply("") });

  api.createApp({ commands: [apiCommand] }).loadCommands([apiCommand]);
  const app = discordjs.createApp({ commands: [nativeCommand] });
  app.loadCommands([nativeCommand]);
  // @ts-expect-error a Discord.js command cannot run in an API App.
  api.createApp({ commands: [nativeCommand] });
  // @ts-expect-error an API command cannot run in a Discord.js App.
  app.loadCommands([apiCommand]);
});
