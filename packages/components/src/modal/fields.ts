import type {
  APILabelComponent,
  ChannelType,
  FileUploadType,
  TextInputStyle,
} from "discord-api-types/v10";
import type { SelectMenuOptionInput } from "../interactive/select-menu";
import type {
  ChannelSelectMenuComponentData,
  MentionableSelectMenuComponentData,
  RoleSelectMenuComponentData,
  SelectMenuComponentOptionData,
  UserSelectMenuComponentData,
} from "../shared/component-data";
import type { StringChannelType } from "../validation/component-kinds";
import type { GroupOptionData } from "./modal-data";
import { ComponentType } from "discord-api-types/v10";
import { rootContext } from "../validation/context";
import { decodeLabel } from "../validation/modal";

/** String aliases for Discord's text input styles. */
export type StringTextInputStyle = "paragraph" | "short";

type FieldText = {
  readonly label: string;
  readonly description?: string;
};

/** Fields are required unless `required` is `false`. */
type FieldOptions = FieldText & {
  readonly required?: boolean;
};

type FieldSelectOptions = FieldOptions & {
  readonly minValues?: number;
  readonly maxValues?: number;
  readonly placeholder?: string;
};

/** Text written by the user. */
export type ModalTextField = FieldOptions & {
  readonly type: "text";
  readonly style?: StringTextInputStyle | TextInputStyle;
  readonly minLength?: number;
  readonly maxLength?: number;
  readonly placeholder?: string;
  readonly value?: string;
};

/** Options chosen in a menu. */
export type ModalStringField = FieldSelectOptions & {
  readonly type: "string";
  readonly options: readonly (Readonly<SelectMenuComponentOptionData> | string)[];
};

/** Users chosen in a menu. */
export type ModalUserField = FieldSelectOptions & Pick<UserSelectMenuComponentData, "defaultValues"> & {
  readonly type: "user";
};

/** Roles chosen in a menu. */
export type ModalRoleField = FieldSelectOptions & Pick<RoleSelectMenuComponentData, "defaultValues"> & {
  readonly type: "role";
};

/** Users and roles chosen in a menu. */
export type ModalMentionableField = FieldSelectOptions & Pick<MentionableSelectMenuComponentData, "defaultValues"> & {
  readonly type: "mentionable";
};

/** Channels chosen in a menu. */
export type ModalChannelField = FieldSelectOptions & Pick<ChannelSelectMenuComponentData, "defaultValues"> & {
  readonly type: "channel";
  readonly channelTypes?: readonly (ChannelType | StringChannelType)[];
};

/** Uploaded files. */
export type ModalFileField = FieldOptions & {
  readonly type: "file";
  readonly fileTypes?: readonly FileUploadType[];
  readonly minValues?: number;
  readonly maxValues?: number;
};

/** One option chosen in a visible list. */
export type ModalRadioField = FieldOptions & {
  readonly type: "radio";
  readonly options: readonly (Readonly<GroupOptionData> | string)[];
};

/** Any number of options chosen in a visible list. */
export type ModalCheckboxGroupField = FieldOptions & {
  readonly type: "checkboxGroup";
  readonly options: readonly (Readonly<GroupOptionData> | string)[];
  readonly minValues?: number;
  readonly maxValues?: number;
};

/** A yes or no answer, which Discord does not allow to be required. */
export type ModalCheckboxField = FieldText & {
  readonly type: "checkbox";
  readonly default?: boolean;
};

/** A color, as an RGB integer. */
export type ModalColorField = FieldOptions & {
  readonly type: "color";
  /** Color selected when the modal opens, from `0x000000` to `0xFFFFFF`. */
  readonly default?: number;
};

/**
 * Description of one modal field: its type, its options, and its text.
 * It holds no logic, so the value type of a field can be inferred from it.
 */
export type ModalFieldDefinition
  = | ModalChannelField
    | ModalCheckboxField
    | ModalCheckboxGroupField
    | ModalColorField
    | ModalFileField
    | ModalMentionableField
    | ModalRadioField
    | ModalRoleField
    | ModalStringField
    | ModalTextField
    | ModalUserField;

