import type {
  AnyCommand,
  AnySubCommand,
  CommandErrorMessage as CoreCommandErrorMessage,
  CommandExecutionHandler as CoreCommandExecutionHandler,
  CreateCommand,
  CreateSubCommand,
} from "@arcscord/core";
import type { ApiModel } from "./model.type";
import { CommandMiddleware as CoreCommandMiddleware, createCommandFactory, createSubCommandFactory } from "@arcscord/core";

/** Any command accepted by an API App. */
export type ApiCommand = AnyCommand<ApiModel>;

/** Any subcommand accepted by `createCommand`. */
export type ApiSubCommand = AnySubCommand<ApiModel>;

/**
 * Creates a slash command. Add `user` or `message` to also show it in their
 * menu, or `subCommands` to split it.
 *
 * @example
 * ```ts
 * createCommand({
 *   name: "ping",
 *   description: "Get a pong",
 *   run: ctx => ctx.reply("Pong"),
 * });
 * ```
 */
export const createCommand: CreateCommand<ApiModel> = createCommandFactory<ApiModel>("api");

/**
 * Creates a subcommand, to be listed in a command.
 *
 * @example
 * ```ts
 * createCommand({
 *   name: "mod",
 *   description: "Moderation",
 *   subCommands: [createSubCommand({ name: "ban", description: "Ban a user", run })],
 * });
 * ```
 */
export const createSubCommand: CreateSubCommand<ApiModel> = createSubCommandFactory<ApiModel>("api");

/** Runs around every command of an App. See `executionHandlers`. */
export type CommandExecutionHandler = CoreCommandExecutionHandler<ApiModel>;

/** Creates the message sent when a command fails. See `errorMessage`. */
export type CommandErrorMessage = CoreCommandErrorMessage<ApiModel>;

/** Base class of command middlewares. */
export abstract class CommandMiddleware extends CoreCommandMiddleware<ApiModel> {}
