import type {
  APIButtonComponentWithCustomId,
  APIButtonComponentWithSKUId,
  APIButtonComponentWithURL,
} from "discord-api-types/v10";
import type { ComponentEmojiResolvable } from "../shared/component-data";
import type { FlexibleButtonData, StringButtonStyle } from "./action-row";
import { ButtonStyle, ComponentType } from "discord-api-types/v10";
import { rootContext } from "../validation/context";
import { decodeButton } from "../validation/interactive";

/** Text and emoji of a button, which needs at least one of them. */
export type ButtonContent
  = | { readonly label: string; readonly emoji?: ComponentEmojiResolvable }
    | { readonly label?: string; readonly emoji: ComponentEmojiResolvable };

type BaseButtonOptions = Pick<FlexibleButtonData, "disabled" | "id">;

/** Options for {@link button}. */
export type ButtonOptions = BaseButtonOptions & ButtonContent & {
  readonly customId: string;
  readonly style: Exclude<ButtonStyle, ButtonStyle.Link | ButtonStyle.Premium> | Exclude<StringButtonStyle, "link" | "premium">;
};

/** Options for {@link linkButton}. */
export type LinkButtonOptions = BaseButtonOptions & ButtonContent & {
  readonly url: string;
};

/** Options for {@link premiumButton}. Discord chooses its text and emoji. */
export type PremiumButtonOptions = BaseButtonOptions & {
  readonly skuId: string;
};

/**
 * Creates a button that sends an interaction.
 *
 * @example
 * ```ts
 * actionRow(button({ customId: "save", label: "Save", style: "primary" }))
 * ```
 */
export function button(options: ButtonOptions): APIButtonComponentWithCustomId {
  return decodeButton({ ...options, type: ComponentType.Button }, rootContext("button")) as APIButtonComponentWithCustomId;
}

/**
 * Creates a button that opens a link, without sending an interaction.
 *
 * @example
 * ```ts
 * actionRow(linkButton({ url: "https://discord.com", label: "Discord" }))
 * ```
 */
export function linkButton(options: LinkButtonOptions): APIButtonComponentWithURL {
  return decodeButton({ ...options, type: ComponentType.Button, style: ButtonStyle.Link }, rootContext("linkButton")) as APIButtonComponentWithURL;
}

/** Creates a button that opens the purchase of a SKU. */
export function premiumButton(options: PremiumButtonOptions): APIButtonComponentWithSKUId {
  return decodeButton({ ...options, type: ComponentType.Button, style: ButtonStyle.Premium }, rootContext("premiumButton")) as APIButtonComponentWithSKUId;
}
