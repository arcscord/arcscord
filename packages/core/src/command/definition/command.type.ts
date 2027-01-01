import type { NonNullish, Result } from "@arcscord/error";
import type { ArcModel } from "../../model";
import type { MaybePromise } from "../../utils/util.type";
import type { AutocompleteContext } from "../context/command_context.type";
import type { CommandMiddleware } from "../context/command_middleware";
import type { OptionsList } from "../option/option.type";
import type { BaseCommandDefinition, SlashCommandDefinition, SlashParentDefinition, SubCommandDefinition } from "./command_definition.type";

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
  Context,
  Middlewares extends readonly CommandMiddleware<any>[],
> = {
  /**
   * Defers the reply before the middlewares run. Answer with `ctx.editReply()`.
   * @default false
   */
  defer?: DeferMode;
  /** Middlewares, run in order before the command. */
  use?: Middlewares;
  run: (ctx: Context) => MaybePromise<CommandRunReturn>;
};

type AutocompleteName<Options extends OptionsList> = {
  [Name in keyof Options]: Options[Name] extends { autocomplete: true } ? Name : never;
}[keyof Options];

type AutocompleteHandler<Model extends ArcModel, Options extends OptionsList, Name extends keyof Options>
  = (ctx: AutocompleteContext<Model, Options, Name>) => MaybePromise<CommandRunReturn>;

/** Requires one handler for each option with `autocomplete: true`, and no other. */
export type CommandAutocomplete<Model extends ArcModel, Options extends OptionsList>
  = string extends keyof Options
    // The names are unknown: they are checked when the command is loaded.
    ? { autocomplete?: { readonly [name: string]: AutocompleteHandler<Model, Options, string> } }
    : [AutocompleteName<Options>] extends [never]
        ? { autocomplete?: undefined }
        : { autocomplete: { readonly [Name in AutocompleteName<Options>]: AutocompleteHandler<Model, Options, Name> } };

/** Subcommands indexed by group name. */
export type SubCommandGroups<Model extends ArcModel = ArcModel> = {
  readonly [name: string]: Pick<SlashParentDefinition, "description" | "descriptionLocalizations" | "nameLocalizations"> & {
    subCommands: readonly AnySubCommand<Model>[];
  };
};

// Commands with different options have incompatible contexts.
type AnyBehavior<Model extends ArcModel> = {
  /** Model of the adapter which created the command, checked when it is loaded. */
  readonly modelId: Model["id"];
  readonly defer?: DeferMode;
  readonly use?: readonly CommandMiddleware<Model>[];
  readonly autocomplete?: { readonly [name: string]: (ctx: any) => MaybePromise<CommandRunReturn> };
  readonly run: (ctx: any) => MaybePromise<CommandRunReturn>;
};

/** Command available in the chat, and in menus when it has `user` or `message`. */
export type SlashCommand<
  Model extends ArcModel = ArcModel,
  Name extends string = string,
  Options extends OptionsList = OptionsList,
> = AnyBehavior<Model> & {
  readonly slash: SlashCommandDefinition<Name, Options>;
  readonly user?: BaseCommandDefinition;
  readonly message?: BaseCommandDefinition;
  readonly subCommands?: undefined;
  readonly subCommandGroups?: undefined;
};

/** Command only available in the menu of users, of messages, or both. */
export type MenuCommand<Model extends ArcModel = ArcModel> = AnyBehavior<Model> & {
  readonly slash?: undefined;
  readonly subCommands?: undefined;
  readonly subCommandGroups?: undefined;
} & (
  | { readonly user: BaseCommandDefinition; readonly message?: BaseCommandDefinition }
  | { readonly user?: undefined; readonly message: BaseCommandDefinition }
);

/** Slash command which only gathers subcommands. */
export type ParentCommand<Model extends ArcModel = ArcModel, Name extends string = string> = {
  readonly modelId: Model["id"];
  readonly slash: SlashParentDefinition<Name>;
  readonly subCommands?: readonly AnySubCommand<Model>[];
  readonly subCommandGroups?: SubCommandGroups<Model>;
  readonly user?: undefined;
  readonly message?: undefined;
  readonly run?: undefined;
};

/** Any command of one model, whatever its surfaces, options and middlewares. */
export type AnyCommand<Model extends ArcModel = ArcModel>
  = MenuCommand<Model> | ParentCommand<Model> | SlashCommand<Model>;

/** Commands and subcommands which have a `run` function. */
export type RunnableCommand<Model extends ArcModel = ArcModel>
  = AnySubCommand<Model> | MenuCommand<Model> | SlashCommand<Model>;

/** Subcommand created by the `createSubCommand` function of an adapter. */
export type SubCommand<
  Model extends ArcModel = ArcModel,
  Name extends string = string,
  Options extends OptionsList = OptionsList,
> = AnyBehavior<Model> & SubCommandDefinition<Name, Options>;

/** Any subcommand of one model. */
export type AnySubCommand<Model extends ArcModel = ArcModel> = SubCommand<Model>;
