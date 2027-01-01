import type { Result } from "@arcscord/error";
import type { BaseContext } from "../../context";
import type { ArcscordError } from "../../errors";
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

/**
 * Fields shared by every context. Created for each interaction, so they are
 * assigned one by one: spreading objects here is about nine times slower.
 */
class ContextFields implements CommonFields {
  readonly app: unknown;
  readonly client: unknown;
  readonly shard: unknown;
  readonly signal: unknown;
  readonly command: unknown;
  readonly interaction: unknown;
  readonly user: unknown;
  readonly guildId: string | null;
  readonly channelId: string;
  readonly locale: unknown;
  readonly error: typeof error = error;

  constructor(origin: BaseContext<any>, command: RunnableCommand<any>, incoming: IncomingAutocomplete<any> | IncomingCommand<any>) {
    Object.assign(this, incoming.context);
    this.app = origin.app;
    this.client = origin.client;
    this.shard = origin.shard;
    this.signal = origin.signal;
    this.command = command;
    this.interaction = incoming.interaction;
    this.user = incoming.user;
    this.guildId = incoming.guildId;
    this.channelId = incoming.channelId;
    this.locale = incoming.locale;
  }

  // Arrow functions, so that they can be taken out of the context.
  readonly ok = (value: string | true = true): Result<string | true, never> => ok(value);
  readonly inGuild = (): boolean => this.guildId !== null;
}

class CommandFields extends ContextFields implements Record<Exclude<keyof AnyCommandContext<ArcModel>, "shard">, unknown> {
  readonly type: CommandSurface;
  readonly additional: object = {};
  /** Runtime private: it can hold the interaction token. */
  readonly #responder: IncomingCommand<any>["responder"];

  constructor(origin: BaseContext<any>, command: RunnableCommand<any>, incoming: IncomingCommand<any>, options: Record<string, unknown>) {
    super(origin, command, incoming);
    this.type = incoming.type;
    this.#responder = incoming.responder;
    Object.assign(this, getSurfaceFields(incoming, options));
  }

  get deferred(): boolean {
    return this.#responder.deferred;
  }

  get replied(): boolean {
    return this.#responder.replied;
  }

  readonly reply = (message: object | string, extra?: object): Promise<ReplyResult> => this.send("reply", message, extra);
  readonly editReply = (message: object | string, extra?: object): Promise<ReplyResult> => this.send("editReply", message, extra);
  readonly followUp = (message: object | string, extra?: object): Promise<ReplyResult> => this.send("followUp", message, extra);

  readonly deferReply = (options: DeferReplyOptions = {}): Promise<ReplyResult> => runOperation("deferReply", async () => {
    await this.#responder.deferReply(options);
    return true as const;
  });

  readonly fetchReply = (): Promise<Result<unknown, ArcscordError>> =>
    runOperation("fetchReply", () => this.#responder.fetchReply());

  private send(operation: "editReply" | "followUp" | "reply", message: object | string, extra?: object): Promise<ReplyResult> {
    const payload = typeof message === "string" ? { ...extra, content: message } : message;
    return runOperation(operation, async () => {
      await this.#responder[operation](payload);
      return true as const;
    });
  }
}

/** Creates the context given to middlewares, then to the command. */
export function createCommandContext<Model extends ArcModel>(
  origin: BaseContext<Model>,
  command: RunnableCommand<Model>,
  incoming: IncomingCommand<Model>,
  options: Record<string, unknown>,
): AnyCommandContext<Model> {
  // The types of the options and of the model members are guaranteed by the parser and the adapter.
  return new CommandFields(origin, command, incoming, options) as unknown as AnyCommandContext<Model>;
}

/** Creates the context given to an autocomplete handler. */
export function createAutocompleteContext<Model extends ArcModel>(
  origin: BaseContext<Model>,
  command: RunnableCommand<Model>,
  incoming: IncomingAutocomplete<Model>,
  options: OptionsList,
): AutocompleteContext<Model> {
  const fields = {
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
  } satisfies Record<Exclude<keyof AutocompleteContext, keyof BaseContext | keyof CommonFields>, unknown>;

  return Object.assign(new ContextFields(origin, command, incoming), fields) as unknown as AutocompleteContext<Model>;
}

function getSurfaceFields(incoming: IncomingCommand<any>, options: Record<string, unknown>): Record<string, unknown> {
  switch (incoming.type) {
    case "slash":
      return { options };
    case "user":
      return { targetUser: incoming.targetUser, targetMember: incoming.targetMember };
    case "message":
      return { targetMessage: incoming.targetMessage };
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
