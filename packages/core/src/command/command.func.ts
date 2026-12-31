import type { ArcModel } from "../model";
import type { AnyCommand, Command, CommandBehavior } from "./command.type";
import type { SlashCommandDefinition } from "./command_definition.type";
import type { CommandMiddleware } from "./command_middleware";
import type { OptionsList } from "./option.type";

type NoOptions = Record<never, never>;

/** Signature of the `createCommand` function of an adapter. */
export type CreateCommand<Model extends ArcModel> = {
  // The flat form comes first, so that its errors are reported first.
  <
    const Name extends string,
    const Options extends OptionsList = NoOptions,
    const Middlewares extends readonly CommandMiddleware<Model>[] = [],
  >(
    command:
      & SlashCommandDefinition<Name, Options>
      & CommandBehavior<Model, NoInfer<Options>, Middlewares>
      & { slash?: never },
  ): Command<Model, Name, Options, Middlewares>;
  <
    const Name extends string,
    const Options extends OptionsList = NoOptions,
    const Middlewares extends readonly CommandMiddleware<Model>[] = [],
  >(
    command:
      & { slash: SlashCommandDefinition<Name, Options>; name?: never }
      & CommandBehavior<Model, NoInfer<Options>, Middlewares>,
  ): Command<Model, Name, Options, Middlewares>;
};

type CommandInput = Omit<AnyCommand, "modelId" | "slash">
  & (SlashCommandDefinition & { slash?: undefined } | { slash: SlashCommandDefinition });

/** Creates the `createCommand` function of an adapter. */
export function createCommandFactory<Model extends ArcModel>(modelId: Model["id"]): CreateCommand<Model> {
  const createCommand = ({ defer, run, use, ...definition }: CommandInput): AnyCommand => ({
    modelId,
    slash: definition.slash ?? definition as SlashCommandDefinition,
    defer,
    use,
    run,
  });
  return createCommand as CreateCommand<Model>;
}
