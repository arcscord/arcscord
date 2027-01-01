import type {
  APIMessageTopLevelComponent,
} from "discord-api-types/v10";
import type { ContainerChild, ContainerComponentInput } from "../layout/container";
import { MessageFlags } from "discord-api-types/v10";
import { isComponentInput, rootContext } from "../validation/context";
import { decodeMessageFlags, decodeV2Message } from "../validation/message";

/** Any top-level child accepted by {@link v2Message}. */
export type MessageV2Child = ContainerChild | ContainerComponentInput;

/** Message flags as a number, a flag name, a bit field such as `MessageFlagsBitField`, or a list of these. */
export type MessageV2Flags
  = | number
    | `${bigint}`
    | keyof typeof MessageFlags
    | { readonly bitfield: number }
    | readonly MessageV2Flags[];

/** Body created by {@link v2Message}, in the format of the Discord API. */
export type MessageV2Payload = {
  components: APIMessageTopLevelComponent[];
  flags: number;
};

/**
 * Empty legacy-field values accepted while migrating a message to Components V2.
 * Discord requires them when the edited message previously used these fields.
 */
export type MessageV2ResetFields = {
  readonly content?: null;
  readonly embeds?: readonly [];
  readonly poll?: null;
  readonly stickers?: readonly [];
  readonly sticker_ids?: readonly [];
};

/** Fields that {@link v2Message} checks in any options. Other fields are kept as they are. */
export type MessageV2Options = MessageV2ResetFields & {
  readonly flags?: MessageV2Flags;
  readonly components?: never;
  readonly toJSON?: never;
  readonly type?: never;
};

/** Options of a message type, without the fields that Components V2 replaces or forbids. */
export type MessageV2OptionsOf<Message extends object>
  = MessageV2ResetFields & Omit<Message, keyof MessageV2ResetFields | "components" | "sharedClientTheme" | "shared_client_theme">;

/** A {@link v2Message} function that only accepts the options of one message type. */
export type MessageV2Builder<Message extends object> = {
  (child: MessageV2Child, ...children: MessageV2Child[]): MessageV2Payload;
  <const Options extends MessageV2OptionsOf<Message>>(
    options: Options & { readonly [Key in Exclude<keyof Options, keyof MessageV2OptionsOf<Message>>]: never },
    child: MessageV2Child,
    ...children: MessageV2Child[]
  ): MessageV2Payload & Omit<Options, "flags">;
};

function isOptionsObject(value: MessageV2Child | MessageV2Options): value is MessageV2Options {
  return typeof value === "object" && value !== null && !isComponentInput(value);
}

/**
 * Creates a Discord Components V2 message body.
 *
 * @param child - First string, action row, collapsible, container, file, gallery, section, separator,
 * or text display as data, a builder, or raw API data.
 * @param children - Additional supported top-level children.
 * @example
 * ```ts
 * await interaction.reply(v2Message(container("## Ready", actionRow(confirmButton))))
 * ```
 */
export function v2Message(child: MessageV2Child, ...children: MessageV2Child[]): MessageV2Payload;
/**
 * Creates a Discord Components V2 message body with message options.
 *
 * Options are returned unchanged, so a misspelled one is not reported here.
 * Use {@link createV2Message} to check them.
 *
 * @param options - Options of your Discord library, and explicit resets (`content: null`,
 * `embeds: []`) when the edited message used legacy fields.
 * @param child - First supported top-level child.
 * @param children - Additional supported top-level children.
 */
export function v2Message<const Options extends object>(
  options: MessageV2Options & Options,
  child: MessageV2Child,
  ...children: MessageV2Child[]
): MessageV2Payload & Omit<Options, "flags">;
export function v2Message(first: MessageV2Child | MessageV2Options, ...children: MessageV2Child[]): MessageV2Payload {
  const options = isOptionsObject(first) ? first : {};
  const allChildren = isOptionsObject(first) ? children : [first, ...children];
  return decodeV2Message({
    ...options,
    flags: decodeMessageFlags(options.flags, rootContext("message.flags")) | MessageFlags.IsComponentsV2,
    components: allChildren,
  }, rootContext("message"));
}

/**
 * Returns {@link v2Message} limited to the options of one message type.
 *
 * @example
 * ```ts
 * import type { InteractionReplyOptions } from "discord.js";
 *
 * const v2Message = createV2Message<InteractionReplyOptions>();
 * await interaction.reply(v2Message({ allowedMentions: { parse: [] } }, "Hello"));
 * ```
 */
export function createV2Message<Message extends object>(): MessageV2Builder<Message> {
  return v2Message as MessageV2Builder<Message>;
}
