import type {
  APIButtonComponent,
  APIButtonComponentWithCustomId,
  APIButtonComponentWithSKUId,
  APIButtonComponentWithURL,
  APIChannelSelectComponent,
  APIMentionableSelectComponent,
  APIMenuActionItemComponent,
  APIMenuActionItemComponentWithCustomId,
  APIMenuActionItemComponentWithURL,
  APIMessageComponentEmoji,
  APIOverflowMenuComponent,
  APIOverflowMenuGroup,
  APIRoleSelectComponent,
  APISelectMenuComponent,
  APISelectMenuDefaultValue,
  APISelectMenuOption,
  APIStringSelectComponent,
  APIUserSelectComponent,
} from "discord-api-types/v10";
import type { DisplayButton, MessageActionRow, MessageActionRowInput, SelectMenuInput } from "../interactive/action-row";
import type { MenuActionItemInput, OverflowMenuInput } from "../interactive/overflow-menu";
import type { StringChannelType, ValidButtonStyle } from "./component-kinds";
import type { UnknownRecord, ValidationContext } from "./context";
import {
  ButtonStyle,
  ChannelType,
  ComponentType,
  MenuActionItemStyle,
  SelectMenuDefaultValueType,
} from "discord-api-types/v10";
import {
  actionRowComponentTypes,
  buttonStyleAliases,
  channelTypeAliases,
  isButtonStyleAlias,
  isSelectMenuType,
  isValidButtonStyle,
  menuActionItemStyleAliases,
  rejectComponentPlacement,
  rejectUnexpectedComponentType,
  selectMenuComponentTypes,
} from "./component-kinds";
import {
  childContext,
  rootContext,
  serializeInput,
  validationFailure,
} from "./context";
import {
  assertComponentType,
  assertRequiredMinimum,
  assertUniqueValues,
  decodeArray,
  decodeBoolean,
  decodeComponentId,
  decodeInteger,
  decodeRecord,
  decodeSnowflake,
  decodeString,
  decodeUrl,
  optionalAliasedField,
  optionalField,
  requiredAliasedField,
  requiredField,
} from "./decoders";

const validChannelTypes = new Set<number>(
  Object.values(ChannelType).filter((value): value is number => typeof value === "number"),
);

function decodeButtonStyle(value: unknown, context: ValidationContext): ValidButtonStyle {
  const resolved = typeof value === "string" && isButtonStyleAlias(value)
    ? buttonStyleAliases[value]
    : value;
  if (!isValidButtonStyle(resolved)) {
    validationFailure(context, "button-style", `${context.path} must be a supported Discord button style`, ComponentType.Button, {
      actual: resolved,
    });
  }
  return resolved;
}

/** Reads the same emoji texts as Discord.js: Unicode, URL-encoded, `<:name:id>`, `<a:name:id>`, `name:id`, or an id. */
function parseEmoji(text: string): APIMessageComponentEmoji | undefined {
  if (/^\d{17,19}$/.test(text)) {
    return { id: text };
  }
  const decoded = text.includes("%") ? decodeURIComponent(text) : text;
  if (!decoded.includes(":")) {
    return decoded === "" ? undefined : { name: decoded, animated: false };
  }
  const match = /<?(?:(a):)?(\w{2,32}):(\d{17,19})?>?/.exec(decoded);
  const [, animated, name, id] = match ?? [];
  if (name === undefined) {
    return undefined;
  }
  return { name, animated: animated !== undefined, ...(id === undefined ? {} : { id }) };
}

