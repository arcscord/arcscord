import type {
  APIActionRowComponent,
  APIButtonComponent,
  APIComponentInMessageActionRow,
  APIOverflowMenuComponent,
  APISelectMenuComponent,
  ButtonStyle,
} from "discord-api-types/v10";
import type { ComponentBuilderLike } from "../shared/component";
import type { ActionRowData, ButtonComponentData, ChannelSelectMenuComponentData, MentionableSelectMenuComponentData, MessageActionRowComponentData, RoleSelectMenuComponentData, StringSelectMenuComponentData, UserSelectMenuComponentData } from "../shared/component-data";
import type { OverflowMenuInput } from "./overflow-menu";
import { ComponentType } from "discord-api-types/v10";
import { rootContext } from "../validation/context";
import { decodeActionRow } from "../validation/interactive";

/** String button styles and Arcscord's historical color aliases. */
export type StringButtonStyle = "primary" | "secondary" | "success" | "danger" | "link" | "premium" | "blurple" | "grey" | "green" | "red";

/**
 * Compatibility button data supporting Arcscord's historical string styles.
 * Standalone consumers should prefer `ButtonComponentData`, raw API data, or a builder.
 */
export type FlexibleButtonData = {
  readonly type?: ComponentType.Button;
  readonly id?: number;
  readonly style: ButtonStyle | StringButtonStyle;
  readonly customId?: string;
  readonly url?: string;
  readonly skuId?: string;
  readonly label?: string;
  readonly emoji?: ButtonComponentData["emoji"];
  readonly disabled?: boolean;
};

/** Discord.js data/builder, raw API data, or compatibility data for one button. */
export type DisplayButton
  = | ButtonComponentData
    | APIButtonComponent
    | ComponentBuilderLike<APIButtonComponent>
    | FlexibleButtonData;

/** Data, builder, or raw API data for one message select menu. */
export type SelectMenuInput
  = | StringSelectMenuComponentData
    | UserSelectMenuComponentData
    | RoleSelectMenuComponentData
    | MentionableSelectMenuComponentData
    | ChannelSelectMenuComponentData
    | APISelectMenuComponent
    | ComponentBuilderLike<APISelectMenuComponent>;

/** Any individual component accepted by a message action row. */
export type ActionRowComponentInput
  = | MessageActionRowComponentData
    | APIComponentInMessageActionRow
    | FlexibleButtonData
    | OverflowMenuInput;

/** Tuple enforcing Discord's limit of one to five buttons in an action row. */
export type ButtonList
  = | [DisplayButton]
    | [DisplayButton, DisplayButton]
    | [DisplayButton, DisplayButton, DisplayButton]
    | [DisplayButton, DisplayButton, DisplayButton, DisplayButton]
    | [DisplayButton, DisplayButton, DisplayButton, DisplayButton, DisplayButton];

/** A button or overflow menu, which may share an action row. */
export type ButtonOrOverflowMenu = DisplayButton | OverflowMenuInput;

/** Tuple enforcing Discord's limit of one to five buttons and overflow menus combined. */
export type ButtonOrOverflowMenuList
  = | [ButtonOrOverflowMenu]
    | [ButtonOrOverflowMenu, ButtonOrOverflowMenu]
    | [ButtonOrOverflowMenu, ButtonOrOverflowMenu, ButtonOrOverflowMenu]
    | [ButtonOrOverflowMenu, ButtonOrOverflowMenu, ButtonOrOverflowMenu, ButtonOrOverflowMenu]
    | [ButtonOrOverflowMenu, ButtonOrOverflowMenu, ButtonOrOverflowMenu, ButtonOrOverflowMenu, ButtonOrOverflowMenu];

/** Valid positional arguments for {@link actionRow}: one-to-five buttons/overflow menus or exactly one select menu. */
export type ActionRowItems = ButtonList | ButtonOrOverflowMenuList | [SelectMenuInput];

/** A resolved action row containing buttons. */
export type ButtonActionRow = APIActionRowComponent<APIButtonComponent>;

/** A resolved action row containing exactly one select menu. */
export type SelectMenuActionRow = APIActionRowComponent<APISelectMenuComponent>;

/** A resolved action row that may combine buttons and overflow menus. */
export type OverflowMenuActionRow = APIActionRowComponent<APIButtonComponent | APIOverflowMenuComponent>;

/** A resolved message action row containing buttons, overflow menus, or one select menu. */
export type MessageActionRow = ButtonActionRow | OverflowMenuActionRow | SelectMenuActionRow;

/** An existing action row accepted inside a Components V2 message or container. */
export type MessageActionRowInput
  = | ActionRowData<MessageActionRowComponentData>
    | {
      readonly type: ComponentType.ActionRow;
      readonly id?: number;
      readonly components: readonly ActionRowComponentInput[];
    }
    | APIActionRowComponent<APIComponentInMessageActionRow>
    | ComponentBuilderLike<APIActionRowComponent<APIComponentInMessageActionRow>>;

/**
 * Creates an action row containing one to five buttons.
 *
 * @param buttons - Discord.js button data/builders, raw `APIButtonComponent` objects,
 * or Arcscord-compatible string-style button definitions.
 * @example
 * ```ts
 * actionRow(saveButton, cancelButton)
 * ```
 */
export function actionRow(...buttons: ButtonList): ButtonActionRow;
/**
 * Creates an action row containing exactly one message select menu.
 *
 * @param selectMenu - A string, user, role, mentionable, or channel select as Discord.js
 * data/builder or raw `APISelectMenuComponent`.
 * @example
 * ```ts
 * actionRow(new StringSelectMenuBuilder().setCustomId("choice").addOptions({ label: "One", value: "one" }))
 * ```
 */
export function actionRow(selectMenu: SelectMenuInput): SelectMenuActionRow;
/**
 * Creates an action row combining one to five buttons and overflow menus.
 *
 * @param components - Buttons and overflow menus in display order.
 * @example
 * ```ts
 * actionRow(warnButton, overflowMenu({ groups: [{ components: [kickItem, banItem] }] }))
 * ```
 */
export function actionRow(...components: ButtonOrOverflowMenuList): OverflowMenuActionRow;
export function actionRow(...components: ActionRowItems): MessageActionRow {
  return decodeActionRow({
    type: ComponentType.ActionRow,
    components,
  }, rootContext("actionRow"));
}
