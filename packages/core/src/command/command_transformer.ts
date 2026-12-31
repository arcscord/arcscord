import type {
  APIApplicationCommandBasicOption,
  APIApplicationCommandSubcommandGroupOption,
  APIApplicationCommandSubcommandOption,
  RESTPostAPIApplicationCommandsJSONBody,
  RESTPostAPIContextMenuApplicationCommandsJSONBody,
} from "discord-api-types/v10";
import type { AnyCommand, AnySubCommand, ParentCommand } from "./command.type";
import type { BaseCommandDefinition, PermissionName, SlashParentDefinition } from "./command_definition.type";
import type { Choices, Option, OptionsList } from "./option.type";
import { ApplicationCommandOptionType, ApplicationCommandType, PermissionFlagsBits } from "discord-api-types/v10";
import {
  commandContexts,
  commandIntegrationTypes,
  commandOptionTypes,
  guildChannelTypes,
} from "./command.enum";
import { isParentCommand } from "./command_validation";
import { normalizeChoices } from "./option_parser";

/**
 * Converts commands to the format of the Discord API, to publish them. A
 * command gives one entry for each of its surfaces.
 *
 * @example
 * ```ts
 * await client.rest.request({
 *   method: "PUT",
 *   path: `/applications/${client.applicationId}/commands`,
 *   body: commandsToJSON([ping]),
 * });
 * ```
 */
export function commandsToJSON(commands: readonly AnyCommand<any>[]): RESTPostAPIApplicationCommandsJSONBody[] {
  return commands.flatMap((command) => {
    const { message, slash, user } = command;
    const surfaces: RESTPostAPIApplicationCommandsJSONBody[] = [];
    if (slash) {
      surfaces.push({
        ...definitionToJSON(slash),
        ...descriptionToJSON(slash),
        type: ApplicationCommandType.ChatInput,
        options: isParentCommand(command) ? childrenToJSON(command) : optionsToJSON(command.slash?.options),
      });
    }
    if (user) {
      surfaces.push({ ...definitionToJSON(user), type: ApplicationCommandType.User });
    }
    if (message) {
      surfaces.push({ ...definitionToJSON(message), type: ApplicationCommandType.Message });
    }
    return surfaces;
  });
}

function definitionToJSON(definition: BaseCommandDefinition): Omit<RESTPostAPIContextMenuApplicationCommandsJSONBody, "type"> {
  return {
    name: definition.name,
    name_localizations: definition.nameLocalizations,
    default_member_permissions: definition.defaultMemberPermissions && permissionsToJSON(definition.defaultMemberPermissions),
    nsfw: definition.nsfw,
    contexts: definition.contexts?.map(context => commandContexts[context]),
    integration_types: definition.integrationTypes?.map(type => commandIntegrationTypes[type]),
  };
}

function descriptionToJSON({ description, descriptionLocalizations }: Pick<SlashParentDefinition, "description" | "descriptionLocalizations">): Pick<APIApplicationCommandSubcommandOption, "description" | "description_localizations"> {
  return { description, description_localizations: descriptionLocalizations };
}

function childrenToJSON({ subCommandGroups, subCommands }: ParentCommand<any>): APIApplicationCommandSubcommandOption[] | APIApplicationCommandSubcommandGroupOption[] {
  const groups = Object.entries(subCommandGroups ?? {}).map(([name, group]): APIApplicationCommandSubcommandGroupOption => ({
    ...descriptionToJSON(group),
    type: ApplicationCommandOptionType.SubcommandGroup,
    name,
    name_localizations: group.nameLocalizations,
    options: group.subCommands.map(subCommandToJSON),
  }));
  // Discord accepts both kinds together, but the API types do not.
  return [...(subCommands ?? []).map(subCommandToJSON), ...groups] as APIApplicationCommandSubcommandOption[];
}

function subCommandToJSON(subCommand: AnySubCommand<any>): APIApplicationCommandSubcommandOption {
  return {
    ...descriptionToJSON(subCommand),
    type: ApplicationCommandOptionType.Subcommand,
    name: subCommand.name,
    name_localizations: subCommand.nameLocalizations,
    options: optionsToJSON(subCommand.options),
  };
}

function optionsToJSON(options: OptionsList | undefined): APIApplicationCommandBasicOption[] | undefined {
  return options && Object.entries(options).map(([name, option]) => optionToJSON(name, option));
}

function permissionsToJSON(permissions: PermissionName | readonly PermissionName[]): string {
  const names = typeof permissions === "string" ? [permissions] : permissions;
  return names.reduce((bits, name) => bits | PermissionFlagsBits[name], 0n).toString();
}

function optionToJSON(name: string, option: Option): APIApplicationCommandBasicOption {
  // The API types tie each property to one numeric type, which a lookup cannot express.
  return {
    type: commandOptionTypes[option.type],
    name,
    name_localizations: option.nameLocalizations,
    description: option.description,
    description_localizations: option.descriptionLocalizations,
    required: option.required,
    ...optionConstraintsToJSON(option),
  } as APIApplicationCommandBasicOption;
}

function optionConstraintsToJSON(option: Option): object {
  switch (option.type) {
    case "string":
      return {
        min_length: option.min_length,
        max_length: option.max_length,
        choices: option.choices && choicesToJSON(option.choices),
        autocomplete: option.autocomplete,
      };
    case "integer":
    case "number":
      return {
        min_value: option.min_value,
        max_value: option.max_value,
        choices: option.choices && choicesToJSON(option.choices),
        autocomplete: option.autocomplete,
      };
    case "channel":
      return { channel_types: option.channel_types?.map(type => guildChannelTypes[type]) };
    default:
      return {};
  }
}

function choicesToJSON<Value extends number | string>(choices: Choices<Value>): object[] {
  return normalizeChoices(choices).map(({ name, nameLocalizations, value }) => ({
    name,
    name_localizations: nameLocalizations,
    value,
  }));
}
