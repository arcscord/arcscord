import type { ThumbnailInput } from "../display/thumbnail";
import type { DisplayButton, SelectMenuInput } from "../interactive/action-row";
import type { OverflowMenuInput, TypedMenuActionItemInput } from "../interactive/overflow-menu";
import type { ContainerChild, ContainerComponentInput } from "../layout/container";
import type { MessageV2Child, MessageV2Flags, MessageV2ResetFields } from "../message/message";
/** Any individual component shape accepted by {@link validateMessageComponent}. */
export type MessageComponentInput
  = | ContainerChild
    | ContainerComponentInput
    | DisplayButton
    | OverflowMenuInput
    | SelectMenuInput
    | ThumbnailInput
    | TypedMenuActionItemInput;

/** Complete payload shape accepted by {@link validateV2Message}. */
export type MessageV2ValidationInput = MessageV2ResetFields & {
  readonly components: readonly MessageV2Child[];
  readonly flags: MessageV2Flags;
};