function decodeEmoji(value: unknown, context: ValidationContext, componentType: number = ComponentType.Button): APIMessageComponentEmoji {
  if (typeof value === "string") {
    let resolved: APIMessageComponentEmoji | undefined;
    try {
      resolved = parseEmoji(value);
    }
    catch (cause) {
      validationFailure(context, "emoji-identity", `${context.path} must be a valid emoji`, componentType, {}, cause);
    }
    if (resolved === undefined) {
      validationFailure(context, "emoji-identity", `${context.path} must be a valid emoji`, componentType);
    }
    return decodeEmoji(resolved, context, componentType);
  }

  const record = decodeRecord(value, context, componentType);
  const id = optionalField(record, "id", context, (field, fieldContext) => decodeSnowflake(field, fieldContext, componentType));
  const name = optionalField(record, "name", context, (field, fieldContext) => decodeString(field, fieldContext, id === undefined ? 1 : 0, Number.MAX_SAFE_INTEGER, componentType));
  const animated = optionalField(record, "animated", context, (field, fieldContext) => decodeBoolean(field, fieldContext, componentType));
  if (id === undefined && name === undefined) {
    validationFailure(context, "emoji-identity", `${context.path} must define an id or name`, componentType);
  }
  return {
    ...(id === undefined ? {} : { id }),
    ...(name === undefined ? {} : { name }),
    ...(animated === undefined ? {} : { animated }),
  } satisfies APIMessageComponentEmoji;
}

function decodeButtonRecord(record: UnknownRecord, context: ValidationContext): APIButtonComponent {
  if (record.type !== undefined) {
    assertComponentType(record, ComponentType.Button, context);
  }

  const id = decodeComponentId(record, context);
  const style = requiredField(record, "style", context, decodeButtonStyle);
  const disabled = optionalField(record, "disabled", context, (value, fieldContext) => decodeBoolean(value, fieldContext, ComponentType.Button));
  const label = optionalField(record, "label", context, (value, fieldContext) => decodeString(value, fieldContext, 1, 80, ComponentType.Button));
  const emoji = optionalField(record, "emoji", context, decodeEmoji);
  const customId = optionalAliasedField(record, "customId", "custom_id", context, (value, fieldContext) => decodeString(value, fieldContext, 1, 100, ComponentType.Button));
  const skuId = optionalAliasedField(record, "skuId", "sku_id", context, (value, fieldContext) => decodeSnowflake(value, fieldContext, ComponentType.Button));
  const url = optionalField(record, "url", context, (value, fieldContext) => decodeUrl(value, fieldContext, ["http:", "https:", "discord:"], ComponentType.Button, 512));

  const common: {
    readonly type: ComponentType.Button;
    readonly style: ValidButtonStyle;
    readonly id?: number;
    readonly disabled?: boolean;
  } = {
    type: ComponentType.Button,
    style,
    ...(id === undefined ? {} : { id }),
    ...(disabled === undefined ? {} : { disabled }),
  };

  if (style === ButtonStyle.Premium) {
    const requiredSkuId = skuId ?? decodeSnowflake(undefined, childContext(context, "skuId"), ComponentType.Button);
    if (customId !== undefined || label !== undefined || url !== undefined || emoji !== undefined) {
      validationFailure(context, "premium-button-fields", `${context.path} premium button cannot define customId, label, url, or emoji`, ComponentType.Button);
    }
    return {
      ...common,
      style: ButtonStyle.Premium,
      sku_id: requiredSkuId,
    } satisfies APIButtonComponentWithSKUId;
  }

  if (skuId !== undefined) {
    validationFailure(childContext(context, "skuId"), "button-sku", `${context.path}.skuId is only valid for premium buttons`, ComponentType.Button);
  }
  if (label === undefined && emoji === undefined) {
    validationFailure(context, "button-content", `${context.path} must define a label or emoji`, ComponentType.Button);
  }

  if (style === ButtonStyle.Link) {
    const requiredUrl = url ?? decodeUrl(undefined, childContext(context, "url"), ["http:", "https:", "discord:"], ComponentType.Button, 512);
    if (customId !== undefined) {
      validationFailure(childContext(context, "customId"), "link-button-custom-id", `${context.path} link button cannot define customId`, ComponentType.Button);
    }
    return {
      ...common,
      style: ButtonStyle.Link,
      url: requiredUrl,
      ...(label === undefined ? {} : { label }),
      ...(emoji === undefined ? {} : { emoji }),
    } satisfies APIButtonComponentWithURL;
  }

  const requiredCustomId = customId ?? decodeString(undefined, childContext(context, "customId"), 1, 100, ComponentType.Button);
  if (url !== undefined) {
    validationFailure(childContext(context, "url"), "button-url", `${context.path}.url is only valid for link buttons`, ComponentType.Button);
  }
  return {
    ...common,
    style,
    custom_id: requiredCustomId,
    ...(label === undefined ? {} : { label }),
    ...(emoji === undefined ? {} : { emoji }),
  } satisfies APIButtonComponentWithCustomId;
}

