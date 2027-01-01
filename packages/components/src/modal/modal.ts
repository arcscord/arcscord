import type {
  APIActionRowComponent,
  APIComponentInLabel,
  APIComponentInModalActionRow,
  APILabelComponent,
  APIModalInteractionResponseCallbackComponent,
  APIModalInteractionResponseCallbackData,
} from "discord-api-types/v10";
import type { TextDisplayInput } from "../display/text";
import type { ComponentBuilderLike } from "../shared/component";
import type { ComponentInLabelData, LabelComponentData, ModalActionRowData } from "./modal-data";
import { ComponentType } from "discord-api-types/v10";
import { rootContext } from "../validation/context";
import { decodeLabel, decodeModal } from "../validation/modal";

/** Data, builder, or raw API data for the component of a label. */
export type LabelChildInput
  = | ComponentInLabelData
    | APIComponentInLabel
    | ComponentBuilderLike<APIComponentInLabel>;

/** Data, builder, or raw API data for one label. */
export type LabelInput
  = | (Omit<LabelComponentData, "component"> & { readonly component: LabelChildInput })
    | LabelComponentData
    | APILabelComponent
    | ComponentBuilderLike<APILabelComponent>;

/**
 * Any top-level component of a modal: a label, a text display, or a string.
 * Action rows with a text input still work, but Discord deprecated them.
 */
export type ModalComponentInput
  = | LabelInput
    | TextDisplayInput
    | ModalActionRowData
    | APIActionRowComponent<APIComponentInModalActionRow>
    | ComponentBuilderLike<APIModalInteractionResponseCallbackComponent>;

/** Options for {@link buildModal}. */
export type ModalOptions = {
  readonly title: string;
  readonly customId: string;
  readonly components: readonly ModalComponentInput[];
};

/** Options, a builder, or raw API data for a complete modal. */
export type ModalInput
  = | ModalOptions
    | APIModalInteractionResponseCallbackData
    | ComponentBuilderLike<APIModalInteractionResponseCallbackData>;

/** Options for {@link modalLabel}. */
export type ModalLabelOptions = {
  readonly id?: number;
  readonly label: string;
  readonly description?: string;
  readonly component: LabelChildInput;
};

/**
 * Creates a label around one modal component.
 * `createModalFields` creates it for you when a field is declared with a `modal…` helper.
 */
export function modalLabel(options: ModalLabelOptions): APILabelComponent {
  return decodeLabel({ ...options, type: ComponentType.Label }, rootContext("modalLabel"));
}

/**
 * Creates a modal from one to five labels and text displays.
 *
 * @example
 * ```ts
 * const fields = createModalFields({ reason: modalTextInput({ label: "Reason", style: "paragraph" }) });
 *
 * await interaction.showModal(buildModal({
 *   title: "Report",
 *   customId: "report",
 *   components: ["Tell us what happened.", fields.reason.label()],
 * }));
 * ```
 */
export function buildModal(modal: ModalInput): APIModalInteractionResponseCallbackData {
  return decodeModal(modal, rootContext("modal"));
}
