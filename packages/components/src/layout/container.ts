import type {
  APIContainerComponent,
} from "discord-api-types/v10";
import type { ComponentBuilderLike } from "../shared/component";
import type { ContainerComponentData } from "../shared/component-data";
import type { CollapsibleChild, CollapsibleComponentInput } from "./collapsible";
import { ComponentType } from "discord-api-types/v10";
import { isComponentInput, rootContext } from "../validation/context";
import { decodeContainer } from "../validation/layout";

/** Any valid non-container child accepted by {@link container}. */
export type ContainerChild = CollapsibleChild | CollapsibleComponentInput;

/** Options for {@link container}; its components are positional children. */
export type ContainerOptions = Omit<ContainerComponentData, "type" | "components" | "accentColor"> & {
  readonly accentColor?: number | null;
};

/** Discord.js data/builder, raw API data, or a flexible top-level container. */
export type ContainerComponentInput
  = | (Omit<ContainerComponentData, "components" | "accentColor"> & {
    readonly components: readonly ContainerChild[];
    readonly accentColor?: number | null;
  })
  | ContainerComponentData
  | APIContainerComponent
  | ComponentBuilderLike<APIContainerComponent>;

function isOptionsObject(value: ContainerOptions | ContainerChild): value is ContainerOptions {
  return typeof value === "object" && value !== null && !isComponentInput(value);
}

/**
 * Creates a container from valid Discord Components V2 children.
 *
 * @param child - First string/text display, section, separator, media gallery, file,
 * collapsible, or message action row. Discord.js data/builders and raw API objects are accepted.
 * @param children - Additional children of the same supported kinds. Containers cannot nest.
 * @example
 * ```ts
 * container({ accentColor: 0x5865F2 }, "## Status", separator(), actionRow(refreshButton))
 * ```
 */
export function container(child: ContainerChild, ...children: ContainerChild[]): APIContainerComponent;
/**
 * Creates a container with explicit options.
 *
 * @param options - Optional `id`, `accentColor` (including `null`), and `spoiler`.
 * @param child - First supported non-container child.
 * @param children - Additional supported non-container children.
 */
export function container(options: ContainerOptions, child: ContainerChild, ...children: ContainerChild[]): APIContainerComponent;
export function container(first: ContainerOptions | ContainerChild, ...children: ContainerChild[]): APIContainerComponent {
  const options = isOptionsObject(first) ? first : {};
  const allChildren: readonly unknown[] = isOptionsObject(first) ? children : [first, ...children];
  return decodeContainer({
    type: ComponentType.Container,
    ...(options.id === undefined ? {} : { id: options.id }),
    ...(options.accentColor === undefined || options.accentColor === null ? {} : { accentColor: options.accentColor }),
    ...(options.spoiler === undefined ? {} : { spoiler: options.spoiler }),
    components: allChildren,
  }, rootContext("container"));
}
