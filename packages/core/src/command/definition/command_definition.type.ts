import type { LocalizationMap, PermissionFlagsBits } from "discord-api-types/v10";
import type { OptionsList } from "../option/option.type";
import type { commandContexts, commandIntegrationTypes } from "./command.enum";

/** Installation which makes a command available. */
export type CommandIntegrationType = keyof typeof commandIntegrationTypes;

/** Place where a command can be used. */
export type CommandContextName = keyof typeof commandContexts;

/** Name of a Discord permission. */
export type PermissionName = keyof typeof PermissionFlagsBits;

/** Properties shared by every kind of command. */
export type BaseCommandDefinition = {
  name: string;
  nameLocalizations?: LocalizationMap;
  /** Permissions a member needs, unless the server overrides them. */
  defaultMemberPermissions?: PermissionName | readonly PermissionName[];
  /** Restricts the command to age-restricted channels. */
  nsfw?: boolean;
  integrationTypes?: readonly CommandIntegrationType[];
  contexts?: readonly CommandContextName[];
};

/** Definition of a slash command. */
export type SlashCommandDefinition<
  Name extends string = string,
  Options extends OptionsList = OptionsList,
> = Omit<BaseCommandDefinition, "name"> & {
  name: Name;
  description: string;
  descriptionLocalizations?: LocalizationMap;
  options?: Options;
};

/** Slash command split into subcommands, which carry the options. */
export type SlashParentDefinition<Name extends string = string> = Omit<SlashCommandDefinition<Name>, "options">;

/** Definition of a subcommand. Permissions belong to its parent command. */
export type SubCommandDefinition<
  Name extends string = string,
  Options extends OptionsList = OptionsList,
> = Pick<SlashCommandDefinition<Name, Options>, "description" | "descriptionLocalizations" | "name" | "nameLocalizations" | "options">;
