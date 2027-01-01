import type { BaseContext } from "../../context";
import type { IncomingAutocomplete, IncomingCommand } from "../../interaction";
import type { ArcModel } from "../../model";
import type { RunnableCommand } from "../definition/command.type";
import type { Choices, CommandOptionType, OptionsList } from "../option/option.type";
import type {
  AutocompleteContext,
  CommandInteractionFields,
  CommandSurface,
  DeferReplyOptions,
  MessageCommandContext,
  ReplyResult,
  SlashCommandContext,
  UserCommandContext,
} from "./command_context.type";
import { error, ok } from "@arcscord/error";
import { runOperation } from "../../interaction/interaction_operation";
import { normalizeChoices } from "../option/option_parser";

const MAX_CHOICES = 25;

type CommonFields = Record<Exclude<keyof CommandInteractionFields<ArcModel, unknown>, "shard">, unknown>;

/** Context of any surface. */
export type AnyCommandContext<Model extends ArcModel>
  = MessageCommandContext<Model> | SlashCommandContext<Model> | UserCommandContext<Model>;

/** Creates the context given to middlewares, then to the command. */
export function createCommandContext<Model extends ArcModel>(
  origin: BaseContext<Model>,
  command: RunnableCommand<Model>,
  incoming: IncomingCommand<Model>,
  options: Record<string, unknown>,
): AnyCommandContext<Model> {
  const { responder } = incoming;
  const send = (operation: "editReply" | "followUp" | "reply") =>
    (message: object | string, extra?: object): Promise<ReplyResult> => {
      const payload = typeof message === "string" ? { ...extra, content: message } : message;
      return runOperation(operation, async () => {
        await responder[operation](payload);
        return true as const;
      });
    };

  const context = {
    ...createFields(origin, command, incoming),
    ...getSurfaceFields(incoming, options),
    additional: {},
    get deferred() {
      return responder.deferred;
    },
    get replied() {
      return responder.replied;
    },
    reply: send("reply"),
    editReply: send("editReply"),
    followUp: send("followUp"),
    deferReply: (deferOptions: DeferReplyOptions = {}) => runOperation("deferReply", async () => {
      await responder.deferReply(deferOptions);
      return true as const;
    }),
    fetchReply: () => runOperation("fetchReply", () => responder.fetchReply()),
  } satisfies Record<Exclude<keyof AnyCommandContext<ArcModel>, "shard">, unknown>;

  // The types of the options and of the model members are guaranteed by the parser and the adapter.
  return context as unknown as AnyCommandContext<Model>;
}

/** Creates the context given to an autocomplete handler. */
export function createAutocompleteContext<Model extends ArcModel>(
  origin: BaseContext<Model>,
  command: RunnableCommand<Model>,
  incoming: IncomingAutocomplete<Model>,
  options: OptionsList,
): AutocompleteContext<Model> {
  const context = {
    ...createFields(origin, command, incoming),
    ...incoming.focused,
    options: readFilledOptions(incoming, options),
    sendChoices: (choices: Choices<number | string>) => runOperation("sendChoices", async () => {
      const named = normalizeChoices(choices);
      if (named.length > MAX_CHOICES) {
        throw new RangeError(`Discord accepts up to ${MAX_CHOICES} choices, received ${named.length}`);
      }
      await incoming.sendChoices(named);
      return true as const;
    }),
  } satisfies Record<Exclude<keyof AutocompleteContext, "shard">, unknown>;

  return context as unknown as AutocompleteContext<Model>;
}

function createFields<Model extends ArcModel>(
  origin: BaseContext<Model>,
  command: RunnableCommand<Model>,
  incoming: IncomingAutocomplete<Model> | IncomingCommand<Model>,
): CommonFields {
  return {
    ...incoming.context,
    ...origin,
    command,
    interaction: incoming.interaction,
    user: incoming.user,
    guildId: incoming.guildId,
    channelId: incoming.channelId,
    locale: incoming.locale,
    ok: (value: string | true = true) => ok(value),
    error,
    inGuild: () => incoming.guildId !== null,
  };
}

function getSurfaceFields(incoming: IncomingCommand<any>, options: Record<string, unknown>): { type: CommandSurface; [target: string]: unknown } {
  switch (incoming.type) {
    case "slash":
      return { type: incoming.type, options };
    case "user":
      return { type: incoming.type, targetUser: incoming.targetUser, targetMember: incoming.targetMember };
    case "message":
      return { type: incoming.type, targetMessage: incoming.targetMessage };
  }
}

/** Discord can send a number as text in an autocomplete. */
function readFilledValue(value: unknown, type: CommandOptionType): unknown {
  if (type !== "integer" && type !== "number") {
    return value;
  }
  const number = typeof value === "string" && value.trim() ? Number(value) : value;
  return Number.isFinite(number) ? number : undefined;
}

/** Reads the other options without validation: the user is still typing. */
function readFilledOptions({ focused, readOption }: IncomingAutocomplete<any>, options: OptionsList): Record<string, unknown> {
  const values: Record<string, unknown> = {};
  for (const [name, { type }] of Object.entries(options)) {
    if (name === focused.name || !(type === "boolean" || type === "integer" || type === "number" || type === "string")) {
      continue;
    }
    const reading = readOption(name, type);
    const value = reading.status === "found" ? readFilledValue(reading.value, type) : undefined;
    if (value !== undefined) {
      values[name] = value;
    }
  }
  return values;
}