export function decodeButton(input: unknown, context: ValidationContext): APIButtonComponent {
  return decodeButtonRecord(serializeInput(input, context), context);
}

function decodeSelectOption(value: unknown, context: ValidationContext): APISelectMenuOption {
  const record = typeof value === "string" ? { label: value, value } : serializeInput(value, context);
  const label = requiredField(record, "label", context, (field, fieldContext) => decodeString(field, fieldContext, 1, 100, ComponentType.StringSelect));
  const optionValue = requiredField(record, "value", context, (field, fieldContext) => decodeString(field, fieldContext, 1, 100, ComponentType.StringSelect));
  const description = optionalField(record, "description", context, (field, fieldContext) => decodeString(field, fieldContext, 0, 100, ComponentType.StringSelect));
  const emoji = optionalField(record, "emoji", context, decodeEmoji);
  const isDefault = optionalField(record, "default", context, (field, fieldContext) => decodeBoolean(field, fieldContext, ComponentType.StringSelect));
  return {
    label,
    value: optionValue,
    ...(description === undefined ? {} : { description }),
    ...(emoji === undefined ? {} : { emoji }),
    ...(isDefault === undefined ? {} : { default: isDefault }),
  } satisfies APISelectMenuOption;
}

type DefaultValueType = SelectMenuDefaultValueType.User | SelectMenuDefaultValueType.Role | SelectMenuDefaultValueType.Channel;

function decodeDefaultValue<Type extends DefaultValueType>(
  value: unknown,
  context: ValidationContext,
  componentType: number,
  isAllowedType: (value: unknown) => value is Type,
): APISelectMenuDefaultValue<Type> {
  const record = serializeInput(value, context);
  const id = requiredField(record, "id", context, (field, fieldContext) => decodeSnowflake(field, fieldContext, componentType));
  const type = record.type;
  if (!isAllowedType(type)) {
    validationFailure(childContext(context, "type"), "select-menu-default-type", `${context.path} contains an incompatible default value type`, componentType, {
      actual: type,
    });
  }
  return { id, type };
}

function decodeDefaultValues<Type extends DefaultValueType>(
  record: UnknownRecord,
  context: ValidationContext,
  componentType: number,
  isAllowedType: (value: unknown) => value is Type,
): APISelectMenuDefaultValue<Type>[] | undefined {
  return optionalAliasedField(record, "defaultValues", "default_values", context, (value, fieldContext) => {
    return decodeArray(value, fieldContext, 0, 25, "select-menu-default-values", componentType, (item, itemContext) => {
      return decodeDefaultValue(item, itemContext, componentType, isAllowedType);
    });
  });
}

function assertDefaultMaximum(
  defaultValues: readonly unknown[] | undefined,
  context: ValidationContext,
  componentType: number,
  maximum: number,
): void {
  if (defaultValues !== undefined && defaultValues.length > maximum) {
    validationFailure(childContext(context, "defaultValues"), "select-menu-defaults", `${context.path}.defaultValues count cannot exceed maxValues`, componentType, {
      defaultCount: defaultValues.length,
      maxValues: maximum,
    });
  }
}

