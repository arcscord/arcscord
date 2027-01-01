import * as api from "@arcscord/adapter-api";
import * as discordjs from "@arcscord/adapter-discordjs";
import { expectTypeOf, it } from "vitest";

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

it("types execution handlers and error messages for each model", () => {
  const apiHandler: api.CommandExecutionHandler = async (execution, next) => {
    expectTypeOf(execution.user.global_name).toEqualTypeOf<string | null>();
    if (execution.context?.type === "user") {
      expectTypeOf(execution.context.targetUser.id).toBeString();
    }
    const outcome = await next();
    return outcome.kind === "completed" && outcome.exit.status === "defect" ? execution.cancel() : outcome;
  };
  const nativeMessage: discordjs.CommandErrorMessage = ({ exit, incidentId, user }) => {
    expectTypeOf(exit.status).toEqualTypeOf<"defect" | "failure">();
    return { content: `${user.displayName} ${incidentId}`, flags: "Ephemeral" };
  };

  api.createApp({ executionHandlers: [apiHandler], errorMessage: false });
  api.createApp({ executionHandlers: [(_execution, next) => next()], errorMessage: ({ locale }) => locale });
  discordjs.createApp({ errorMessage: nativeMessage });
  // @ts-expect-error an API handler cannot run in a Discord.js App.
  discordjs.createApp({ executionHandlers: [apiHandler] });
  // @ts-expect-error Discord.js flags are not accepted by the API.
  api.createApp({ errorMessage: nativeMessage });
  // @ts-expect-error a handler must return an outcome.
  api.createApp({ executionHandlers: [async (_execution, next) => void await next()] });
});
