import type { MessageV2Builder } from "@arcscord/components";
import type { DiscordJsModel } from "./model.type";
import { createV2Message } from "@arcscord/components";

type Reply = DiscordJsModel["command"]["reply"];
type EditReply = DiscordJsModel["command"]["editReply"];

/** Options of a reply, and those which only exist when editing it. */
type MessageOptions = Reply & Omit<EditReply, keyof Reply>;

/**
 * Creates a Components V2 message, to be sent as a reply, an edit or a
 * follow-up. It accepts the message options of Discord.js.
 *
 * @example
 * ```ts
 * ctx.reply(v2Message(
 *   { allowedMentions: { parse: [] } },
 *   container("## Ready", actionRow(confirmButton)),
 * ));
 * ```
 */
export const v2Message: MessageV2Builder<MessageOptions> = createV2Message<MessageOptions>();
