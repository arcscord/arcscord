import type {
  APIMenuActionItemComponent,
  APIOverflowMenuComponent,
  APIOverflowMenuGroup,
  ComponentType,
  MenuActionItemStyle,
} from "discord-api-types/v10";
import type {
  MenuActionItemComponentData,
  OverflowMenuComponentData,
  OverflowMenuGroupData,
} from "discord.js";
import type { CanonicalComponentData, ComponentBuilderLike } from "./component";
import type { UpTo } from "./list-arguments";
import { ComponentType as DiscordComponentType } from "discord-api-types/v10";
import { resolveListArguments } from "./list-arguments";
import { rootContext } from "./validation/context";
import { decodeMenuActionItem, decodeOverflowMenu } from "./validation/interactive";

/** String aliases for Discord's menu action item styles. */
export type StringMenuActionItemStyle = "default" | "danger" | "link";

/** Menu action item data supporting string styles and an optional component type. */
export type FlexibleMenuActionItemData = {
  readonly type?: ComponentType.MenuActionItem;
  readonly id?: number;
  readonly style?: MenuActionItemStyle | StringMenuActionItemStyle;
  readonly customId?: string;
  readonly url?: string;
  readonly label: string;
  readonly description?: string;
  readonly emoji?: MenuActionItemComponentData["emoji"];
  readonly disabled?: boolean;
};

/** Menu action item input that can be identified without its parent overflow menu. */
export type TypedMenuActionItemInput
  = | MenuActionItemComponentData
    | APIMenuActionItemComponent
    | ComponentBuilderLike<APIMenuActionItemComponent>
    | (FlexibleMenuActionItemData & { readonly type: ComponentType.MenuActionItem });

/** Discord.js data/builder, raw API data, or flexible data for one overflow menu item. */
export type MenuActionItemInput = TypedMenuActionItemInput | FlexibleMenuActionItemData;

/** Options for {@link menuActionItem}. */
export type MenuActionItemOptions = Omit<FlexibleMenuActionItemData, "type">;

/** Discord.js data, an `OverflowMenuGroupBuilder`, or raw API data for one overflow menu group. */
export type OverflowMenuGroupInput
  = | (Omit<OverflowMenuGroupData, "components"> & { readonly components: readonly MenuActionItemInput[] })
    | APIOverflowMenuGroup
    | ComponentBuilderLike<APIOverflowMenuGroup>;

/** Discord.js data, builder, or raw API overflow menu accepted by action rows and section accessories. */
export type OverflowMenuInput
  = | (Omit<OverflowMenuComponentData, "groups"> & { readonly groups: readonly OverflowMenuGroupInput[] })
    | OverflowMenuComponentData
    | APIOverflowMenuComponent
    | ComponentBuilderLike<APIOverflowMenuComponent>;

/** Options for {@link overflowMenu}; every group and item may independently use any supported form. */
export type OverflowMenuOptions = Omit<OverflowMenuComponentData, "type" | "groups"> & {
  readonly groups: readonly OverflowMenuGroupInput[];
};

/** Tuple enforcing Discord's limit of one to eight groups per overflow menu. */
export type OverflowMenuGroupList = UpTo<OverflowMenuGroupInput, 8>;

/** Canonical overflow menu data returned by validation. */
export type CanonicalOverflowMenuComponentData = CanonicalComponentData<OverflowMenuComponentData, ComponentType.OverflowMenu>;

/**
 * Creates an action for an overflow menu group.
 *
 * `discord-api-types` still marks this component as unstable; its API may change.
 *
 * @param options - Required `label`, plus `customId` for default/danger items or `url` for
 * link items. `style` defaults to Discord's default style when omitted.
 * @example
 * ```ts
 * menuActionItem({ customId: "ban", label: "Ban", style: "danger" })
 * ```
 */
export function menuActionItem(options: MenuActionItemOptions): MenuActionItemComponentData {
  return decodeMenuActionItem({ ...options, type: DiscordComponentType.MenuActionItem }, rootContext("menuActionItem"));
}

/**
 * Creates an overflow menu for an action row or a section accessory.
 *
 * `discord-api-types` still marks this component as unstable; its API may change.
 *
 * @param groups - One to eight groups containing at most eight items in total.
 * @example
 * ```ts
 * overflowMenu(
 *   { label: "Moderation", components: [menuActionItem({ customId: "kick", label: "Kick" })] },
 *   { components: [menuActionItem({ customId: "history", label: "History" })] },
 * )
 * ```
 */
export function overflowMenu(...groups: OverflowMenuGroupList): CanonicalOverflowMenuComponentData;
/**
 * Creates an overflow menu with explicit options.
 *
 * @param options - Overflow menu fields such as `id`.
 * @param groups - One to eight groups containing at most eight items in total.
 */
export function overflowMenu(options: Omit<OverflowMenuOptions, "groups">, ...groups: OverflowMenuGroupList): CanonicalOverflowMenuComponentData;
/**
 * Creates an overflow menu from a single object, for example when groups are built dynamically.
 *
 * @param options - One to eight groups containing at most eight items in total, plus an optional `id`.
 */
export function overflowMenu(options: OverflowMenuOptions): CanonicalOverflowMenuComponentData;
export function overflowMenu(
  first: OverflowMenuOptions | Omit<OverflowMenuOptions, "groups"> | OverflowMenuGroupInput,
  ...groups: readonly OverflowMenuGroupInput[]
): CanonicalOverflowMenuComponentData {
  return decodeOverflowMenu({
    ...resolveListArguments("groups", first, groups),
    type: DiscordComponentType.OverflowMenu,
  }, rootContext("overflowMenu"));
}
