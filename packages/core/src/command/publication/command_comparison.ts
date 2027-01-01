import type { APIApplicationCommand, RESTPostAPIApplicationCommandsJSONBody } from "discord-api-types/v10";
import { isDeepStrictEqual } from "node:util";
import { ApplicationCommandType } from "discord-api-types/v10";

/** Fields of an option which come from its definition. Discord can add others, such as `name_localized`. */
const optionFields = [
  "autocomplete",
  "channel_types",
  "choices",
  "description",
  "description_localizations",
  "max_length",
  "max_value",
  "min_length",
  "min_value",
  "name",
  "name_localizations",
  "options",
  "required",
  "type",
] as const;

/**
 * Whether Discord already has this version of a command. Values which Discord
 * decides when they are omitted are only compared when they are defined.
 */
export function isSameDefinition(local: RESTPostAPIApplicationCommandsJSONBody, published: APIApplicationCommand): boolean {
  // Discord only applies these settings to global commands.
  const compared = !published.guild_id
    ? (["contexts", "integration_types"] as const).filter(field => local[field] !== undefined)
    : [];

  const normalize = (command: APIApplicationCommand | RESTPostAPIApplicationCommandsJSONBody): unknown => {
    const isSlash = (command.type ?? ApplicationCommandType.ChatInput) === ApplicationCommandType.ChatInput;
    return prune({
      name_localizations: command.name_localizations,
      default_member_permissions: command.default_member_permissions,
      nsfw: command.nsfw,
      ...(isSlash && {
        description: "description" in command ? command.description : undefined,
        description_localizations: command.description_localizations,
        options: "options" in command ? command.options?.map(normalizeOption) : undefined,
      }),
      ...Object.fromEntries(compared.map(field => [field, sortNumbers(command[field])])),
    });
  };
  return isDeepStrictEqual(normalize(local), normalize(published));
}

function normalizeOption(option: object): object {
  const { channel_types, choices, options, ...fields } = Object.fromEntries(
    optionFields.map(field => [field, (option as Record<string, unknown>)[field]]),
  );
  return {
    ...fields,
    channel_types: sortNumbers(channel_types as number[] | undefined),
    choices: (choices as Record<string, unknown>[] | undefined)?.map(({ name, name_localizations, value }) => ({ name, name_localizations, value })),
    options: (options as object[] | undefined)?.map(normalizeOption),
  };
}

function sortNumbers(values: readonly number[] | null | undefined): number[] | undefined {
  return values ? [...values].sort((first, second) => first - second) : undefined;
}

/** Removes what means the same as an omitted value: `null`, `false`, and empty lists or objects. */
function prune(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(prune);
  }
  if (typeof value !== "object" || value === null) {
    return value;
  }
  return Object.fromEntries(Object.entries(value)
    .map(([key, entry]) => [key, prune(entry)] as const)
    .filter(([, entry]) => entry !== undefined && entry !== null && entry !== false
      && !(typeof entry === "object" && Object.keys(entry).length === 0)));
}
