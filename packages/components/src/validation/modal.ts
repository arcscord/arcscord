import type {
  APIActionRowComponent,
  APICheckboxComponent,
  APICheckboxGroupComponent,
  APICheckboxGroupOption,
  APIColorPickerComponent,
  APIComponentInLabel,
  APIComponentInModalActionRow,
  APIFileUploadComponent,
  APILabelComponent,
  APIModalInteractionResponseCallbackComponent,
  APIModalInteractionResponseCallbackData,
  APIRadioGroupComponent,
  APITextInputComponent,
  FileUploadType,
} from "discord-api-types/v10";
import type { LabelInput, ModalInput } from "../modal/modal";
import type { UnknownRecord, ValidationContext } from "./context";
import { ComponentType, TextInputStyle } from "discord-api-types/v10";
import {
  isSelectMenuType,
  labelComponentTypes,
  modalComponentTypes,
  rejectComponentPlacement,
} from "./component-kinds";
import { childContext, rootContext, serializeInput, validationFailure } from "./context";
import {
  assertComponentType,
  assertRequiredMinimum,
  assertUniqueValues,
  decodeArray,
  decodeBoolean,
  decodeComponentId,
  decodeInteger,
  decodeString,
  optionalAliasedField,
  optionalField,
  requiredAliasedField,
  requiredField,
} from "./decoders";
import { decodeTextDisplay } from "./display";
import { createUsedIdentifiers, registerIdentifiers } from "./identifiers";
import { decodeModalSelectMenu } from "./interactive";

function decodeCustomId(record: UnknownRecord, context: ValidationContext, type?: number): string {
  return requiredAliasedField(record, "customId", "custom_id", context, (value, fieldContext) => decodeString(value, fieldContext, 1, 100, type));
}

function decodeRequired(record: UnknownRecord, context: ValidationContext, type: number): boolean | undefined {
  return optionalField(record, "required", context, (value, fieldContext) => decodeBoolean(value, fieldContext, type));
}

function decodeTextInputStyle(value: unknown, context: ValidationContext): TextInputStyle {
  if (value === "short" || value === TextInputStyle.Short) {
    return TextInputStyle.Short;
  }
  if (value === "paragraph" || value === TextInputStyle.Paragraph) {
    return TextInputStyle.Paragraph;
  }
  validationFailure(context, "text-input-style", `${context.path} must be short or paragraph`, ComponentType.TextInput, { actual: value });
}

function decodeTextInput(record: UnknownRecord, context: ValidationContext, parent: "action-row" | "label"): APITextInputComponent {
  const type = ComponentType.TextInput;
  assertComponentType(record, type, context);
  const id = decodeComponentId(record, context);
  const customId = decodeCustomId(record, context, type);
  const style = requiredField(record, "style", context, decodeTextInputStyle);
  const required = decodeRequired(record, context, type);
  const placeholder = optionalField(record, "placeholder", context, (value, fieldContext) => decodeString(value, fieldContext, 0, 100, type));
  const value = optionalField(record, "value", context, (field, fieldContext) => decodeString(field, fieldContext, 0, 4000, type));
  const minLength = optionalAliasedField(record, "minLength", "min_length", context, (field, fieldContext) => decodeInteger(field, fieldContext, 0, 4000, type));
  const maxLength = optionalAliasedField(record, "maxLength", "max_length", context, (field, fieldContext) => decodeInteger(field, fieldContext, 1, 4000, type));
  if (minLength !== undefined && maxLength !== undefined && minLength > maxLength) {
    validationFailure(context, "text-input-bounds", `${context.path}.minLength cannot exceed maxLength`, type, { minLength, maxLength });
  }
  if (parent === "label" && record.label !== undefined && record.label !== "") {
    validationFailure(childContext(context, "label"), "text-input-label", `${context.path}.label is not allowed inside a label, which already has one`, type);
  }
  return {
    type,
    custom_id: customId,
    style,
    ...(id === undefined ? {} : { id }),
    ...(parent === "label" ? {} : { label: requiredField(record, "label", context, (field, fieldContext) => decodeString(field, fieldContext, 1, 45, type)) }),
    ...(required === undefined ? {} : { required }),
    ...(placeholder === undefined ? {} : { placeholder }),
    ...(value === undefined ? {} : { value }),
    ...(minLength === undefined ? {} : { min_length: minLength }),
    ...(maxLength === undefined ? {} : { max_length: maxLength }),
  };
}

function decodeFileType(value: unknown, context: ValidationContext): FileUploadType {
  if (typeof value !== "string" || !/^(?:image|video|audio|\.[^\s.].*)$/.test(value)) {
    validationFailure(context, "file-type", `${context.path} must be image, video, audio, or an extension such as .pdf`, ComponentType.FileUpload, { actual: value });
  }
  return value as FileUploadType;
}

