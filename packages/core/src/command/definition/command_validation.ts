import type { LocalizationMap } from "discord-api-types/v10";
import type { ArcModel } from "../../model";
import type { Option, OptionsList } from "../option/option.type";
import type { AnyCommand, AnySubCommand, MenuCommand, ParentCommand, RunnableCommand, SlashCommand } from "./command.type";
import type { SlashParentDefinition } from "./command_definition.type";
import { Locale } from "discord-api-types/v10";
import { ArcscordError } from "../../errors";
import { normalizeChoices } from "../option/option_parser";
import { commandOptionTypes } from "./command.enum";

const NAME_PATTERN = /^[-_'\p{L}\p{N}\p{sc=Deva}\p{sc=Thai}]{1,32}$/u;
const MAX_OPTIONS = 25;
const MAX_CHOICES = 25;
const MAX_CHOICE_VALUE_LENGTH = 100;
const MAX_DESCRIPTION_LENGTH = 100;
const MAX_MENU_NAME_LENGTH = 32;
const LOCALES = new Set<string>(Object.values(Locale));

type CommandIssue = {
  rule: string;
  message: string;
  optionName?: string;
  /** Group and name of the subcommand at fault. */
  path?: string;
  /** Language of the translation at fault. */
  locale?: string;
};

/** Returns the first problem which would prevent a command from working. */
export function validateCommand(command: AnyCommand<any>, modelId: string): ArcscordError<"COMMAND_VALIDATION_FAILED"> | undefined {
  const issue = findModelIssue(command, modelId)
    ?? (isParentCommand(command) ? findParentIssue(command, modelId) : findCommandIssue(command));
  return issue && createValidationError(getCommandName(command), issue);
}

export function isParentCommand<Model extends ArcModel>(command: AnyCommand<Model>): command is ParentCommand<Model> {
  return command.subCommands !== undefined || command.subCommandGroups !== undefined;
}

function getCommandName({ message, slash, user }: AnyCommand<any>): string | undefined {
  return (slash ?? user ?? message)?.name;
}

export function createValidationError(
  commandName: string | undefined,
  { message, ...issue }: CommandIssue,
): ArcscordError<"COMMAND_VALIDATION_FAILED"> {
  const name = issue.path === undefined ? commandName : `${commandName} ${issue.path}`;
  return new ArcscordError({
    code: "COMMAND_VALIDATION_FAILED",
    message: `Command "${name}" ${message}`,
    metadata: { commandName, ...issue },
  });
}

function findModelIssue({ modelId }: { modelId: string }, expected: string): CommandIssue | undefined {
  return modelId === expected
    ? undefined
    : { rule: "model-mismatch", message: `was created for the "${modelId}" model instead of "${expected}"` };
}

function findCommandIssue(command: MenuCommand<any> | SlashCommand<any>): CommandIssue | undefined {
  const { message, slash, user } = command;
  if (!slash && !user && !message) {
    return { rule: "surface-missing", message: "needs a slash definition, a user menu or a message menu" };
  }
  for (const [surface, menu] of Object.entries({ user, message })) {
    const issue = menu && findTextIssue(
      { rule: "menu-name-invalid", message: `needs a ${surface} menu name of 1 to ${MAX_MENU_NAME_LENGTH} characters` },
      menu.name,
      menu.nameLocalizations,
      isValidMenuName,
    );
    if (issue) {
      return issue;
    }
  }
  return (slash && findSlashIssue(slash)) ?? findBehaviorIssue(command, slash?.options ?? {});
}

function findParentIssue({ slash, subCommandGroups, subCommands }: ParentCommand<any>, modelId: string): CommandIssue | undefined {
  const groups = Object.entries(subCommandGroups ?? {});
  const issue = findSlashIssue(slash)
    ?? findListIssue([...(subCommands ?? []).map(({ name }) => name), ...groups.map(([name]) => name)]);
  if (issue) {
    return issue;
  }

  for (const subCommand of subCommands ?? []) {
    const subIssue = findSubCommandIssue(subCommand, modelId);
    if (subIssue) {
      return { ...subIssue, path: subCommand.name };
    }
  }
  for (const [name, group] of groups) {
    const groupIssue = findSlashIssue({ ...group, name })
      ?? findListIssue(group.subCommands.map(subCommand => subCommand.name));
    if (groupIssue) {
      return { ...groupIssue, path: name };
    }
    for (const subCommand of group.subCommands) {
      const subIssue = findSubCommandIssue(subCommand, modelId);
      if (subIssue) {
        return { ...subIssue, path: `${name} ${subCommand.name}` };
      }
    }
  }
  return undefined;
}

function findSubCommandIssue(subCommand: AnySubCommand<any>, modelId: string): CommandIssue | undefined {
  return findModelIssue(subCommand, modelId)
    ?? findSlashIssue(subCommand)
    ?? findBehaviorIssue(subCommand, subCommand.options ?? {});
}

/** Checks the names of the subcommands and groups of one level. */
function findListIssue(names: string[]): CommandIssue | undefined {
  if (names.length === 0 || names.length > MAX_OPTIONS) {
    return { rule: "subcommand-count", message: `needs 1 to ${MAX_OPTIONS} subcommands or groups` };
  }
  const duplicate = names.find((name, index) => names.indexOf(name) !== index);
  return duplicate === undefined
    ? undefined
    : { rule: "subcommand-name-unique", message: `has several subcommands or groups named "${duplicate}"` };
}

function findSlashIssue(definition: LocalizedText): CommandIssue | undefined {
  return findLocalizedIssue(
    definition,
    { rule: "command-name-invalid", message: "has an invalid name" },
    { rule: "command-description-invalid", message: `needs a description of 1 to ${MAX_DESCRIPTION_LENGTH} characters` },
  );
}

type LocalizedText = Pick<SlashParentDefinition, "description" | "descriptionLocalizations" | "name" | "nameLocalizations">;

function findLocalizedIssue(text: LocalizedText, nameIssue: CommandIssue, descriptionIssue: CommandIssue): CommandIssue | undefined {
  return findTextIssue(nameIssue, text.name, text.nameLocalizations, isValidName)
    ?? findTextIssue(descriptionIssue, text.description, text.descriptionLocalizations, isValidDescription);
}

/** Checks a text, then its translations, which follow the same rules. */
function findTextIssue(
  issue: CommandIssue,
  text: string,
  localizations: LocalizationMap | undefined,
  isValid: (text: string) => boolean,
): CommandIssue | undefined {
  if (!isValid(text)) {
    return issue;
  }
  for (const [locale, translation] of Object.entries(localizations ?? {})) {
    if (!LOCALES.has(locale)) {
      return { ...issue, rule: "locale-unknown", message: `has a translation in "${locale}", which Discord does not support`, locale };
    }
    if (translation !== null && translation !== undefined && !isValid(translation)) {
      return { ...issue, message: `${issue.message}, in its "${locale}" translation`, locale };
    }
  }
  return undefined;
}

function findBehaviorIssue({ autocomplete, use }: RunnableCommand<any>, options: OptionsList): CommandIssue | undefined {
  const middlewares = new Set<string>();
  for (const { name } of use ?? []) {
    if (!name || middlewares.has(name)) {
      return { rule: "middleware-name-unique", message: `needs a unique, non-empty name for each middleware, received "${name}"` };
    }
    middlewares.add(name);
  }
  return findOptionIssue(options) ?? findAutocompleteIssue(autocomplete ?? {}, options);
}

/** Each option with autocomplete needs a handler, and each handler such an option. */
function findAutocompleteIssue(handlers: object, options: OptionsList): CommandIssue | undefined {
  for (const [optionName, option] of Object.entries(options)) {
    if (option.autocomplete && !Object.hasOwn(handlers, optionName)) {
      return { rule: "autocomplete-handler-required", message: `needs an autocomplete handler for the option "${optionName}"`, optionName };
    }
  }
  for (const optionName of Object.keys(handlers)) {
    if (!Object.hasOwn(options, optionName) || !options[optionName]?.autocomplete) {
      return { rule: "autocomplete-option-required", message: `has an autocomplete handler for "${optionName}", which is not an option with autocomplete`, optionName };
    }
  }
  return undefined;
}

function findOptionIssue(options: OptionsList): CommandIssue | undefined {
  const entries = Object.entries(options);
  if (entries.length > MAX_OPTIONS) {
    return { rule: "option-count", message: `has more than ${MAX_OPTIONS} options` };
  }

  let optionalFound = false;
  for (const [optionName, option] of entries) {
    const issue = (rule: string, message: string): CommandIssue =>
      ({ rule, message: `has an option "${optionName}" ${message}`, optionName });

    const textIssue = findLocalizedIssue(
      { ...option, name: optionName },
      issue("option-name-invalid", "with an invalid name"),
      issue("option-description-invalid", `which needs a description of 1 to ${MAX_DESCRIPTION_LENGTH} characters`),
    );
    if (textIssue) {
      return textIssue;
    }
    if (!Object.hasOwn(commandOptionTypes, option.type)) {
      return issue("option-type-unknown", `with an unknown type "${option.type}"`);
    }
    if (option.autocomplete && !isSuggestible(option)) {
      return issue("autocomplete-type", `with autocomplete, which the type "${option.type}" does not support`);
    }
    if (option.autocomplete && option.choices) {
      return issue("autocomplete-choices", "with both choices and autocomplete");
    }
    if (option.required && optionalFound) {
      return issue("option-order", "which is required but follows an optional one");
    }
    const choices = "choices" in option && option.choices ? normalizeChoices<number | string>(option.choices) : [];
    if (choices.length > MAX_CHOICES) {
      return issue("choice-count", `with more than ${MAX_CHOICES} choices`);
    }
    for (const { name, nameLocalizations, value } of choices) {
      const choiceIssue = findTextIssue(
        issue("choice-name-invalid", `with a choice "${name}", whose name needs 1 to ${MAX_DESCRIPTION_LENGTH} characters`),
        name,
        nameLocalizations,
        isValidDescription,
      );
      if (choiceIssue) {
        return choiceIssue;
      }
      if (typeof value === "string" && value.length > MAX_CHOICE_VALUE_LENGTH) {
        return issue("choice-value-length", `with a choice "${name}", whose value exceeds ${MAX_CHOICE_VALUE_LENGTH} characters`);
      }
    }
    optionalFound ||= !option.required;
  }
  return undefined;
}

function isSuggestible({ type }: Option): boolean {
  return type === "string" || type === "integer" || type === "number";
}

/** Unlike slash commands, menus accept uppercase letters and spaces. */
function isValidMenuName(name: unknown): boolean {
  return typeof name === "string" && name.trim().length > 0 && name.length <= MAX_MENU_NAME_LENGTH;
}

/** Discord requires lowercase names, in alphabets which have a lowercase. */
function isValidName(name: string): boolean {
  return NAME_PATTERN.test(name) && name === name.toLowerCase();
}

function isValidDescription(description: unknown): boolean {
  return typeof description === "string" && description.length > 0 && description.length <= MAX_DESCRIPTION_LENGTH;
}
