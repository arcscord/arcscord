import type { AnyCommand, CreateCommand } from "@arcscord/core";
import type { DiscordJsModel } from "./model.type";
import { CommandMiddleware as CoreCommandMiddleware, createCommandFactory } from "@arcscord/core";

/** Any command accepted by a Discord.js App. */
export type DiscordJsCommand = AnyCommand<DiscordJsModel>;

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
export const createCommand: CreateCommand<DiscordJsModel> = createCommandFactory<DiscordJsModel>("discordjs");

/** Base class of command middlewares. */
export abstract class CommandMiddleware extends CoreCommandMiddleware<DiscordJsModel> {}
