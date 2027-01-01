import type { Locale } from "discord-api-types/v10";
import type { BaseContext } from "../../context";
import type { ExecutionControls, ExecutionExit, ExecutionHandler, ExecutionOutcome } from "../../execution";
import type { ArcModel } from "../../model";
import type { MaybePromise } from "../../utils/util.type";
import type { AnyCommandContext } from "../context/command_context";
import type { CommandSurface } from "../context/command_context.type";
import type { RunnableCommand } from "../definition/command.type";

/** Command being executed, even when it is unknown or has invalid options. */
export type CommandExecutionInfos<Model extends ArcModel = ArcModel> = BaseContext<Model> & {
  /** Name as typed by the user, such as `mod config set`. */
  readonly commandName: string;
  readonly type: CommandSurface;
  readonly interactionId: string;
  /** Holds the token of the interaction, so it must not be logged. */
  readonly interaction: Model["command"]["interactions"][CommandSurface];
  readonly user: Model["entities"]["user"];
  readonly userId: string;
  readonly guildId: string | null;
  readonly channelId: string;
  /** Language of the user, as sent by Discord. */
  readonly locale: `${Locale}`;
  /** Absent when no command matches. */
  readonly command: RunnableCommand<Model> | undefined;
  /** Absent when no command matches, or when its options are invalid. */
  readonly context: AnyCommandContext<Model> | undefined;
};

/** Value of a successful command. */
type CommandValue = string | true;

/** What an execution handler receives. */
export type CommandExecution<Model extends ArcModel = ArcModel> = CommandExecutionInfos<Model> & ExecutionControls<CommandValue>;

/** Outcome of a command, as returned by `next()`. */
export type CommandOutcome = ExecutionOutcome<CommandValue>;

/**
 * Runs around the middlewares and the `run()` of every command, in the order
 * of `executionHandlers`. An unknown command or invalid options give a failure.
 *
 * @example
 * ```ts
 * const metrics: CommandExecutionHandler = async (execution, next) => {
 *   const outcome = await next();
 *   record(execution.commandName, outcome.durationMs);
 *   return outcome;
 * };
 * ```
 */
export type CommandExecutionHandler<Model extends ArcModel = ArcModel> = ExecutionHandler<CommandExecution<Model>, CommandValue>;

/** Command which failed. */
export type CommandErrorInfos<Model extends ArcModel = ArcModel> = CommandExecutionInfos<Model> & {
  readonly exit: Exclude<ExecutionExit<CommandValue>, { status: "success" }>;
  /** ID of the failure in the logs. */
  readonly incidentId: string;
};

/**
 * Creates the message sent when a command fails. It is ephemeral unless it has
 * its own `flags`. Returning `false` sends nothing.
 */
export type CommandErrorMessage<Model extends ArcModel = ArcModel>
  = (infos: CommandErrorInfos<Model>) => MaybePromise<Model["command"]["reply"] | string | false>;
