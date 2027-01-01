import type {
  APIComponentInCollapsibleItem,
  APIComponentInContainer,
  APIComponentInMessageActionRow,
  APIMessageComponentEmoji,
  APISelectMenuDefaultValue,
  APITextInputComponent,
  ButtonStyle,
  ChannelType,
  ComponentType,
  MenuActionItemStyle,
  SelectMenuDefaultValueType,
  SeparatorSpacingSize,
  TextInputStyle,
  ThumbnailSize,
} from "discord-api-types/v10";
import type { BaseComponentData, ComponentBuilderLike } from "./component";

/** An emoji object, or its text such as `"👍"`, `"<:name:id>"` or an id. */
export type ComponentEmojiResolvable = APIMessageComponentEmoji | string;

/** Reference to an external or uploaded file. */
export type UnfurledMediaItemData = {
  url: string;
};

/** Data of a text display. */
export type TextDisplayComponentData = BaseComponentData & {
  content: string;
};

/** Data of a thumbnail. */
export type ThumbnailComponentData = BaseComponentData & {
  media: UnfurledMediaItemData;
  description?: string;
  spoiler?: boolean;
  size?: ThumbnailSize;
};

/** Data of one media gallery item. */
export type MediaGalleryItemData = {
  media: UnfurledMediaItemData;
  description?: string;
  spoiler?: boolean;
};

/** Data of a media gallery. */
export type MediaGalleryComponentData = BaseComponentData & {
  items: readonly MediaGalleryItemData[];
};

/** Data of a file display. */
export type FileComponentData = BaseComponentData & {
  file: UnfurledMediaItemData;
  spoiler?: boolean;
};

/** Data of a separator. */
export type SeparatorComponentData = BaseComponentData & {
  spacing?: SeparatorSpacingSize;
  divider?: boolean;
};

type BaseButtonComponentData = BaseComponentData & {
  type: ComponentType.Button;
  disabled?: boolean;
  emoji?: ComponentEmojiResolvable;
  label?: string;
};

/** Data of a button opening a link. */
export type LinkButtonComponentData = BaseButtonComponentData & {
  style: ButtonStyle.Link;
  url: string;
};

/** Data of a button sending an interaction. */
export type InteractionButtonComponentData = BaseButtonComponentData & {
  style: Exclude<ButtonStyle, ButtonStyle.Link>;
  customId: string;
};

/** Data of a link or interaction button. */
export type ButtonComponentData = InteractionButtonComponentData | LinkButtonComponentData;

type BaseMenuActionItemComponentData = BaseComponentData & {
  type: ComponentType.MenuActionItem;
  label: string;
  description?: string;
  emoji?: ComponentEmojiResolvable;
  disabled?: boolean;
};

/** Data of an overflow menu item sending an interaction. */
export type InteractionMenuActionItemComponentData = BaseMenuActionItemComponentData & {
  style?: MenuActionItemStyle.Danger | MenuActionItemStyle.Default;
  customId: string;
};

/** Data of an overflow menu item opening a link. */
export type LinkMenuActionItemComponentData = BaseMenuActionItemComponentData & {
  style: MenuActionItemStyle.Link;
  url: string;
};

/** Data of an overflow menu item. */
export type MenuActionItemComponentData = InteractionMenuActionItemComponentData | LinkMenuActionItemComponentData;

/** Data of an overflow menu group. */
export type OverflowMenuGroupData = {
  label?: string;
  components: readonly MenuActionItemComponentData[];
};

/** Data of an overflow menu. */
export type OverflowMenuComponentData = BaseComponentData & {
  type: ComponentType.OverflowMenu;
  groups: readonly OverflowMenuGroupData[];
};

type BaseSelectMenuComponentData = BaseComponentData & {
  customId: string;
  disabled?: boolean;
  maxValues?: number;
  minValues?: number;
  placeholder?: string;
  required?: boolean;
};

/** Data of one string select option. */
export type SelectMenuComponentOptionData = {
  label: string;
  value: string;
  description?: string;
  emoji?: ComponentEmojiResolvable;
  default?: boolean;
};

