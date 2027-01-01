import type { MessageV2Builder } from "@arcscord/components";
import type { ApiModel } from "./model.type";
import { createV2Message } from "@arcscord/components";

type Reply = ApiModel["command"]["reply"];
type EditReply = ApiModel["command"]["editReply"];

/** Options of a reply, and those which only exist when editing it. */
type MessageOptions = Reply & Omit<EditReply, keyof Reply>;

/**
 * Creates a Components V2 message, to be sent as a reply, an edit or a
 * follow-up. It accepts the message options of the Discord API.
 *
 * @example
 * ```ts
 * ctx.reply(v2Message(
 *   { allowed_mentions: { parse: [] } },
 *   container("## Ready", actionRow(confirmButton)),
 * ));
 * ```
 */
export const v2Message: MessageV2Builder<MessageOptions> = createV2Message<MessageOptions>();
