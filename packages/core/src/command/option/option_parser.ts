import type { Result } from "@arcscord/error";
import type { ArcscordErrorMetadata } from "../../errors";
import type { IncomingSlashCommand } from "../../interaction";
import type { Choices, NamedChoice, Option, OptionsList } from "./option.type";
import { error, ok } from "@arcscord/error";
import { ArcscordError } from "../../errors";
import { guildChannelTypes } from "../definition/command.enum";

type OptionFailure = ArcscordErrorMetadata["COMMAND_OPTION_PARSING_FAILED"]["reason"];

const failureMessages: Record<OptionFailure, string> = {
  "channel-type": "is a channel of another type",
  "invalid-choice": "is not one of the choices",
  "out-of-range": "is out of range",
  "required": "is required but was not provided",
  "type-mismatch": "does not have the expected type",
  "unresolved-entity": "could not be resolved from the data sent by Discord",
};

/** Reads and validates every option of a command, without any request. */
export function parseOptions(
  commandName: string,
  incoming: Pick<IncomingSlashCommand, "readOption">,
  options: OptionsList,
): Result<Record<string, unknown>, ArcscordError<"COMMAND_OPTION_PARSING_FAILED">> {
  const values: Record<string, unknown> = {};

  for (const [name, option] of Object.entries(options)) {
    const [failure, value] = parseOption(incoming, name, option);
    if (failure !== null) {
      // The value comes from a user, so it stays out of the error.
      return error(new ArcscordError({
        code: "COMMAND_OPTION_PARSING_FAILED",
        message: `Option "${name}" of command "${commandName}" ${failureMessages[failure]}`,
        metadata: { commandName, optionName: name, optionType: option.type, reason: failure },
      }));
    }
    values[name] = value;
  }

  return ok(values);
}

function parseOption(
  incoming: Pick<IncomingSlashCommand, "readOption">,
  name: string,
  option: Option,
): Result<unknown, OptionFailure> {
  const reading = incoming.readOption(name, option.type);
  switch (reading.status) {
    case "missing":
      return option.required ? error<OptionFailure>("required") : ok(undefined);
    case "type-mismatch":
      return error<OptionFailure>("type-mismatch");
    case "unresolved":
      return error<OptionFailure>("unresolved-entity");
  }

  const failure = checkValue(option, reading.value, reading.channelType);
  return failure ? error(failure) : ok(reading.value);
}

function checkValue(option: Option, value: unknown, channelType: number | undefined): OptionFailure | undefined {
  switch (option.type) {
    case "string":
      if (typeof value !== "string") {
        return "type-mismatch";
      }
      return checkRange(value.length, option.min_length, option.max_length) ?? checkChoice(value, option.choices);
    case "integer":
    case "number":
      if (typeof value !== "number" || !Number.isFinite(value) || (option.type === "integer" && !Number.isSafeInteger(value))) {
        return "type-mismatch";
      }
      return checkRange(value, option.min_value, option.max_value) ?? checkChoice(value, option.choices);
    case "boolean":
      return typeof value === "boolean" ? undefined : "type-mismatch";
    case "channel":
      return option.channel_types && !option.channel_types.some(type => guildChannelTypes[type] === channelType)
        ? "channel-type"
        : undefined;
    default:
      return undefined;
  }
}

function checkRange(value: number, minimum = -Infinity, maximum = Infinity): OptionFailure | undefined {
  return value < minimum || value > maximum ? "out-of-range" : undefined;
}

function checkChoice<Value extends number | string>(value: Value, choices: Choices<Value> | undefined): OptionFailure | undefined {
  return choices && !normalizeChoices(choices).some(choice => choice.value === value) ? "invalid-choice" : undefined;
}

/** Converts every form of choices to a list of named values. */
export function normalizeChoices<Value extends number | string>(
  choices: Choices<Value>,
): NamedChoice<Value>[] {
  if (isChoiceList(choices)) {
    return choices.map(choice => typeof choice === "object" ? choice : { name: String(choice), value: choice });
  }
  return Object.entries(choices).map(([name, value]) => ({ name, value }));
}

function isChoiceList<Value extends number | string>(
  choices: Choices<Value>,
): choices is Extract<Choices<Value>, readonly unknown[]> {
  return Array.isArray(choices);
}
