import type { LocalizationMap } from "discord-api-types/v10";
import type { ArcModel } from "../../model";
import type { commandOptionTypes, guildChannelTypes } from "../definition/command.enum";

export type CommandOptionType = keyof typeof commandOptionTypes;

/** Channel types accepted by a channel option. */
export type GuildChannelType = keyof typeof guildChannelTypes;

type BaseOption = {
  description: string;
  nameLocalizations?: LocalizationMap;
  descriptionLocalizations?: LocalizationMap;
  /** @default false */
  required?: boolean;
};

/** Choice displayed with a name different from its value. */
export type NamedChoice<Value extends number | string> = {
  name: string;
  nameLocalizations?: LocalizationMap;
  value: Value;
};

/**
 * Values offered to the user.
 *
 * @example
 * ```ts
 * choices: ["small", "large"]
 * choices: { Small: 256, Large: 1024 }
 * choices: [{ name: "Small", nameLocalizations: { fr: "Petit" }, value: 256 }]
 * ```
 */
export type Choices<Value extends number | string>
  = | readonly (NamedChoice<Value> | Value)[]
    | { readonly [name: string]: Value };

/** Values are either fixed, or suggested while the user types. */
type Suggestions<Value extends number | string>
  = | { choices?: Choices<Value>; autocomplete?: false }
    | { choices?: undefined; autocomplete: true };

type StringOption = BaseOption & Suggestions<string> & {
  type: "string";
  min_length?: number;
  max_length?: number;
};

type NumberOption = BaseOption & Suggestions<number> & {
  type: "integer" | "number";
  min_value?: number;
  max_value?: number;
};

type ChannelOption = BaseOption & {
  type: "channel";
  channel_types?: readonly GuildChannelType[];
  autocomplete?: never;
};

type SimpleOption = BaseOption & {
  type: "attachment" | "boolean" | "mentionable" | "role" | "user";
  autocomplete?: never;
};

/** One option of a slash command. */
export type Option = ChannelOption | NumberOption | SimpleOption | StringOption;

/** Options of a slash command, indexed by name. */
export type OptionsList = { readonly [name: string]: Option };

type ChoiceValue<List> = List extends readonly (infer Choice)[]
  ? Choice extends { value: infer Value } ? Value : Choice
  : List[keyof List];

type OptionValueByType<Model extends ArcModel> = {
  attachment: Model["entities"]["attachment"];
  boolean: boolean;
  channel: Model["entities"]["channel"];
  integer: number;
  mentionable: Model["entities"]["role"] | Model["entities"]["user"];
  number: number;
  role: Model["entities"]["role"];
  string: string;
  user: Model["entities"]["user"];
};

/** Value received by a command for a provided option. */
export type OptionValue<Model extends ArcModel, Definition extends Option>
  = Definition extends { choices: infer List extends Choices<number> | Choices<string> }
    ? ChoiceValue<List>
    : OptionValueByType<Model>[Definition["type"]];

/** Values of every option: `undefined` when an optional one is not provided. */
export type OptionValues<Model extends ArcModel, Options extends OptionsList> = {
  readonly [Name in keyof Options]: Options[Name] extends { required: true }
    ? OptionValue<Model, Options[Name]>
    : OptionValue<Model, Options[Name]> | undefined;
};