function decodeSelectRecord(record: UnknownRecord, context: ValidationContext, parent: "message" | "modal" = "message"): APISelectMenuComponent {
  const type = record.type;
  if (!isSelectMenuType(type)) {
    rejectUnexpectedComponentType(record, context, selectMenuComponentTypes);
  }
  const id = decodeComponentId(record, context);
  const customId = requiredAliasedField(record, "customId", "custom_id", context, (value, fieldContext) => decodeString(value, fieldContext, 1, 100, type));
  const placeholder = optionalField(record, "placeholder", context, (value, fieldContext) => decodeString(value, fieldContext, 0, 150, type));
  const disabled = optionalField(record, "disabled", context, (value, fieldContext) => decodeBoolean(value, fieldContext, type));
  const required = optionalField(record, "required", context, (value, fieldContext) => decodeBoolean(value, fieldContext, type));
  const minValues = optionalAliasedField(record, "minValues", "min_values", context, (value, fieldContext) => decodeInteger(value, fieldContext, 0, 25, type));
  const maxValues = optionalAliasedField(record, "maxValues", "max_values", context, (value, fieldContext) => decodeInteger(value, fieldContext, 1, 25, type));
  const effectiveMinimum = minValues ?? 1;
  const effectiveMaximum = maxValues ?? 1;
  if (effectiveMinimum > effectiveMaximum) {
    validationFailure(context, "select-menu-bounds", `${context.path}.minValues cannot exceed maxValues`, type, {
      minValues: effectiveMinimum,
      maxValues: effectiveMaximum,
    });
  }
  if (parent === "modal") {
    if (disabled === true) {
      validationFailure(childContext(context, "disabled"), "modal-disabled-component", `${context.path} cannot be disabled in a modal`, type);
    }
    assertRequiredMinimum(minValues, required, context, type);
  }
  // Messages ignore this field, which is optional only in modals.
  const keepsRequired = required === true || (parent === "modal" && required === false);
  const base = {
    type,
    custom_id: customId,
    ...(id === undefined ? {} : { id }),
    ...(placeholder === undefined ? {} : { placeholder }),
    ...(disabled === undefined || parent === "modal" ? {} : { disabled }),
    ...(keepsRequired ? { required } : {}),
    ...(minValues === undefined ? {} : { min_values: minValues }),
    ...(maxValues === undefined ? {} : { max_values: maxValues }),
  };

  if (type === ComponentType.StringSelect) {
    const options = decodeArray(record.options, childContext(context, "options"), 1, 25, "select-menu-options", type, decodeSelectOption);
    assertUniqueValues(options, childContext(context, "options"), type, option => option.value, "select-menu-option-value");
    if (effectiveMinimum > options.length) {
      validationFailure(childContext(context, "minValues"), "select-menu-options", `${context.path}.minValues cannot exceed the number of options`, type, {
        minValues: effectiveMinimum,
        optionCount: options.length,
      });
    }
    const defaults = options.filter(option => option.default === true).length;
    if (defaults > effectiveMaximum) {
      validationFailure(childContext(context, "options"), "select-menu-defaults", `${context.path} default option count cannot exceed maxValues`, type, {
        defaultCount: defaults,
        maxValues: effectiveMaximum,
      });
    }
    return { ...base, type, options } satisfies APIStringSelectComponent;
  }

  if (type === ComponentType.UserSelect) {
    const defaultValues = decodeDefaultValues(record, context, type, (value): value is SelectMenuDefaultValueType.User => value === SelectMenuDefaultValueType.User);
    assertDefaultMaximum(defaultValues, context, type, effectiveMaximum);
    assertUniqueValues(defaultValues ?? [], childContext(context, "defaultValues"), type, value => `${value.type}:${value.id}`, "select-menu-default-value");
    return {
      ...base,
      type,
      ...(defaultValues === undefined ? {} : { default_values: defaultValues }),
    } satisfies APIUserSelectComponent;
  }
  if (type === ComponentType.RoleSelect) {
    const defaultValues = decodeDefaultValues(record, context, type, (value): value is SelectMenuDefaultValueType.Role => value === SelectMenuDefaultValueType.Role);
    assertDefaultMaximum(defaultValues, context, type, effectiveMaximum);
    assertUniqueValues(defaultValues ?? [], childContext(context, "defaultValues"), type, value => `${value.type}:${value.id}`, "select-menu-default-value");
    return {
      ...base,
      type,
      ...(defaultValues === undefined ? {} : { default_values: defaultValues }),
    } satisfies APIRoleSelectComponent;
  }
  if (type === ComponentType.MentionableSelect) {
    const defaultValues = decodeDefaultValues(record, context, type, (value): value is SelectMenuDefaultValueType.User | SelectMenuDefaultValueType.Role => {
      return value === SelectMenuDefaultValueType.User || value === SelectMenuDefaultValueType.Role;
    });
    assertDefaultMaximum(defaultValues, context, type, effectiveMaximum);
    assertUniqueValues(defaultValues ?? [], childContext(context, "defaultValues"), type, value => `${value.type}:${value.id}`, "select-menu-default-value");
    return {
      ...base,
      type,
      ...(defaultValues === undefined ? {} : { default_values: defaultValues }),
    } satisfies APIMentionableSelectComponent;
  }

  const defaultValues = decodeDefaultValues(record, context, type, (value): value is SelectMenuDefaultValueType.Channel => value === SelectMenuDefaultValueType.Channel);
  assertDefaultMaximum(defaultValues, context, type, effectiveMaximum);
  assertUniqueValues(defaultValues ?? [], childContext(context, "defaultValues"), type, value => `${value.type}:${value.id}`, "select-menu-default-value");
  const channelTypes = optionalAliasedField(record, "channelTypes", "channel_types", context, (value, fieldContext) => {
    if (!Array.isArray(value)) {
      validationFailure(fieldContext, "channel-types", `${fieldContext.path} must be an array`, type);
    }
    const decoded = value.map((item, index) => {
      const channelType = resolveChannelType(item);
      if (!isChannelType(channelType)) {
        validationFailure(childContext(fieldContext, index), "channel-types", `${fieldContext.path} must contain supported Discord channel types`, type);
      }
      return channelType;
    });
    assertUniqueValues(decoded, fieldContext, type, channelType => channelType, "channel-types-unique");
    return decoded;
  });
  return {
    ...base,
    type,
    ...(defaultValues === undefined ? {} : { default_values: defaultValues }),
    ...(channelTypes === undefined ? {} : { channel_types: channelTypes }),
  } satisfies APIChannelSelectComponent;
}