function assertBounds(minimum: number, maximum: number, context: ValidationContext, type: number): void {
  if (minimum > maximum) {
    validationFailure(context, "modal-field-bounds", `${context.path}.minValues cannot exceed maxValues`, type, { minValues: minimum, maxValues: maximum });
  }
}

function decodeFileUpload(record: UnknownRecord, context: ValidationContext): APIFileUploadComponent {
  const type = ComponentType.FileUpload;
  const id = decodeComponentId(record, context);
  const customId = decodeCustomId(record, context, type);
  const required = decodeRequired(record, context, type);
  const minValues = optionalAliasedField(record, "minValues", "min_values", context, (value, fieldContext) => decodeInteger(value, fieldContext, 0, 10, type));
  const maxValues = optionalAliasedField(record, "maxValues", "max_values", context, (value, fieldContext) => decodeInteger(value, fieldContext, 1, 10, type));
  const fileTypes = optionalAliasedField(record, "fileTypes", "file_types", context, (value, fieldContext) => decodeArray(value, fieldContext, 0, 10, "file-types", type, decodeFileType));
  assertBounds(minValues ?? 1, maxValues ?? 1, context, type);
  assertRequiredMinimum(minValues, required, context, type);
  return {
    type,
    custom_id: customId,
    ...(id === undefined ? {} : { id }),
    ...(required === undefined ? {} : { required }),
    ...(minValues === undefined ? {} : { min_values: minValues }),
    ...(maxValues === undefined ? {} : { max_values: maxValues }),
    ...(fileTypes === undefined ? {} : { file_types: fileTypes }),
  };
}

function decodeGroupOptions(record: UnknownRecord, context: ValidationContext, type: number, minimum: number, maximumDefaults: number | undefined): APICheckboxGroupOption[] {
  const optionsContext = childContext(context, "options");
  const options = decodeArray(record.options, optionsContext, minimum, 10, "modal-group-options", type, (value, optionContext) => {
    const option = typeof value === "string" ? { label: value, value } : serializeInput(value, optionContext);
    const label = requiredField(option, "label", optionContext, (field, fieldContext) => decodeString(field, fieldContext, 1, 100, type));
    const optionValue = requiredField(option, "value", optionContext, (field, fieldContext) => decodeString(field, fieldContext, 1, 100, type));
    const description = optionalField(option, "description", optionContext, (field, fieldContext) => decodeString(field, fieldContext, 0, 100, type));
    const isDefault = optionalField(option, "default", optionContext, (field, fieldContext) => decodeBoolean(field, fieldContext, type));
    return {
      label,
      value: optionValue,
      ...(description === undefined ? {} : { description }),
      ...(isDefault === undefined ? {} : { default: isDefault }),
    };
  });
  assertUniqueValues(options, optionsContext, type, option => option.value, "modal-group-option-value");
  const defaults = options.filter(option => option.default === true).length;
  const maximum = maximumDefaults ?? options.length;
  if (defaults > maximum) {
    validationFailure(optionsContext, "modal-group-defaults", `${context.path} cannot select more than ${maximum} options by default`, type, { maximum, actual: defaults });
  }
  return options;
}

function decodeRadioGroup(record: UnknownRecord, context: ValidationContext): APIRadioGroupComponent {
  const type = ComponentType.RadioGroup;
  const id = decodeComponentId(record, context);
  const customId = decodeCustomId(record, context, type);
  const required = decodeRequired(record, context, type);
  return {
    type,
    custom_id: customId,
    options: decodeGroupOptions(record, context, type, 2, 1),
    ...(id === undefined ? {} : { id }),
    ...(required === undefined ? {} : { required }),
  };
}

function decodeCheckboxGroup(record: UnknownRecord, context: ValidationContext): APICheckboxGroupComponent {
  const type = ComponentType.CheckboxGroup;
  const id = decodeComponentId(record, context);
  const customId = decodeCustomId(record, context, type);
  const required = decodeRequired(record, context, type);
  const minValues = optionalAliasedField(record, "minValues", "min_values", context, (value, fieldContext) => decodeInteger(value, fieldContext, 0, 10, type));
  const maxValues = optionalAliasedField(record, "maxValues", "max_values", context, (value, fieldContext) => decodeInteger(value, fieldContext, 1, 10, type));
  const options = decodeGroupOptions(record, context, type, 1, maxValues);
  assertBounds(minValues ?? 1, Math.min(maxValues ?? options.length, options.length), context, type);
  assertRequiredMinimum(minValues, required, context, type);
  return {
    type,
    custom_id: customId,
    options,
    ...(id === undefined ? {} : { id }),
    ...(required === undefined ? {} : { required }),
    ...(minValues === undefined ? {} : { min_values: minValues }),
    ...(maxValues === undefined ? {} : { max_values: maxValues }),
  };
}

