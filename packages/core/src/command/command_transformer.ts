import type {
  APIApplicationCommandBasicOption,
  RESTPostAPIChatInputApplicationCommandsJSONBody,
} from "discord-api-types/v10";
import type { AnyCommand } from "./command.type";
import type { PermissionName, SlashCommandDefinition } from "./command_definition.type";
import type { Choices, Option } from "./option.type";
import { ApplicationCommandType, PermissionFlagsBits } from "discord-api-types/v10";
import {
  commandContexts,
  commandIntegrationTypes,
  commandOptionTypes,
  guildChannelTypes,
} from "./command.enum";
import { getCommandName, isRunnable } from "./command_validation";
import { normalizeChoices } from "./option_parser";

/**
 * Converts commands to the format of the Discord API, to publish them.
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
export function commandsToJSON(commands: readonly AnyCommand<any>[]): RESTPostAPIChatInputApplicationCommandsJSONBody[] {
  return commands.map((command) => {
    if (!isRunnable(command)) {
      throw new TypeError(`Command "${getCommandName(command)}" uses a menu or subcommands, which cannot be converted yet`);
    }
    return slashToJSON(command.slash);
  });
}

function slashToJSON(slash: SlashCommandDefinition): RESTPostAPIChatInputApplicationCommandsJSONBody {
  return {
    type: ApplicationCommandType.ChatInput,
    name: slash.name,
    name_localizations: slash.nameLocalizations,
    description: slash.description,
    description_localizations: slash.descriptionLocalizations,
    default_member_permissions: slash.defaultMemberPermissions && permissionsToJSON(slash.defaultMemberPermissions),
    nsfw: slash.nsfw,
    contexts: slash.contexts?.map(context => commandContexts[context]),
    integration_types: slash.integrationTypes?.map(type => commandIntegrationTypes[type]),
    options: slash.options && Object.entries(slash.options).map(([name, option]) => optionToJSON(name, option)),
  };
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