function resolveChannelType(value: unknown): unknown {
  return typeof value === "string" && Object.hasOwn(channelTypeAliases, value)
    ? channelTypeAliases[value as StringChannelType]
    : value;
}

function isChannelType(value: unknown): value is ChannelType {
  return typeof value === "number" && validChannelTypes.has(value);
}

export function decodeSelectMenu(input: unknown, context: ValidationContext): APISelectMenuComponent {
  return decodeSelectRecord(serializeInput(input, context), context);
}

/** Decodes the select menu of a modal label, where `required` is kept and `disabled` is refused. */
export function decodeModalSelectMenu(record: UnknownRecord, context: ValidationContext): APISelectMenuComponent {
  return decodeSelectRecord(record, context, "modal");
}

function decodeMenuActionItemStyle(value: unknown, context: ValidationContext): MenuActionItemStyle {
  for (const [alias, style] of Object.entries(menuActionItemStyleAliases)) {
    if (value === alias || value === style) {
      return style;
    }
  }
  validationFailure(context, "menu-action-item-style", `${context.path} must be a supported Discord menu action item style`, ComponentType.MenuActionItem, {
    actual: value,
  });
}

export function decodeMenuActionItem(input: unknown, context: ValidationContext): APIMenuActionItemComponent {
  const record = serializeInput(input, context);
  if (record.type !== undefined) {
    assertComponentType(record, ComponentType.MenuActionItem, context);
  }
  const type = ComponentType.MenuActionItem;
  const id = decodeComponentId(record, context);
  const style = optionalField(record, "style", context, decodeMenuActionItemStyle);
  const label = requiredField(record, "label", context, (value, fieldContext) => decodeString(value, fieldContext, 1, 80, type));
  const description = optionalField(record, "description", context, (value, fieldContext) => decodeString(value, fieldContext, 1, 100, type));
  const emoji = optionalField(record, "emoji", context, (value, fieldContext) => decodeEmoji(value, fieldContext, type));
  const disabled = optionalField(record, "disabled", context, (value, fieldContext) => decodeBoolean(value, fieldContext, type));
  const customId = optionalAliasedField(record, "customId", "custom_id", context, (value, fieldContext) => decodeString(value, fieldContext, 1, 100, type));
  const url = optionalField(record, "url", context, (value, fieldContext) => decodeUrl(value, fieldContext, ["http:", "https:", "discord:"], type, 512));
  const common = {
    type,
    label,
    ...(id === undefined ? {} : { id }),
    ...(description === undefined ? {} : { description }),
    ...(emoji === undefined ? {} : { emoji }),
    ...(disabled === undefined ? {} : { disabled }),
  } as const;

  if (style === MenuActionItemStyle.Link) {
    const requiredUrl = url ?? decodeUrl(undefined, childContext(context, "url"), [], type);
    if (customId !== undefined) {
      validationFailure(childContext(context, "customId"), "link-menu-action-item-custom-id", `${context.path} link menu action item cannot define customId`, type);
    }
    return { ...common, style, url: requiredUrl } satisfies APIMenuActionItemComponentWithURL;
  }

  const requiredCustomId = customId ?? decodeString(undefined, childContext(context, "customId"), 1, 100, type);
  if (url !== undefined) {
    validationFailure(childContext(context, "url"), "menu-action-item-url", `${context.path}.url is only valid for link menu action items`, type);
  }
  return {
    ...common,
    custom_id: requiredCustomId,
    ...(style === undefined ? {} : { style }),
  } satisfies APIMenuActionItemComponentWithCustomId;
}