function decodeCheckbox(record: UnknownRecord, context: ValidationContext): APICheckboxComponent {
  const type = ComponentType.Checkbox;
  const id = decodeComponentId(record, context);
  const customId = decodeCustomId(record, context, type);
  const isDefault = optionalField(record, "default", context, (value, fieldContext) => decodeBoolean(value, fieldContext, type));
  return {
    type,
    custom_id: customId,
    ...(id === undefined ? {} : { id }),
    ...(isDefault === undefined ? {} : { default: isDefault }),
  };
}

function decodeColorPicker(record: UnknownRecord, context: ValidationContext): APIColorPickerComponent {
  const type = ComponentType.ColorPicker;
  const id = decodeComponentId(record, context);
  const customId = decodeCustomId(record, context, type);
  const required = decodeRequired(record, context, type);
  const color = optionalField(record, "default", context, (value, fieldContext) => decodeInteger(value, fieldContext, 0, 0xFF_FF_FF, type));
  return {
    type,
    custom_id: customId,
    ...(id === undefined ? {} : { id }),
    ...(required === undefined ? {} : { required }),
    ...(color === undefined ? {} : { default: color }),
  };
}

function decodeLabelChild(input: unknown, context: ValidationContext): APIComponentInLabel {
  const record = serializeInput(input, context);
  if (isSelectMenuType(record.type)) {
    return decodeModalSelectMenu(record, context);
  }
  switch (record.type) {
    case ComponentType.TextInput:
      return decodeTextInput(record, context, "label");
    case ComponentType.FileUpload:
      return decodeFileUpload(record, context);
    case ComponentType.RadioGroup:
      return decodeRadioGroup(record, context);
    case ComponentType.CheckboxGroup:
      return decodeCheckboxGroup(record, context);
    case ComponentType.Checkbox:
      return decodeCheckbox(record, context);
    case ComponentType.ColorPicker:
      return decodeColorPicker(record, context);
    default:
      return rejectComponentPlacement(record, context, labelComponentTypes);
  }
}

export function decodeLabel(input: unknown, context: ValidationContext): APILabelComponent {
  const record = serializeInput(input, context);
  const type = ComponentType.Label;
  assertComponentType(record, type, context);
  const id = decodeComponentId(record, context);
  const label = requiredField(record, "label", context, (value, fieldContext) => decodeString(value, fieldContext, 1, 45, type));
  const description = optionalField(record, "description", context, (value, fieldContext) => decodeString(value, fieldContext, 0, 100, type));
  const component = decodeLabelChild(record.component, childContext(context, "component"));
  return {
    type,
    label,
    component,
    ...(id === undefined ? {} : { id }),
    ...(description === undefined ? {} : { description }),
  };
}

function decodeModalActionRow(record: UnknownRecord, context: ValidationContext): APIActionRowComponent<APIComponentInModalActionRow> {
  const id = decodeComponentId(record, context);
  const components = decodeArray(record.components, childContext(context, "components"), 1, 1, "action-row-cardinality", ComponentType.ActionRow, (value, childComponentContext) => {
    return decodeTextInput(serializeInput(value, childComponentContext), childComponentContext, "action-row");
  });
  return { type: ComponentType.ActionRow, components, ...(id === undefined ? {} : { id }) };
}

function decodeModalComponent(input: unknown, context: ValidationContext): APIModalInteractionResponseCallbackComponent {
  if (typeof input === "string") {
    return decodeTextDisplay(input, context);
  }
  const record = serializeInput(input, context);
  switch (record.type) {
    case ComponentType.Label:
      return decodeLabel(record, context);
    case ComponentType.TextDisplay:
      return decodeTextDisplay(record, context);
    case ComponentType.ActionRow:
      return decodeModalActionRow(record, context);
    default:
      return rejectComponentPlacement(record, context, modalComponentTypes);
  }
}

export function decodeModal(input: unknown, context: ValidationContext): APIModalInteractionResponseCallbackData {
  const record = serializeInput(input, context);
  const title = requiredField(record, "title", context, (value, fieldContext) => decodeString(value, fieldContext, 1, 45));
  const customId = decodeCustomId(record, context);
  const componentsContext = childContext(context, "components");
  const components = decodeArray(record.components, componentsContext, 1, 5, "modal-components", undefined, decodeModalComponent);

  const used = createUsedIdentifiers();
  components.forEach((component, index) => {
    const path = `${componentsContext.path}[${index}]`;
    registerIdentifiers(component, path, used);
    if (component.type === ComponentType.Label) {
      registerIdentifiers(component.component, `${path}.component`, used);
    }
    if (component.type === ComponentType.ActionRow) {
      component.components.forEach((child, childIndex) => registerIdentifiers(child, `${path}.components[${childIndex}]`, used));
    }
  });
  return { title, custom_id: customId, components };
}

/** Validates and normalizes a modal label and its component. */
export function validateLabel(input: LabelInput): APILabelComponent {
  return decodeLabel(input, rootContext("label"));
}

/** Validates and normalizes a complete modal. */
export function validateModal(input: ModalInput): APIModalInteractionResponseCallbackData {
  return decodeModal(input, rootContext("modal"));
}
