import type { APIThumbnailComponent, ThumbnailSize } from "discord-api-types/v10";
import type { ThumbnailComponentData } from "discord.js";
import type { CanonicalComponentData, ComponentBuilderLike } from "./component";
import { ComponentType } from "discord-api-types/v10";
import { rootContext } from "./validation/context";
import { decodeThumbnail } from "./validation/display";

/** Human-readable aliases for Discord's thumbnail size enum. */
export type StringThumbnailSize = "largeResponsive" | "large" | "mediumResponsive" | "medium" | "small";

/** Discord.js data/builder or raw API thumbnail accepted by {@link accessory}. */
export type ThumbnailInput
  = | (Omit<ThumbnailComponentData, "size"> & { readonly size?: ThumbnailSize | StringThumbnailSize })
    | APIThumbnailComponent
    | ComponentBuilderLike<APIThumbnailComponent>;

/** Options for {@link thumbnail}, with string aliases for `size`. */
export type ThumbnailOptions = Omit<ThumbnailComponentData, "type" | "size"> & {
  readonly size?: ThumbnailSize | StringThumbnailSize;
};

/**
 * Creates a thumbnail for a section accessory.
 *
 * @param options - Required `media` plus optional `description`, `spoiler`, `size`, and `id`.
 * @example
 * ```ts
 * thumbnail({ media: { url: "https://example.com/icon.png" }, description: "Status icon" })
 * ```
 */
export function thumbnail(options: ThumbnailOptions): CanonicalComponentData<ThumbnailComponentData, ComponentType.Thumbnail> {
  return decodeThumbnail({ ...options, type: ComponentType.Thumbnail }, rootContext("thumbnail"));
}
