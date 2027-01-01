import type { APITextInputComponent, ComponentType, FileUploadType } from "discord-api-types/v10";
import type { BaseComponentData, ComponentBuilderLike } from "../shared/component";
import type {
  ActionRowData,
  ChannelSelectMenuComponentData,
  MentionableSelectMenuComponentData,
  RoleSelectMenuComponentData,
  StringSelectMenuComponentData,
  TextInputComponentData,
  UserSelectMenuComponentData,
} from "../shared/component-data";

/** Data of a file upload. */
export type FileUploadComponentData = BaseComponentData & {
  type: ComponentType.FileUpload;
  customId: string;
  fileTypes?: readonly FileUploadType[];
  minValues?: number;
  maxValues?: number;
  required?: boolean;
};

/** Data of one option of a radio group or checkbox group. */
export type GroupOptionData = {
  label: string;
  value: string;
  description?: string;
  default?: boolean;
};

/** Data of a radio group. */
export type RadioGroupComponentData = BaseComponentData & {
  type: ComponentType.RadioGroup;
  customId: string;
  options: readonly GroupOptionData[];
  required?: boolean;
};

/** Data of a checkbox group. */
export type CheckboxGroupComponentData = BaseComponentData & {
  type: ComponentType.CheckboxGroup;
  customId: string;
  options: readonly GroupOptionData[];
  minValues?: number;
  maxValues?: number;
  required?: boolean;
};

/** Data of a checkbox. */
export type CheckboxComponentData = BaseComponentData & {
  type: ComponentType.Checkbox;
  customId: string;
  default?: boolean;
};

/** Data of a color picker, which Discord has in preview. */
export type ColorPickerComponentData = BaseComponentData & {
  type: ComponentType.ColorPicker;
  customId: string;
  default?: number;
  required?: boolean;
};

/** Data of any component allowed in a label. */
export type ComponentInLabelData
  = | ChannelSelectMenuComponentData
    | CheckboxComponentData
    | CheckboxGroupComponentData
    | ColorPickerComponentData
    | FileUploadComponentData
    | MentionableSelectMenuComponentData
    | RadioGroupComponentData
    | RoleSelectMenuComponentData
    | StringSelectMenuComponentData
    | TextInputComponentData
    | UserSelectMenuComponentData;

/** Data of a label. */
export type LabelComponentData = BaseComponentData & {
  type: ComponentType.Label;
  label: string;
  description?: string;
  component: ComponentInLabelData;
};

/** Data of an action row holding one text input, as data or a builder. Discord recommends labels instead. */
export type ModalActionRowData = ActionRowData<ComponentBuilderLike<APITextInputComponent> | TextInputComponentData>;
