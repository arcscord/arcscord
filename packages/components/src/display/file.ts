import type {
  APIFileComponent,
} from "discord-api-types/v10";
import type { ComponentBuilderLike } from "../shared/component";
import type { FileComponentData } from "../shared/component-data";
import { ComponentType } from "discord-api-types/v10";
import { rootContext } from "../validation/context";
import { decodeFile } from "../validation/display";

/** Discord.js data, builder, or raw API file component accepted by layout helpers. */
export type FileComponentInput
  = | FileComponentData
    | APIFileComponent
    | ComponentBuilderLike<APIFileComponent>;

/** Options for {@link file}. */
export type FileOptions = Omit<FileComponentData, "type">;

/**
 * Creates a file display component.
 *
 * @param options - Required uploaded-file reference plus optional `spoiler` and `id`.
 * Files have no children.
 * @example
 * ```ts
 * file({ file: { url: "attachment://report.pdf" }, spoiler: true })
 * ```
 */
export function file(options: FileOptions): APIFileComponent {
  return decodeFile({ ...options, type: ComponentType.File }, rootContext("file"));
}