/** Modal fields by name. The name of a field is its `custom_id`. */
export type ModalFieldDefinitions = {
  readonly [Name in string]: ModalFieldDefinition;
};

type FieldHelperOptions<Field extends ModalFieldDefinition> = Omit<Field, "type">;

/** Refuses the keys that `Allowed` does not have, which generic options would otherwise accept. */
type KnownKeys<Options, Allowed> = Options & {
  readonly [Key in Exclude<keyof Options, keyof Allowed>]: never;
};

/** Creates a text field. It has one line unless `style` is `"paragraph"`. */
export function modalTextInput<const Options extends FieldHelperOptions<ModalTextField>>(
  options: KnownKeys<Options, ModalTextField>,
): Options & { readonly type: "text" } {
  return { ...options, type: "text" };
}

/** Creates a menu of fixed options. A string is both the label and the value of an option. */
export function modalStringSelect<const Options extends FieldHelperOptions<ModalStringField>>(
  options: KnownKeys<Options, ModalStringField>,
): Options & { readonly type: "string" } {
  return { ...options, type: "string" };
}

/** Creates a menu of users. */
export function modalUserSelect<const Options extends FieldHelperOptions<ModalUserField>>(
  options: KnownKeys<Options, ModalUserField>,
): Options & { readonly type: "user" } {
  return { ...options, type: "user" };
}

/** Creates a menu of roles. */
export function modalRoleSelect<const Options extends FieldHelperOptions<ModalRoleField>>(
  options: KnownKeys<Options, ModalRoleField>,
): Options & { readonly type: "role" } {
  return { ...options, type: "role" };
}

/** Creates a menu of users and roles. */
export function modalMentionableSelect<const Options extends FieldHelperOptions<ModalMentionableField>>(
  options: KnownKeys<Options, ModalMentionableField>,
): Options & { readonly type: "mentionable" } {
  return { ...options, type: "mentionable" };
}

/** Creates a menu of channels. */
export function modalChannelSelect<const Options extends FieldHelperOptions<ModalChannelField>>(
  options: KnownKeys<Options, ModalChannelField>,
): Options & { readonly type: "channel" } {
  return { ...options, type: "channel" };
}

/** Creates a file upload. */
export function modalFileUpload<const Options extends FieldHelperOptions<ModalFileField>>(
  options: KnownKeys<Options, ModalFileField>,
): Options & { readonly type: "file" } {
  return { ...options, type: "file" };
}

/** Creates a list of two to ten options where the user chooses one. */
export function modalRadioGroup<const Options extends FieldHelperOptions<ModalRadioField>>(
  options: KnownKeys<Options, ModalRadioField>,
): Options & { readonly type: "radio" } {
  return { ...options, type: "radio" };
}

/** Creates a list of one to ten options where the user can choose several. */
export function modalCheckboxGroup<const Options extends FieldHelperOptions<ModalCheckboxGroupField>>(
  options: KnownKeys<Options, ModalCheckboxGroupField>,
): Options & { readonly type: "checkboxGroup" } {
  return { ...options, type: "checkboxGroup" };
}

/** Creates a single checkbox. */
export function modalCheckbox<const Options extends FieldHelperOptions<ModalCheckboxField>>(
  options: KnownKeys<Options, ModalCheckboxField>,
): Options & { readonly type: "checkbox" } {
  return { ...options, type: "checkbox" };
}

/** Creates a color picker. */
export function modalColorPicker<const Options extends FieldHelperOptions<ModalColorField>>(
  options: KnownKeys<Options, ModalColorField>,
): Options & { readonly type: "color" } {
  return { ...options, type: "color" };
}

/** Texts of one option that can change each time the modal is shown. */
export type ModalOptionOverride = {
  readonly label?: string;
  readonly description?: string;
};

type OptionValue<Option> = Option extends { readonly value: infer Value extends string } ? Value : Extract<Option, string>;

