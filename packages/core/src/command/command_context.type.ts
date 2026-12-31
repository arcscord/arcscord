import type { NonNullish, Result } from "@arcscord/error";
import type { LocaleString, MessageFlags } from "discord-api-types/v10";
import type { BaseContext } from "../context";
import type { ArcscordError } from "../errors";
import type { ArcModel } from "../model";
import type { AnyCommand, AnySubCommand } from "./command.type";
import type { CommandMiddleware, NextCommandMiddleware } from "./command_middleware";
import type { Choices, OptionsList, OptionValues } from "./option.type";

/** Outcome of an operation on the interaction. */
export type ReplyResult<Value = true> = Result<Value, ArcscordError<"INTERACTION_OPERATION_FAILED">>;

export type DeferReplyOptions = {
  flags?: MessageFlags.Ephemeral;
};

/** Values given to `next()` by each middleware, indexed by middleware name. */
export type MiddlewareValues<Middlewares extends readonly CommandMiddleware<any>[]> = {
  readonly [Middleware in Middlewares[number] as Middleware["name"]]:
  Extract<Awaited<ReturnType<Middleware["run"]>>, NextCommandMiddleware<NonNullish>>["value"];
};

/** Way to run a command: typed in the chat, or picked in the menu of a user or a message. */
export type CommandSurface = "message" | "slash" | "user";

/** Part common to the contexts of commands and of autocomplete. */
// Only an interface can narrow `this` in `inGuild()`.
// eslint-disable-next-line ts/consistent-type-definitions
export interface CommandInteractionFields<Model extends ArcModel, Interaction> extends BaseContext<Model> {
  /** Command or subcommand being run. */
  readonly command: AnyCommand<Model> | AnySubCommand<Model>;
  /** Interaction as provided by the adapter. */
  readonly interaction: Interaction;
  /** User who ran the command. */
  readonly user: Model["entities"]["user"];
  readonly guildId: string | null;
  readonly channelId: string;
  /** Language of the user, as sent by Discord. */
  readonly locale: LocaleString;

  /** Creates a success result. */
  ok: (value?: string | true) => Result<string | true, never>;
  /** Creates a failure result. */
  error: <Failure extends NonNullish>(failure: Failure) => Result<never, Failure>;
  /** Whether the command was used in a server. */
  inGuild: () => this is this & { readonly guildId: string } & Model["command"]["guildContext"];
}

/** Part of a command context which does not depend on the adapter. */
// eslint-disable-next-line ts/consistent-type-definitions
export interface CommandContextFields<
  Model extends ArcModel,
  Surface extends CommandSurface = CommandSurface,
> extends CommandInteractionFields<Model, Model["command"]["interactions"][Surface]> {
  readonly type: Surface;
  /** Whether the reply was deferred. */
  readonly deferred: boolean;
  /** Whether the interaction already has a reply. */
  readonly replied: boolean;

  reply: Reply<Model["command"]["reply"]>;
  /** Edits the first reply, or sends it when the interaction was deferred. */
  editReply: Reply<Model["command"]["editReply"]>;
  /** Sends another message once the interaction has a reply. */
  followUp: Reply<Model["command"]["reply"]>;
  deferReply: (options?: DeferReplyOptions) => Promise<ReplyResult>;
  /** Fetches the first reply. */
  fetchReply: () => Promise<ReplyResult<Model["entities"]["message"]>>;
}

type Reply<Message> = {
  (message: string, options?: Omit<Message, "content">): Promise<ReplyResult>;
  (message: Message): Promise<ReplyResult>;
};

/** Context received by middlewares, before their values are known. */
export type CommandContextBase<
  Model extends ArcModel = ArcModel,
  Surface extends CommandSurface = CommandSurface,
> = CommandContextFields<Model, Surface> & Model["command"]["context"];

type AnyMiddlewares<Model extends ArcModel> = readonly CommandMiddleware<Model>[];

type WithMiddlewareValues<Middlewares extends readonly CommandMiddleware<any>[]> = {
  /** Values provided by the middlewares. */
  readonly additional: MiddlewareValues<Middlewares>;
};

/** Context received by a slash command or a subcommand. */
export type SlashCommandContext<
  Model extends ArcModel = ArcModel,
  Options extends OptionsList = OptionsList,
  Middlewares extends AnyMiddlewares<Model> = AnyMiddlewares<Model>,
> = CommandContextBase<Model, "slash"> & WithMiddlewareValues<Middlewares> & {
  readonly options: OptionValues<Model, Options>;
};

/** Context received by a command picked in the menu of a user. */
export type UserCommandContext<
  Model extends ArcModel = ArcModel,
  Middlewares extends AnyMiddlewares<Model> = AnyMiddlewares<Model>,
> = CommandContextBase<Model, "user"> & WithMiddlewareValues<Middlewares> & {
  readonly targetUser: Model["entities"]["user"];
  /** `null` when the user is not a member of the server, or in a private message. */
  readonly targetMember: Model["entities"]["member"] | null;
};

/** Context received by a command picked in the menu of a message. */
export type MessageCommandContext<
  Model extends ArcModel = ArcModel,
  Middlewares extends AnyMiddlewares<Model> = AnyMiddlewares<Model>,
> = CommandContextBase<Model, "message"> & WithMiddlewareValues<Middlewares> & {
  readonly targetMessage: Model["entities"]["message"];
};

type TypedValue<Type> = Type extends "string" ? string : Type extends "boolean" ? boolean : number;

/** Context received by the autocomplete handler of an option. It cannot reply. */
export type AutocompleteContext<
  Model extends ArcModel = ArcModel,
  Options extends OptionsList = OptionsList,
  Name extends keyof Options = keyof Options,
> = CommandInteractionFields<Model, Model["command"]["interactions"]["autocomplete"]> & Model["command"]["context"] & {
  /** Option being filled. */
  readonly name: Name;
  /** Text typed so far, even for a numeric option. */
  readonly value: string;
  /**
   * Other options already filled, not validated yet. Users, roles, channels
   * and attachments are left out.
   */
  readonly options: {
    readonly [Other in Exclude<keyof Options, Name> as Options[Other]["type"] extends "boolean" | "integer" | "number" | "string" ? Other : never]?:
    TypedValue<Options[Other]["type"]>;
  };
  /** Suggests up to 25 choices. */
  sendChoices: (choices: Choices<Options[Name]["type"] extends "string" ? string : number>) => Promise<ReplyResult>;
};
