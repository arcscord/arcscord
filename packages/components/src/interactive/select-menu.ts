import type {
  APIChannelSelectComponent,
  APIMentionableSelectComponent,
  APIRoleSelectComponent,
  APISelectMenuOption,
  APIStringSelectComponent,
  APIUserSelectComponent,
  ChannelType,
} from "discord-api-types/v10";
import type { ComponentBuilderLike } from "../shared/component";
import type {
  ChannelSelectMenuComponentData,
  MentionableSelectMenuComponentData,
  RoleSelectMenuComponentData,
  SelectMenuComponentOptionData,
  StringSelectMenuComponentData,
  UserSelectMenuComponentData,
} from "../shared/component-data";
import type { StringChannelType } from "../validation/component-kinds";
import { ComponentType } from "discord-api-types/v10";
import { rootContext } from "../validation/context";
import { decodeSelectMenu } from "../validation/interactive";

/** An option as data, a builder, raw API data, or a string used as both its label and its value. */
export type SelectMenuOptionInput
  = | string
    | SelectMenuComponentOptionData
    | APISelectMenuOption
    | ComponentBuilderLike<APISelectMenuOption>;

/** `required` only exists in modals. */
type MessageSelectOptions<Data> = Omit<Data, "required" | "type">;

/** Options for {@link stringSelectMenu}. */
export type StringSelectMenuOptions = Omit<MessageSelectOptions<StringSelectMenuComponentData>, "options"> & {
  readonly options: readonly SelectMenuOptionInput[];
};

/** Options for {@link userSelectMenu}. */
export type UserSelectMenuOptions = MessageSelectOptions<UserSelectMenuComponentData>;

/** Options for {@link roleSelectMenu}. */
export type RoleSelectMenuOptions = MessageSelectOptions<RoleSelectMenuComponentData>;

/** Options for {@link mentionableSelectMenu}. */
export type MentionableSelectMenuOptions = MessageSelectOptions<MentionableSelectMenuComponentData>;

/** Options for {@link channelSelectMenu}. */
export type ChannelSelectMenuOptions = Omit<MessageSelectOptions<ChannelSelectMenuComponentData>, "channelTypes"> & {
  readonly channelTypes?: readonly (ChannelType | StringChannelType)[];
};

/**
 * Creates a menu of fixed options. Put it in an `actionRow(...)`.
 *
 * @example
 * ```ts
 * actionRow(stringSelectMenu({ customId: "kind", options: ["bug", { label: "New idea", value: "idea" }] }))
 * ```
 */
export function stringSelectMenu(options: StringSelectMenuOptions): APIStringSelectComponent {
  return decodeSelectMenu({ ...options, type: ComponentType.StringSelect }, rootContext("stringSelectMenu")) as APIStringSelectComponent;
}

/** Creates a menu of server members or users. Put it in an `actionRow(...)`. */
export function userSelectMenu(options: UserSelectMenuOptions): APIUserSelectComponent {
  return decodeSelectMenu({ ...options, type: ComponentType.UserSelect }, rootContext("userSelectMenu")) as APIUserSelectComponent;
}

/** Creates a menu of server roles. Put it in an `actionRow(...)`. */
export function roleSelectMenu(options: RoleSelectMenuOptions): APIRoleSelectComponent {
  return decodeSelectMenu({ ...options, type: ComponentType.RoleSelect }, rootContext("roleSelectMenu")) as APIRoleSelectComponent;
}

/** Creates a menu of users and roles. Put it in an `actionRow(...)`. */
export function mentionableSelectMenu(options: MentionableSelectMenuOptions): APIMentionableSelectComponent {
  return decodeSelectMenu({ ...options, type: ComponentType.MentionableSelect }, rootContext("mentionableSelectMenu")) as APIMentionableSelectComponent;
}

/**
 * Creates a menu of server channels. Put it in an `actionRow(...)`.
 *
 * @example
 * ```ts
 * actionRow(channelSelectMenu({ customId: "channel", channelTypes: ["guildText"] }))
 * ```
 */
export function channelSelectMenu(options: ChannelSelectMenuOptions): APIChannelSelectComponent {
  return decodeSelectMenu({ ...options, type: ComponentType.ChannelSelect }, rootContext("channelSelectMenu")) as APIChannelSelectComponent;
}
