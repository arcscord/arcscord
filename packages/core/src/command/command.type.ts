import type { NonNullish, Result } from "@arcscord/error";
import type { ArcModel } from "../model";
import type { MaybePromise } from "../utils/util.type";
import type { SlashCommandContext } from "./command_context.type";
import type { SlashCommandDefinition } from "./command_definition.type";
import type { CommandMiddleware } from "./command_middleware";
import type { OptionsList } from "./option.type";

/** Normalized result of a command. */
export type CommandRunResult<Failure extends NonNullish = NonNullish> = Result<string | true, Failure>;

/** Values a command may return. Returning nothing is a success. */
export type CommandRunReturn<Failure extends NonNullish = NonNullish>
  = | void
    | string
    | true
    | CommandRunResult<Failure>;

/** `true` defers publicly, `"ephemeral"` only for the user who ran the command. */
export type DeferMode = boolean | "ephemeral";

/** What a command does, apart from its Discord definition. */
export type CommandBehavior<
  Model extends ArcModel,
  Options extends OptionsList,
  Middlewares extends readonly CommandMiddleware<Model>[],
> = {
  /**
   * Defers the reply before the middlewares run. Answer with `ctx.editReply()`.
   * @default false
   */
  defer?: DeferMode;
  /** Middlewares, run in order before the command. */
  use?: Middlewares;
  run: (ctx: SlashCommandContext<Model, Options, Middlewares>) => MaybePromise<CommandRunReturn>;
};

/** Command created by the `createCommand` function of an adapter. */
export type Command<
  Model extends ArcModel,
  Name extends string,
  Options extends OptionsList,
  Middlewares extends readonly CommandMiddleware<Model>[],
> = CommandBehavior<Model, Options, Middlewares> & {
  /** Model of the adapter which created the command, checked when it is loaded. */
  readonly modelId: Model["id"];
  readonly slash: SlashCommandDefinition<Name, Options>;
};

/** Any command of one model, whatever its options and middlewares. */
export type AnyCommand<Model extends ArcModel = ArcModel> = {
  readonly modelId: Model["id"];
  readonly slash: SlashCommandDefinition;
  readonly defer?: DeferMode;
  readonly use?: readonly CommandMiddleware<Model>[];
  // Commands with different options have incompatible contexts.
  readonly run: (ctx: any) => MaybePromise<CommandRunReturn>;
};
