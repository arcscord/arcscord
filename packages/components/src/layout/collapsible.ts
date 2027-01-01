import type {
  APICollapsibleComponent,
  APICollapsibleItem,
} from "discord-api-types/v10";
import type { FileComponentInput } from "../display/file";
import type { MediaGalleryComponentInput } from "../display/media-gallery";
import type { SeparatorComponentInput } from "../display/separator";
import type { TextDisplayInput } from "../display/text";
import type { MessageActionRowInput } from "../interactive/action-row";
import type { ComponentBuilderLike } from "../shared/component";
import type { CollapsibleComponentData, CollapsibleItemData } from "../shared/component-data";
import type { UpTo } from "../shared/list-arguments";
import type { SectionComponentInput } from "./section";
import { ComponentType } from "discord-api-types/v10";
import { resolveListArguments } from "../shared/list-arguments";
import { rootContext } from "../validation/context";
import { decodeCollapsible } from "../validation/layout";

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
    | CollapsibleItemData
    | APICollapsibleItem
    | ComponentBuilderLike<APICollapsibleItem>;

/** Discord.js data, builder, or raw API collapsible accepted by messages and containers. */
export type CollapsibleComponentInput
  = | (Omit<CollapsibleComponentData, "items"> & { readonly items: readonly CollapsibleItemInput[] })
    | CollapsibleComponentData
    | APICollapsibleComponent
    | ComponentBuilderLike<APICollapsibleComponent>;

/** Options for {@link collapsible}; every item may independently use any supported form. */
export type CollapsibleOptions = Omit<CollapsibleComponentData, "type" | "items"> & {
  readonly items: readonly CollapsibleItemInput[];
};

/** Tuple enforcing Discord's limit of one to ten items per collapsible. */
export type CollapsibleItemList = UpTo<CollapsibleItemInput, 10>;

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
export function collapsible(...items: CollapsibleItemList): APICollapsibleComponent;
/**
 * Creates a collapsible with explicit options.
 *
 * @param options - Collapsible fields such as `id`.
 * @param items - One to ten items.
 */
export function collapsible(options: Omit<CollapsibleOptions, "items">, ...items: CollapsibleItemList): APICollapsibleComponent;
/**
 * Creates a collapsible from a single object, for example when items are built dynamically.
 *
 * @param options - One to ten items, plus an optional `id`.
 */
export function collapsible(options: CollapsibleOptions): APICollapsibleComponent;
export function collapsible(
  first: CollapsibleOptions | Omit<CollapsibleOptions, "items"> | CollapsibleItemInput,
  ...items: readonly CollapsibleItemInput[]
): APICollapsibleComponent {
  return decodeCollapsible({
    ...resolveListArguments("items", first, items),
    type: ComponentType.Collapsible,
  }, rootContext("collapsible"));
}
