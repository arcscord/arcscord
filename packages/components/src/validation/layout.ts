import type {
  CanonicalCollapsibleChild,
  CanonicalCollapsibleComponentData,
  CanonicalCollapsibleItemData,
  CollapsibleComponentInput,
} from "../collapsible";
import type {
  CanonicalContainerChild,
  CanonicalContainerComponentData,
  ContainerComponentInput,
} from "../container";
import type {
  CanonicalSectionAccessory,
  CanonicalSectionComponentData,
  SectionComponentInput,
} from "../section";
import type { ValidationContext } from "./context";
import { ComponentType } from "discord-api-types/v10";
import {
  collapsibleChildComponentTypes,
  containerChildComponentTypes,
  isCollapsibleChildType,
  rejectComponentPlacement,
  sectionAccessoryComponentTypes,
} from "./component-kinds";
import {
  childContext,
  rootContext,
  serializeInput,
} from "./context";
import {
  assertComponentType,
  decodeArray,
  decodeBoolean,
  decodeComponentId,
  decodeInteger,
  decodeString,
  optionalAliasedField,
  optionalField,
  requiredField,
} from "./decoders";
import {
  decodeFile,
  decodeMediaGallery,
  decodeSeparator,
  decodeTextDisplay,
  decodeThumbnail,
} from "./display";
import { decodeActionRow, decodeButton, decodeOverflowMenu } from "./interactive";

function assertNever(value: never): never {
  throw new TypeError(`Unhandled component type: ${String(value)}`);
}

export function decodeSectionAccessory(
  input: unknown,
  context: ValidationContext,
): CanonicalSectionAccessory {
  const record = serializeInput(input, context);
  if (record.type === ComponentType.Button || (record.type === undefined && record.style !== undefined)) {
    return decodeButton(record, context);
  }
  if (record.type === ComponentType.OverflowMenu) {
    return decodeOverflowMenu(record, context);
  }
  if (record.type === ComponentType.Thumbnail) {
    return decodeThumbnail(record, context);
  }
  rejectComponentPlacement(record, context, sectionAccessoryComponentTypes);
}

export function decodeSection(input: unknown, context: ValidationContext): CanonicalSectionComponentData {
  const record = serializeInput(input, context);
  assertComponentType(record, ComponentType.Section, context);
  const id = decodeComponentId(record, context);
  const components = decodeArray(record.components, childContext(context, "components"), 1, 3, "section-cardinality", ComponentType.Section, decodeTextDisplay);
  const accessory = decodeSectionAccessory(record.accessory, childContext(context, "accessory"));
  return {
    type: ComponentType.Section,
    components,
    accessory,
    ...(id === undefined ? {} : { id }),
  } satisfies CanonicalSectionComponentData;
}

function decodeCollapsibleChild(
  input: unknown,
  context: ValidationContext,
  allowedTypes: readonly number[] = collapsibleChildComponentTypes,
): CanonicalCollapsibleChild {
  if (typeof input === "string") {
    return decodeTextDisplay(input, context);
  }
  const record = serializeInput(input, context);
  const type = record.type;
  if (!isCollapsibleChildType(type)) {
    rejectComponentPlacement(record, context, allowedTypes);
  }
  switch (type) {
    case ComponentType.ActionRow:
      return decodeActionRow(record, context);
    case ComponentType.File:
      return decodeFile(record, context);
    case ComponentType.MediaGallery:
      return decodeMediaGallery(record, context);
    case ComponentType.Section:
      return decodeSection(record, context);
    case ComponentType.Separator:
      return decodeSeparator(record, context);
    case ComponentType.TextDisplay:
      return decodeTextDisplay(record, context);
    default:
      return assertNever(type);
  }
}

function decodeCollapsibleItem(input: unknown, context: ValidationContext): CanonicalCollapsibleItemData {
  const record = serializeInput(input, context);
  const label = requiredField(record, "label", context, (value, fieldContext) => decodeString(value, fieldContext, 1, 100, ComponentType.Collapsible));
  const description = optionalField(record, "description", context, (value, fieldContext) => decodeString(value, fieldContext, 1, 100, ComponentType.Collapsible));
  const expanded = optionalField(record, "expanded", context, (value, fieldContext) => decodeBoolean(value, fieldContext, ComponentType.Collapsible));
  const components = decodeArray(record.components, childContext(context, "components"), 1, 40, "collapsible-item-cardinality", ComponentType.Collapsible, (value, childComponentContext) => decodeCollapsibleChild(value, childComponentContext));
  return {
    label,
    components,
    ...(description === undefined ? {} : { description }),
    ...(expanded === undefined ? {} : { expanded }),
  } satisfies CanonicalCollapsibleItemData;
}

export function decodeCollapsible(input: unknown, context: ValidationContext): CanonicalCollapsibleComponentData {
  const record = serializeInput(input, context);
  assertComponentType(record, ComponentType.Collapsible, context);
  const id = decodeComponentId(record, context);
  const items = decodeArray(record.items, childContext(context, "items"), 1, 10, "collapsible-cardinality", ComponentType.Collapsible, decodeCollapsibleItem);
  return {
    type: ComponentType.Collapsible,
    items,
    ...(id === undefined ? {} : { id }),
  } satisfies CanonicalCollapsibleComponentData;
}

export function decodeContainerChild(input: unknown, context: ValidationContext): CanonicalContainerChild {
  if (typeof input !== "string") {
    const record = serializeInput(input, context);
    if (record.type === ComponentType.Collapsible) {
      return decodeCollapsible(record, context);
    }
  }
  return decodeCollapsibleChild(input, context, containerChildComponentTypes);
}

export function decodeContainer(input: unknown, context: ValidationContext): CanonicalContainerComponentData {
  const record = serializeInput(input, context);
  assertComponentType(record, ComponentType.Container, context);
  const id = decodeComponentId(record, context);
  const accentColor = optionalAliasedField(record, "accentColor", "accent_color", context, (value, fieldContext) => {
    if (value === null) {
      return null;
    }
    return decodeInteger(value, fieldContext, 0, 0xFF_FF_FF, ComponentType.Container);
  });
  const spoiler = optionalField(record, "spoiler", context, (value, fieldContext) => decodeBoolean(value, fieldContext, ComponentType.Container));
  const components = decodeArray(record.components, childContext(context, "components"), 1, 40, "container-cardinality", ComponentType.Container, decodeContainerChild);
  return {
    type: ComponentType.Container,
    components,
    ...(id === undefined ? {} : { id }),
    ...(accentColor === undefined || accentColor === null ? {} : { accentColor }),
    ...(spoiler === undefined ? {} : { spoiler }),
  } satisfies CanonicalContainerComponentData;
}

/** Validates and normalizes a section recursively. */
export function validateSection(input: SectionComponentInput): CanonicalSectionComponentData {
  return decodeSection(input, rootContext("section"));
}

/** Validates and normalizes a collapsible recursively. */
export function validateCollapsible(input: CollapsibleComponentInput): CanonicalCollapsibleComponentData {
  return decodeCollapsible(input, rootContext("collapsible"));
}

/** Validates and normalizes a container recursively. */
export function validateContainer(input: ContainerComponentInput): CanonicalContainerComponentData {
  return decodeContainer(input, rootContext("container"));
}
