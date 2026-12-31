import type { NonNullish, Result } from "@arcscord/error";
import type { LocaleString, MessageFlags } from "discord-api-types/v10";
import type { BaseContext } from "../context";
import type { ArcscordError } from "../errors";
import type { ArcModel } from "../model";
import type { AnyCommand } from "./command.type";
import type { CommandMiddleware, NextCommandMiddleware } from "./command_middleware";
import type { OptionsList, OptionValues } from "./option.type";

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

/** Part of a command context which does not depend on the adapter. */
// Only an interface can narrow `this` in `inGuild()`.
// eslint-disable-next-line ts/consistent-type-definitions
export interface CommandContextFields<Model extends ArcModel> extends BaseContext<Model> {
  readonly command: AnyCommand<Model>;
  /** Interaction as provided by the adapter. */
  readonly interaction: Model["command"]["interaction"];
  /** User who ran the command. */
  readonly user: Model["entities"]["user"];
  readonly guildId: string | null;
  readonly channelId: string;
  /** Language of the user, as sent by Discord. */
  readonly locale: LocaleString;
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

  /** Creates a success result. */
  ok: (value?: string | true) => Result<string | true, never>;
  /** Creates a failure result. */
  error: <Failure extends NonNullish>(failure: Failure) => Result<never, Failure>;
  /** Whether the command was used in a server. */
  inGuild: () => this is this & { readonly guildId: string } & Model["command"]["guildContext"];
}

type Reply<Message> = {
  (message: string, options?: Omit<Message, "content">): Promise<ReplyResult>;
  (message: Message): Promise<ReplyResult>;
};

/** Context received by middlewares, before their values are known. */
export type CommandContextBase<Model extends ArcModel = ArcModel>
  = CommandContextFields<Model> & Model["command"]["context"];

/** Context received by a slash command. */
export type SlashCommandContext<
  Model extends ArcModel = ArcModel,
  Options extends OptionsList = OptionsList,
  Middlewares extends readonly CommandMiddleware<Model>[] = readonly CommandMiddleware<Model>[],
> = CommandContextBase<Model> & {
  readonly type: "slash";
  readonly options: OptionValues<Model, Options>;
  /** Values provided by the middlewares. */
  readonly additional: MiddlewareValues<Middlewares>;
};