/** Data of a string select menu. */
export type StringSelectMenuComponentData = BaseSelectMenuComponentData & {
  type: ComponentType.StringSelect;
  options: readonly SelectMenuComponentOptionData[];
};

/** Data of a user select menu. */
export type UserSelectMenuComponentData = BaseSelectMenuComponentData & {
  type: ComponentType.UserSelect;
  defaultValues?: readonly APISelectMenuDefaultValue<SelectMenuDefaultValueType.User>[];
};

/** Data of a role select menu. */
export type RoleSelectMenuComponentData = BaseSelectMenuComponentData & {
  type: ComponentType.RoleSelect;
  defaultValues?: readonly APISelectMenuDefaultValue<SelectMenuDefaultValueType.Role>[];
};

/** Data of a mentionable select menu. */
export type MentionableSelectMenuComponentData = BaseSelectMenuComponentData & {
  type: ComponentType.MentionableSelect;
  defaultValues?: readonly APISelectMenuDefaultValue<SelectMenuDefaultValueType.Role | SelectMenuDefaultValueType.User>[];
};

/** Data of a channel select menu. */
export type ChannelSelectMenuComponentData = BaseSelectMenuComponentData & {
  type: ComponentType.ChannelSelect;
  channelTypes?: readonly ChannelType[];
  defaultValues?: readonly APISelectMenuDefaultValue<SelectMenuDefaultValueType.Channel>[];
};

/** Data or builder of any component allowed in a message action row. */
export type MessageActionRowComponentData
  = | ButtonComponentData
    | ChannelSelectMenuComponentData
    | ComponentBuilderLike<APIComponentInMessageActionRow>
    | MentionableSelectMenuComponentData
    | OverflowMenuComponentData
    | RoleSelectMenuComponentData
    | StringSelectMenuComponentData
    | UserSelectMenuComponentData;

/** Data of an action row. */
export type ActionRowData<Component> = BaseComponentData & {
  components: readonly Component[];
};

/** Data of a section. */
export type SectionComponentData = BaseComponentData & {
  accessory: ButtonComponentData | OverflowMenuComponentData | ThumbnailComponentData;
  components: readonly TextDisplayComponentData[];
};

/** Data of a text input, in a modal. */
export type TextInputComponentData = BaseComponentData & {
  type: ComponentType.TextInput;
  customId: string;
  style: TextInputStyle;
  label?: string;
  minLength?: number;
  maxLength?: number;
  required?: boolean;
  value?: string;
  placeholder?: string;
};

/**
 * Data of an action row nested in another component. Discord.js also allows
 * text inputs in its type, so they are accepted here and refused by validation.
 */
type NestedActionRowData = ActionRowData<
  ComponentBuilderLike<APITextInputComponent> | MessageActionRowComponentData | TextInputComponentData
>;

/** Data of any component allowed in a collapsible item. */
export type ComponentInCollapsibleData
  = | FileComponentData
    | MediaGalleryComponentData
    | NestedActionRowData
    | SectionComponentData
    | SeparatorComponentData
    | TextDisplayComponentData;

/** Data of one collapsible item. */
export type CollapsibleItemData = {
  label: string;
  description?: string;
  expanded?: boolean;
  components: readonly (ComponentBuilderLike<APIComponentInCollapsibleItem> | ComponentInCollapsibleData)[];
};

/** Data of a collapsible. */
export type CollapsibleComponentData = BaseComponentData & {
  type: ComponentType.Collapsible;
  items: readonly CollapsibleItemData[];
};

/** Data of any component allowed in a container. */
export type ComponentInContainerData = CollapsibleComponentData | ComponentInCollapsibleData;

/** Data of a container. */
export type ContainerComponentData = BaseComponentData & {
  components: readonly (ComponentBuilderLike<APIComponentInContainer> | ComponentInContainerData)[];
  accentColor?: number;
  spoiler?: boolean;
};
