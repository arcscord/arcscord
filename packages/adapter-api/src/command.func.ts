import type { AnyCommand, CreateCommand } from "@arcscord/core";
import type { ApiModel } from "./model.type";
import { CommandMiddleware as CoreCommandMiddleware, createCommandFactory } from "@arcscord/core";

/** Any command accepted by an API App. */
export type ApiCommand = AnyCommand<ApiModel>;

/**
 * Creates a slash command.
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

/** Base class of command middlewares. */
export abstract class CommandMiddleware extends CoreCommandMiddleware<ApiModel> {}
