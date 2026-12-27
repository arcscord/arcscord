import type { APICollapsibleComponent, APICollapsibleItem } from "discord-api-types/v10";
import type {
  CollapsibleComponentData,
  CollapsibleItemData,
  FileComponentData,
  MediaGalleryComponentData,
  SeparatorComponentData,
  TextDisplayComponentData,
} from "discord.js";
import type { MessageActionRow, MessageActionRowInput } from "./action-row";
import type { CanonicalComponentData, ComponentBuilderLike } from "./component";
import type { FileComponentInput } from "./file";
import type { UpTo } from "./list-arguments";
import type { MediaGalleryComponentInput } from "./media-gallery";
import type { CanonicalSectionComponentData, SectionComponentInput } from "./section";
import type { SeparatorComponentInput } from "./separator";
import type { TextDisplayInput } from "./text";
import { ComponentType } from "discord-api-types/v10";
import { resolveListArguments } from "./list-arguments";
import { rootContext } from "./validation/context";
import { decodeCollapsible } from "./validation/layout";

/** Any valid child of a {@link collapsible} item. Collapsibles and containers cannot be nested here. */
export type CollapsibleChild
  = | TextDisplayInput
    | MessageActionRowInput
    | FileComponentInput
    | MediaGalleryComponentInput
    | SectionComponentInput
    | SeparatorComponentInput;

/** Flexible data, a `CollapsibleItemBuilder`, or a raw API collapsible item. */
export type CollapsibleItemInput
  = | (Omit<CollapsibleItemData, "components"> & { readonly components: readonly CollapsibleChild[] })
    | APICollapsibleItem
    | ComponentBuilderLike<APICollapsibleItem>;

/** Discord.js data, builder, or raw API collapsible accepted by messages and containers. */
export type CollapsibleComponentInput
  = | (Omit<CollapsibleComponentData, "items"> & { readonly items: readonly CollapsibleItemInput[] })
    | CanonicalCollapsibleComponentData
    | CollapsibleComponentData
    | APICollapsibleComponent
    | ComponentBuilderLike<APICollapsibleComponent>;

/** Options for {@link collapsible}; every item may independently use any supported form. */
export type CollapsibleOptions = Omit<CollapsibleComponentData, "type" | "items"> & {
  readonly items: readonly CollapsibleItemInput[];
};

/** Tuple enforcing Discord's limit of one to ten items per collapsible. */
export type CollapsibleItemList = UpTo<CollapsibleItemInput, 10>;

/** Canonical child stored in a validated collapsible item. */
export type CanonicalCollapsibleChild
  = | MessageActionRow
    | CanonicalComponentData<FileComponentData, ComponentType.File>
    | CanonicalComponentData<MediaGalleryComponentData, ComponentType.MediaGallery>
    | CanonicalSectionComponentData
    | CanonicalComponentData<SeparatorComponentData, ComponentType.Separator>
    | CanonicalComponentData<TextDisplayComponentData, ComponentType.TextDisplay>;

/** Canonical item stored in a validated collapsible. */
export type CanonicalCollapsibleItemData = {
  readonly label: string;
  readonly description?: string;
  readonly expanded?: boolean;
  readonly components: readonly CanonicalCollapsibleChild[];
};

/** Canonical collapsible data returned by validation. */
export type CanonicalCollapsibleComponentData = {
  readonly type: ComponentType.Collapsible;
  readonly id?: number;
  readonly items: readonly CanonicalCollapsibleItemData[];
};

/**
 * Creates a collapsible whose items users can expand or collapse.
 *
 * `discord-api-types` still marks this component as unstable; its API may change.
 *
 * @param items - One to ten items, each with a `label`, optional `description` and
 * `expanded` state, and at least one child component. Strings become text displays.
 * @example
 * ```ts
 * collapsible(
 *   { label: "New content", expanded: true, components: ["Two new heroes."] },
 *   { label: "Fixes", components: ["- Fixed a bug"] },
 * )
 * ```
 */
export function collapsible(...items: CollapsibleItemList): CanonicalCollapsibleComponentData;
/**
 * Creates a collapsible with explicit options.
 *
 * @param options - Collapsible fields such as `id`.
 * @param items - One to ten items.
 */
export function collapsible(options: Omit<CollapsibleOptions, "items">, ...items: CollapsibleItemList): CanonicalCollapsibleComponentData;
/**
 * Creates a collapsible from a single object, for example when items are built dynamically.
 *
 * @param options - One to ten items, plus an optional `id`.
 */
export function collapsible(options: CollapsibleOptions): CanonicalCollapsibleComponentData;
export function collapsible(
  first: CollapsibleOptions | Omit<CollapsibleOptions, "items"> | CollapsibleItemInput,
  ...items: readonly CollapsibleItemInput[]
): CanonicalCollapsibleComponentData {
  return decodeCollapsible({
    ...resolveListArguments("items", first, items),
    type: ComponentType.Collapsible,
  }, rootContext("collapsible"));
}
