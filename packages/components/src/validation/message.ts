import type {
  APIMessageComponent,
  APIMessageTopLevelComponent,
} from "discord-api-types/v10";
import type { MessageV2Payload } from "../message/message";
import type { ValidationContext } from "./context";
import type { MessageComponentInput, MessageV2ValidationInput } from "./types";
import { ComponentType, MessageFlags } from "discord-api-types/v10";
import {
  isSelectMenuType,
  isTopLevelComponentType,
  messageComponentTypes,
  rejectComponentPlacement,
  topLevelComponentTypes,
} from "./component-kinds";
import {
  childContext,
  isUnknownRecord,
  rootContext,
  serializeInput,
  validationFailure,
} from "./context";
import {
  decodeFile,
  decodeMediaGallery,
  decodeSeparator,
  decodeTextDisplay,
  decodeThumbnail,
} from "./display";
import {
  decodeActionRow,
  decodeButton,
  decodeMenuActionItem,
  decodeOverflowMenu,
  decodeSelectMenu,
} from "./interactive";
import { decodeCollapsible, decodeContainer, decodeContainerChild, decodeSection } from "./layout";

type MessageTraversalState = {
  count: number;
  displayableTextLength: number;
  readonly ids: Map<number, string>;
  readonly customIds: Map<string, string>;
};

const allowedV2MessageFlags = MessageFlags.SuppressEmbeds
  | MessageFlags.Ephemeral
  | MessageFlags.SuppressNotifications
  | MessageFlags.IsComponentsV2;

/** Resolves numbers, flag names, arrays, and bit fields such as `MessageFlagsBitField`. */
function resolveMessageFlags(value: unknown): number | undefined {
  if (typeof value === "number") {
    return Number.isInteger(value) && value >= 0 ? value : undefined;
  }
  if (typeof value === "string") {
    if (/^\d+$/.test(value)) {
      return Number(value);
    }
    return Object.hasOwn(MessageFlags, value) ? MessageFlags[value as keyof typeof MessageFlags] : undefined;
  }
  if (Array.isArray(value)) {
    let flags = 0;
    for (const item of value) {
      const resolved = resolveMessageFlags(item);
      if (resolved === undefined) {
        return undefined;
      }
      flags |= resolved;
    }
    return flags;
  }
  return isUnknownRecord(value) && typeof value.bitfield === "number" ? value.bitfield : undefined;
}

export function decodeMessageFlags(value: unknown, context: ValidationContext): number {
  if (value === undefined) {
    return 0;
  }
  const flags = resolveMessageFlags(value);
  if (flags === undefined) {
    validationFailure(context, "message-flags", `${context.path} cannot be resolved`);
  }
  const unsupported = flags & ~allowedV2MessageFlags;
  if (unsupported !== 0) {
    validationFailure(context, "message-flags", `${context.path} contains flags that cannot be set on a Components V2 payload`, undefined, {
      allowed: allowedV2MessageFlags,
      unsupported,
    });
  }
  return flags;
}

function decodeMessageComponent(input: unknown, context: ValidationContext): APIMessageComponent {
  if (typeof input === "string") {
    return decodeTextDisplay(input, context);
  }
  const record = serializeInput(input, context);
  const type = record.type;
  if (type === ComponentType.Button || (type === undefined && record.style !== undefined)) {
    return decodeButton(record, context);
  }
  if (isSelectMenuType(type)) {
    return decodeSelectMenu(record, context);
  }
  switch (type) {
    case ComponentType.ActionRow:
      return decodeActionRow(record, context);
    case ComponentType.Section:
      return decodeSection(record, context);
    case ComponentType.TextDisplay:
      return decodeTextDisplay(record, context);
    case ComponentType.Thumbnail:
      return decodeThumbnail(record, context);
    case ComponentType.MediaGallery:
      return decodeMediaGallery(record, context);
    case ComponentType.File:
      return decodeFile(record, context);
    case ComponentType.Separator:
      return decodeSeparator(record, context);
    case ComponentType.OverflowMenu:
      return decodeOverflowMenu(record, context);
    case ComponentType.MenuActionItem:
      return decodeMenuActionItem(record, context);
    case ComponentType.Collapsible:
      return decodeCollapsible(record, context);
    case ComponentType.Container:
      return decodeContainer(record, context);
    default:
      return rejectComponentPlacement(record, context, messageComponentTypes);
  }
}

function decodeTopLevelComponent(input: unknown, context: ValidationContext): APIMessageTopLevelComponent {
  if (typeof input === "string") {
    return decodeTextDisplay(input, context);
  }
  const record = serializeInput(input, context);
  if (!isTopLevelComponentType(record.type)) {
    rejectComponentPlacement(record, context, topLevelComponentTypes);
  }
  return record.type === ComponentType.Container
    ? decodeContainer(record, context)
    : decodeContainerChild(record, context);
}