/** Texts of a field that can change each time the modal is shown, for example to translate them. */
export type ModalFieldOverrides<Field extends ModalFieldDefinition>
  = ModalOptionOverride
    & (Field extends { readonly type: "text" } ? { readonly value?: string } : unknown)
    & (Field extends { readonly type: "channel" | "mentionable" | "role" | "string" | "text" | "user" } ? { readonly placeholder?: string } : unknown)
    & (Field extends { readonly options: readonly (infer Option)[] }
      ? { readonly options?: { readonly [Value in OptionValue<Option>]?: ModalOptionOverride } }
      : unknown);

/** A named field, ready to be placed in a modal. */
export type ModalField<Name extends string = string, Field extends ModalFieldDefinition = ModalFieldDefinition> = {
  readonly customId: Name;
  readonly definition: Field;
  /** Creates the label and component of this field, with other texts if needed. */
  readonly label: (overrides?: ModalFieldOverrides<Field>) => APILabelComponent;
};

/** Result of {@link createModalFields}. */
export type ModalFields<Fields extends ModalFieldDefinitions> = {
  readonly [Name in Extract<keyof Fields, string>]: ModalField<Name, Fields[Name]>;
};

const fieldComponentTypes = {
  channel: ComponentType.ChannelSelect,
  checkbox: ComponentType.Checkbox,
  checkboxGroup: ComponentType.CheckboxGroup,
  color: ComponentType.ColorPicker,
  file: ComponentType.FileUpload,
  mentionable: ComponentType.MentionableSelect,
  radio: ComponentType.RadioGroup,
  role: ComponentType.RoleSelect,
  string: ComponentType.StringSelect,
  text: ComponentType.TextInput,
  user: ComponentType.UserSelect,
} as const satisfies Record<ModalFieldDefinition["type"], ComponentType>;

type AnyFieldOverrides = ModalOptionOverride & {
  readonly options?: { readonly [value: string]: ModalOptionOverride | undefined };
  readonly placeholder?: string;
  readonly value?: string;
};

/** Keeps the texts that are set, so that `undefined` never replaces a default text. */
function definedTexts<Texts extends object>(texts: Texts): Partial<Texts> {
  return Object.fromEntries(Object.entries(texts).filter(([, text]) => text !== undefined)) as Partial<Texts>;
}

function overrideOption(
  option: Exclude<SelectMenuOptionInput, { toJSON: unknown }>,
  overrides: NonNullable<AnyFieldOverrides["options"]>,
): object {
  const data = typeof option === "string" ? { label: option, value: option } : option;
  const override = Object.hasOwn(overrides, data.value) ? overrides[data.value] : undefined;
  return override === undefined ? data : { ...data, ...definedTexts(override) };
}

function fieldLabel(name: string, field: ModalFieldDefinition, overrides: AnyFieldOverrides = {}): APILabelComponent {
  const { label, description, type, ...options } = field;
  const { label: newLabel, description: newDescription, options: newOptions, ...newTexts } = overrides;
  return decodeLabel({
    type: ComponentType.Label,
    label: newLabel ?? label,
    description: newDescription ?? description,
    component: {
      ...(type === "text" ? { style: "short" } : {}),
      ...options,
      ...definedTexts(newTexts),
      ...("options" in field && newOptions !== undefined
        ? { options: field.options.map(option => overrideOption(option, newOptions)) }
        : {}),
      type: fieldComponentTypes[type],
      customId: name,
    },
  }, rootContext(`fields.${name}`));
}

/**
 * Names the fields of a modal and checks their options.
 *
 * @example
 * ```ts
 * const fields = createModalFields({
 *   reason: modalTextInput({ label: "Reason", style: "paragraph" }),
 *   member: modalUserSelect({ label: "Member", required: false }),
 * });
 *
 * fields.reason.label({ label: "Raison" });
 * ```
 */
export function createModalFields<const Fields extends ModalFieldDefinitions>(fields: Fields): ModalFields<Fields> {
  return Object.fromEntries(Object.entries(fields).map(([name, definition]) => {
    const field: ModalField = {
      customId: name,
      definition,
      label: overrides => fieldLabel(name, definition, overrides),
    };
    field.label();
    return [name, field];
  })) as ModalFields<Fields>;
}