function decodeOverflowMenuGroup(input: unknown, context: ValidationContext): APIOverflowMenuGroup {
  const record = serializeInput(input, context);
  const label = optionalField(record, "label", context, (value, fieldContext) => decodeString(value, fieldContext, 1, 80, ComponentType.OverflowMenu));
  const components = decodeArray(record.components, childContext(context, "components"), 1, 8, "overflow-menu-group-cardinality", ComponentType.OverflowMenu, decodeMenuActionItem);
  return {
    components,
    ...(label === undefined ? {} : { label }),
  } satisfies APIOverflowMenuGroup;
}

export function decodeOverflowMenu(input: unknown, context: ValidationContext): APIOverflowMenuComponent {
  const record = serializeInput(input, context);
  assertComponentType(record, ComponentType.OverflowMenu, context);
  const id = decodeComponentId(record, context);
  const groupsContext = childContext(context, "groups");
  const groups = decodeArray(record.groups, groupsContext, 1, 8, "overflow-menu-cardinality", ComponentType.OverflowMenu, decodeOverflowMenuGroup);
  const itemCount = groups.reduce((total, group) => total + group.components.length, 0);
  if (itemCount > 8) {
    validationFailure(groupsContext, "overflow-menu-item-count", `${context.path} cannot contain more than 8 menu action items across all groups`, ComponentType.OverflowMenu, {
      maximum: 8,
      actual: itemCount,
    });
  }
  return {
    type: ComponentType.OverflowMenu,
    groups,
    ...(id === undefined ? {} : { id }),
  } satisfies APIOverflowMenuComponent;
}