function registerUniqueIdentifiers(component: APIMessageComponent, path: string, state: MessageTraversalState): void {
  state.count += 1;
  if (component.type === ComponentType.TextDisplay) {
    state.displayableTextLength += component.content.length;
  }
  if (component.id !== undefined && component.id !== 0) {
    const existing = state.ids.get(component.id);
    if (existing !== undefined) {
      validationFailure(
        rootContext(`${path}.id`),
        "unique-component-id",
        `${path}.id duplicates the component id at ${existing}`,
        component.type,
        { id: component.id, firstPath: existing },
      );
    }
    state.ids.set(component.id, `${path}.id`);
  }
  if ("custom_id" in component && typeof component.custom_id === "string") {
    const existing = state.customIds.get(component.custom_id);
    if (existing !== undefined) {
      validationFailure(
        rootContext(`${path}.customId`),
        "unique-custom-id",
        `${path}.customId duplicates the custom id at ${existing}`,
        component.type,
        { firstPath: existing },
      );
    }
    state.customIds.set(component.custom_id, `${path}.customId`);
  }

  if (component.type === ComponentType.ActionRow || component.type === ComponentType.Container || component.type === ComponentType.Section) {
    component.components.forEach((child, index) => registerUniqueIdentifiers(child, `${path}.components[${index}]`, state));
  }
  if (component.type === ComponentType.Section) {
    registerUniqueIdentifiers(component.accessory, `${path}.accessory`, state);
  }
  if (component.type === ComponentType.OverflowMenu) {
    component.groups.forEach((group, groupIndex) => {
      group.components.forEach((item, index) => registerUniqueIdentifiers(item, `${path}.groups[${groupIndex}].components[${index}]`, state));
    });
  }
  if (component.type === ComponentType.Collapsible) {
    component.items.forEach((item, itemIndex) => {
      item.components.forEach((child, index) => registerUniqueIdentifiers(child, `${path}.items[${itemIndex}].components[${index}]`, state));
    });
  }
}

/** Validates and normalizes any supported message component. */
export function validateMessageComponent(input: MessageComponentInput): APIMessageComponent {
  return decodeMessageComponent(input, rootContext("component"));
}

/**
 * Validates and normalizes a complete Components V2 message payload.
 * Other message options are returned unchanged, with their own type.
 */
export function validateV2Message<const Input extends MessageV2ValidationInput>(
  input: Input,
): MessageV2Payload & Omit<Input, "components" | "flags"> {
  return decodeV2Message(input, rootContext("message")) as MessageV2Payload & Omit<Input, "components" | "flags">;
}

/** Internal message decoder shared by the public validator and the message helper. */
export function decodeV2Message(input: unknown, context: ValidationContext): MessageV2Payload {
  const record = serializeInput(input, context);
  const resetFields: Readonly<Record<string, (value: unknown) => boolean>> = {
    content: value => value === null,
    embeds: value => Array.isArray(value) && value.length === 0,
    poll: value => value === null,
    stickers: value => Array.isArray(value) && value.length === 0,
    sticker_ids: value => Array.isArray(value) && value.length === 0,
  };
  for (const [field, isResetValue] of Object.entries(resetFields)) {
    const value = record[field];
    if (value !== undefined && !isResetValue(value)) {
      validationFailure(childContext(context, field), "v2-incompatible-field", `message.${field} must be reset before enabling Components V2`);
    }
  }
  for (const incompatibleField of ["sharedClientTheme", "shared_client_theme"] as const) {
    if (record[incompatibleField] !== undefined) {
      validationFailure(childContext(context, incompatibleField), "v2-incompatible-field", `message.${incompatibleField} is incompatible with Components V2 messages`);
    }
  }
  const flags = decodeMessageFlags(record.flags, childContext(context, "flags"));
  if ((flags & MessageFlags.IsComponentsV2) === 0) {
    validationFailure(childContext(context, "flags"), "components-v2-flag", "message.flags must include IsComponentsV2");
  }
  if (!Array.isArray(record.components) || record.components.length < 1) {
    validationFailure(childContext(context, "components"), "message-components", "message.components must contain at least one component", undefined, {
      minimum: 1,
      actual: Array.isArray(record.components) ? record.components.length : undefined,
    });
  }

  const componentsContext = childContext(context, "components");
  const components = record.components.map((component, index) => {
    return decodeTopLevelComponent(component, childContext(componentsContext, index));
  });
  const state: MessageTraversalState = { count: 0, displayableTextLength: 0, ids: new Map(), customIds: new Map() };
  components.forEach((component, index) => registerUniqueIdentifiers(component, `message.components[${index}]`, state));
  if (state.count > 40) {
    validationFailure(componentsContext, "message-component-count", "message cannot contain more than 40 total components", undefined, {
      maximum: 40,
      actual: state.count,
    });
  }
  if (state.displayableTextLength > 4000) {
    validationFailure(componentsContext, "message-displayable-text-size", "message cannot contain more than 4000 total Text Display characters", ComponentType.TextDisplay, {
      maximum: 4000,
      actual: state.displayableTextLength,
    });
  }

  const { components: _components, flags: _flags, ...options } = record;
  return {
    ...options,
    flags,
    components,
  };
}
