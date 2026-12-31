import type { ArcModel } from "../model";
import type { AnyCommand, SlashCommand } from "./command.type";
import type { OptionsList } from "./option.type";
import { ArcscordError } from "../errors";
import { commandOptionTypes } from "./command.enum";
import { normalizeChoices } from "./option_parser";

const NAME_PATTERN = /^[-_'\p{L}\p{N}\p{sc=Deva}\p{sc=Thai}]{1,32}$/u;
const MAX_OPTIONS = 25;
const MAX_CHOICES = 25;
const MAX_DESCRIPTION_LENGTH = 100;

type CommandIssue = { rule: string; message: string; optionName?: string };

/** Returns the first problem which would prevent a command from working. */
export function validateCommand(command: AnyCommand<any>, modelId: string): ArcscordError<"COMMAND_VALIDATION_FAILED"> | undefined {
  const issue = findIssue(command, modelId);
  return issue && createValidationError(getCommandName(command), issue);
}

export function getCommandName({ message, slash, user }: AnyCommand<any>): string | undefined {
  return (slash ?? user ?? message)?.name;
}

export function createValidationError(
  commandName: string | undefined,
  { message, ...issue }: CommandIssue,
): ArcscordError<"COMMAND_VALIDATION_FAILED"> {
  return new ArcscordError({
    code: "COMMAND_VALIDATION_FAILED",
    message: `Command "${commandName}" ${message}`,
    metadata: { commandName, ...issue },
  });
}

function findIssue(command: AnyCommand<any>, modelId: string): CommandIssue | undefined {
  const { modelId: commandModelId } = command;
  if (commandModelId !== modelId) {
    return { rule: "model-mismatch", message: `was created for the "${commandModelId}" model instead of "${modelId}"` };
  }
  if (!isRunnable(command)) {
    return { rule: "surface-unsupported", message: "uses a menu or subcommands, which are not supported yet" };
  }
  const { slash, use } = command;
  if (!isValidName(slash.name)) {
    return { rule: "command-name-invalid", message: "has an invalid name" };
  }
  if (!isValidDescription(slash.description)) {
    return { rule: "command-description-invalid", message: `needs a description of 1 to ${MAX_DESCRIPTION_LENGTH} characters` };
  }

  const middlewares = new Set<string>();
  for (const { name } of use ?? []) {
    if (!name || middlewares.has(name)) {
      return { rule: "middleware-name-unique", message: `needs a unique, non-empty name for each middleware, received "${name}"` };
    }
    middlewares.add(name);
  }

  return findOptionIssue(slash.options ?? {});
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

    if (!isValidName(optionName)) {
      return issue("option-name-invalid", "with an invalid name");
    }
    if (!Object.hasOwn(commandOptionTypes, option.type)) {
      return issue("option-type-unknown", `with an unknown type "${option.type}"`);
    }
    if (!isValidDescription(option.description)) {
      return issue("option-description-invalid", `which needs a description of 1 to ${MAX_DESCRIPTION_LENGTH} characters`);
    }
    if (option.autocomplete) {
      return issue("autocomplete-unsupported", "with autocomplete, which is not supported yet");
    }
    if (option.required && optionalFound) {
      return issue("option-order", "which is required but follows an optional one");
    }
    if ("choices" in option && option.choices && normalizeChoices<number | string>(option.choices).length > MAX_CHOICES) {
      return issue("choice-count", `with more than ${MAX_CHOICES} choices`);
    }
    optionalFound ||= !option.required;
  }
  return undefined;
}

/** Whether the command only has the surface which the manager can run. */
export function isRunnable<Model extends ArcModel>(command: AnyCommand<Model>): command is SlashCommand<Model> {
  return command.slash !== undefined && command.run !== undefined && !command.user && !command.message;
}

/** Discord requires lowercase names, in alphabets which have a lowercase. */
function isValidName(name: string): boolean {
  return NAME_PATTERN.test(name) && name === name.toLowerCase();
}

function isValidDescription(description: unknown): boolean {
  return typeof description === "string" && description.length > 0 && description.length <= MAX_DESCRIPTION_LENGTH;
}