type ActionRowChild = APIButtonComponent | APIOverflowMenuComponent | APISelectMenuComponent;

function decodeActionRowChild(value: unknown, context: ValidationContext): ActionRowChild {
  const record = serializeInput(value, context);
  if (record.type === ComponentType.Button || (record.type === undefined && record.style !== undefined)) {
    return decodeButtonRecord(record, context);
  }
  if (isSelectMenuType(record.type)) {
    return decodeSelectRecord(record, context);
  }
  if (record.type === ComponentType.OverflowMenu) {
    return decodeOverflowMenu(record, context);
  }
  rejectComponentPlacement(record, context, actionRowComponentTypes);
}

export function decodeActionRow(input: unknown, context: ValidationContext): MessageActionRow {
  const record = serializeInput(input, context);
  assertComponentType(record, ComponentType.ActionRow, context);
  const id = decodeComponentId(record, context);
  const componentsContext = childContext(context, "components");
  const serializedComponents = decodeArray(record.components, componentsContext, 1, 5, "action-row-cardinality", ComponentType.ActionRow, serializeInput);
  const selectCount = serializedComponents.filter(component => isSelectMenuType(component.type)).length;
  const buttonCount = serializedComponents.filter(component => component.type === ComponentType.Button || component.type === ComponentType.OverflowMenu || (component.type === undefined && component.style !== undefined)).length;
  const hasValidComposition = buttonCount === serializedComponents.length
    || (selectCount === 1 && serializedComponents.length === 1);
  if (!hasValidComposition) {
    validationFailure(componentsContext, "action-row-composition", `${context.path} must contain one to five buttons or overflow menus, or exactly one select menu`, ComponentType.ActionRow);
  }
  const components = serializedComponents.map((component, index) => decodeActionRowChild(component, childContext(componentsContext, index)));
  const selectMenus = components.filter((component): component is APISelectMenuComponent => isSelectMenuType(component.type));
  if (selectMenus.length > 0) {
    if (components.length !== 1 || selectMenus.length !== 1) {
      validationFailure(childContext(context, "components"), "action-row-composition", `${context.path} must contain one to five buttons or overflow menus, or exactly one select menu`, ComponentType.ActionRow);
    }
    const selectMenu = selectMenus[0];
    if (selectMenu === undefined) {
      validationFailure(childContext(context, "components"), "action-row-composition", `${context.path} must contain exactly one select menu`, ComponentType.ActionRow);
    }
    return {
      type: ComponentType.ActionRow,
      components: [selectMenu],
      ...(id === undefined ? {} : { id }),
    };
  }
  const buttons = components.filter((component): component is Exclude<ActionRowChild, APISelectMenuComponent> => !isSelectMenuType(component.type));
  return {
    type: ComponentType.ActionRow,
    components: buttons,
    ...(id === undefined ? {} : { id }),
  };
}

/** Validates and normalizes a message button. */
export function validateButton(input: DisplayButton): APIButtonComponent {
  return decodeButton(input, rootContext("button"));
}

/** Validates and normalizes a menu action item. */
export function validateMenuActionItem(input: MenuActionItemInput): APIMenuActionItemComponent {
  return decodeMenuActionItem(input, rootContext("menuActionItem"));
}

/** Validates and normalizes an overflow menu recursively. */
export function validateOverflowMenu(input: OverflowMenuInput): APIOverflowMenuComponent {
  return decodeOverflowMenu(input, rootContext("overflowMenu"));
}

/** Validates and normalizes a message select menu. */
export function validateSelectMenu(input: SelectMenuInput): APISelectMenuComponent {
  return decodeSelectMenu(input, rootContext("selectMenu"));
}

/** Validates and normalizes a message action row recursively. */
export function validateActionRow(input: MessageActionRowInput): MessageActionRow {
  return decodeActionRow(input, rootContext("actionRow"));
}
