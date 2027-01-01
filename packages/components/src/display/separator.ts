import type {
  APISeparatorComponent,
  SeparatorSpacingSize,
} from "discord-api-types/v10";
import type { ComponentBuilderLike } from "../shared/component";
import type { SeparatorComponentData } from "../shared/component-data";
import { ComponentType } from "discord-api-types/v10";
import { rootContext } from "../validation/context";
import { decodeSeparator } from "../validation/display";

/** String separator spacing shortcuts accepted by {@link separator}. */
export type StringSeparatorSpacingSize = "small" | "large";

/**
 * Separator data has no required field and Discord.js does not type its `type`,
 * so without these fields it would also accept any button or menu.
 */
type NotInteractive = {
  readonly customId?: never;
  readonly custom_id?: never;
  readonly groups?: never;
  readonly style?: never;
};

/** Discord.js data, raw API data, or a builder accepted as a separator child. */
export type SeparatorComponentInput
  = | (Omit<SeparatorComponentData, "spacing"> & NotInteractive & {
    readonly spacing?: SeparatorSpacingSize | StringSeparatorSpacingSize;
  })
  | APISeparatorComponent
  | ComponentBuilderLike<APISeparatorComponent>;

/** Options for {@link separator}, with string spacing shortcuts. */
export type SeparatorOptions = Omit<SeparatorComponentData, "type" | "spacing"> & {
  readonly spacing?: SeparatorSpacingSize | StringSeparatorSpacingSize;
};

/**
 * Creates a separator component.
 *
 * @param options - Optional `divider`, `id`, and numeric or `"small" | "large"` spacing.
 * Separators have no children.
 * @example
 * ```ts
 * separator({ divider: true, spacing: "large" })
 * ```
 */
export function separator(options: SeparatorOptions = {}): APISeparatorComponent {
  return decodeSeparator({ ...options, type: ComponentType.Separator }, rootContext("separator"));
}
