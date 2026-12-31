import type { BaseContext } from "../context";
import type { IncomingCommand } from "../interaction";
import type { ArcModel } from "../model";
import type { SlashCommand } from "./command.type";
import type { DeferReplyOptions, ReplyResult, SlashCommandContext } from "./command_context.type";
import { error, ok } from "@arcscord/error";
import { runOperation } from "../interaction/interaction_operation";

/** Creates the context given to middlewares, then to the command. */
export function createCommandContext<Model extends ArcModel>(
  origin: BaseContext<Model>,
  command: SlashCommand<Model>,
  incoming: IncomingCommand<Model>,
  options: Record<string, unknown>,
): SlashCommandContext<Model> {
  const { responder } = incoming;
  const send = (operation: "editReply" | "followUp" | "reply") =>
    (message: object | string, extra?: object): Promise<ReplyResult> => {
      const payload = typeof message === "string" ? { ...extra, content: message } : message;
      return runOperation(operation, async () => {
        await responder[operation](payload);
        return true as const;
      });
    };

  const context = {
    ...incoming.context,
    ...origin,
    type: "slash",
    command,
    interaction: incoming.interaction,
    user: incoming.user,
    guildId: incoming.guildId,
    channelId: incoming.channelId,
    locale: incoming.locale,
    options,
    additional: {},
    get deferred() {
      return responder.deferred;
    },
    get replied() {
      return responder.replied;
    },
    reply: send("reply"),
    editReply: send("editReply"),
    followUp: send("followUp"),
    deferReply: (deferOptions: DeferReplyOptions = {}) => runOperation("deferReply", async () => {
      await responder.deferReply(deferOptions);
      return true as const;
    }),
    fetchReply: () => runOperation("fetchReply", () => responder.fetchReply()),
    ok: (value: string | true = true) => ok(value),
    error,
    inGuild: () => incoming.guildId !== null,
  } satisfies Record<Exclude<keyof SlashCommandContext, "shard">, unknown>;

  // The types of the options and of the model members are guaranteed by the parser and the adapter.
  return context as unknown as SlashCommandContext<Model>;
}
