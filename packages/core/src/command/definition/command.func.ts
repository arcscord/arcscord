import type { ArcModel } from "../../model";
import type { MessageCommandContext, SlashCommandContext, UserCommandContext } from "../context/command_context.type";
import type { CommandMiddleware } from "../context/command_middleware";
import type { OptionsList } from "../option/option.type";
import type {
  AnyCommand,
  AnySubCommand,
  CommandAutocomplete,
  CommandBehavior,
  MenuCommand,
  ParentCommand,
  SlashCommand,
  SubCommand,
  SubCommandGroups,
} from "./command.type";
import type {
  BaseCommandDefinition,
  SlashCommandDefinition,
  SlashParentDefinition,
  SubCommandDefinition,
} from "./command_definition.type";

type NoOptions = Record<never, never>;
type Menu = BaseCommandDefinition | undefined;

/** Contexts of the menus which are declared. */
type MenuContext<Model extends ArcModel, User, Message, Middlewares extends readonly CommandMiddleware<Model>[]>
  = | (User extends BaseCommandDefinition ? UserCommandContext<Model, Middlewares> : never)
    | (Message extends BaseCommandDefinition ? MessageCommandContext<Model, Middlewares> : never);

/** Signature of the `createCommand` function of an adapter. */
export type CreateCommand<Model extends ArcModel> = {
  // TypeScript details the error of the last overload, so the flat form comes last.
  <
    const User extends Menu = undefined,
    const Message extends Menu = undefined,
    const Middlewares extends readonly CommandMiddleware<Model>[] = [],
  >(
    command:
      & { user?: User; message?: Message; slash?: undefined; name?: undefined; autocomplete?: undefined }
      & ({ user: BaseCommandDefinition } | { message: BaseCommandDefinition })
      & CommandBehavior<MenuContext<Model, User, Message, Middlewares>, Middlewares>,
  ): MenuCommand<Model>;
  <
    const Name extends string,
    const Options extends OptionsList = NoOptions,
    const User extends Menu = undefined,
    const Message extends Menu = undefined,
    const Middlewares extends readonly CommandMiddleware<Model>[] = [],
  >(
    command:
      & { slash: SlashCommandDefinition<Name, Options>; user?: User; message?: Message; name?: undefined }
      & CommandBehavior<
        SlashCommandContext<Model, NoInfer<Options>, Middlewares> | MenuContext<Model, User, Message, Middlewares>,
        Middlewares
      >
      & CommandAutocomplete<Model, NoInfer<Options>>,
  ): SlashCommand<Model, Name, Options>;
  <const Name extends string>(
    command:
      & SlashParentDefinition<Name>
      & { slash?: undefined; user?: undefined; message?: undefined; options?: undefined; run?: undefined }
      & (
        | { subCommands: readonly AnySubCommand<Model>[]; subCommandGroups?: SubCommandGroups<Model> }
        | { subCommands?: undefined; subCommandGroups: SubCommandGroups<Model> }
      ),
  ): ParentCommand<Model, Name>;
  <
    const Name extends string,
    const Options extends OptionsList = NoOptions,
    const User extends Menu = undefined,
    const Message extends Menu = undefined,
    const Middlewares extends readonly CommandMiddleware<Model>[] = [],
  >(
    command:
      & SlashCommandDefinition<Name, Options>
      & { user?: User; message?: Message; slash?: undefined; subCommands?: undefined; subCommandGroups?: undefined }
      & CommandBehavior<
        SlashCommandContext<Model, NoInfer<Options>, Middlewares> | MenuContext<Model, User, Message, Middlewares>,
        Middlewares
      >
      & CommandAutocomplete<Model, NoInfer<Options>>,
  ): SlashCommand<Model, Name, Options>;
};

/** Signature of the `createSubCommand` function of an adapter. */
export type CreateSubCommand<Model extends ArcModel> = <
  const Name extends string,
  const Options extends OptionsList = NoOptions,
  const Middlewares extends readonly CommandMiddleware<Model>[] = [],
>(
  subCommand:
    & SubCommandDefinition<Name, Options>
    & CommandBehavior<SlashCommandContext<Model, NoInfer<Options>, Middlewares>, Middlewares>
    & CommandAutocomplete<Model, NoInfer<Options>>,
) => SubCommand<Model, Name, Options>;

type CommandInput = Partial<Omit<SlashCommand, "modelId"> & SlashCommandDefinition> & {
  subCommands?: readonly AnySubCommand[];
  subCommandGroups?: SubCommandGroups;
};

/** Creates the `createCommand` function of an adapter. */
export function createCommandFactory<Model extends ArcModel>(modelId: Model["id"]): CreateCommand<Model> {
  const createCommand = (input: CommandInput): AnyCommand => {
    const { autocomplete, defer, message, run, slash, subCommandGroups, subCommands, use, user, ...flat } = input;
    // The signature guarantees that these properties match one kind of command.
    return {
      modelId,
      slash: slash ?? (flat.name === undefined ? undefined : flat),
      user,
      message,
      subCommands,
      subCommandGroups,
      autocomplete,
      defer,
      use,
      run,
    } as AnyCommand;
  };
  return createCommand as CreateCommand<Model>;
}

/** Creates the `createSubCommand` function of an adapter. */
export function createSubCommandFactory<Model extends ArcModel>(modelId: Model["id"]): CreateSubCommand<Model> {
  const createSubCommand = (input: Omit<AnySubCommand, "modelId">): AnySubCommand => ({ ...input, modelId });
  return createSubCommand as CreateSubCommand<Model>;
}
