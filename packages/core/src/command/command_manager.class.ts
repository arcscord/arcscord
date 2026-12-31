import type { Result } from "@arcscord/error";
import type { BaseContext } from "../context";
import type { ExecutionExit } from "../execution/execution_exit";
import type { IncomingCommand, InteractionAdapter } from "../interaction";
import type { LoggerInterface } from "../logger";
import type { ArcModel } from "../model";
import type { AnyCommand, SlashCommand } from "./command.type";
import type { SlashCommandContext } from "./command_context.type";
import { randomUUID } from "node:crypto";
import { error, ok } from "@arcscord/error";
import { MessageFlags } from "discord-api-types/v10";
import { ArcscordError } from "../errors";
import { normalizeHandlerReturn } from "../execution/execution_exit";
import { runOperation } from "../interaction/interaction_operation";
import { createCommandContext } from "./command_context";
import { createValidationError, isRunnable, validateCommand } from "./command_validation";
import { parseOptions } from "./option_parser";

/** `cancelled` when a middleware stopped the command normally. */
type CommandOutcome = ExecutionExit<unknown> | { status: "cancelled" };

type CommandManagerOptions<Model extends ArcModel> = {
  adapter: InteractionAdapter<Model>;
  logger: LoggerInterface;
  modelId: Model["id"];
};

/** Stores the commands of an App and runs them. */
export class CommandManager<Model extends ArcModel = ArcModel> {
  private readonly adapter: InteractionAdapter<Model>;
  private readonly logger: LoggerInterface;
  private readonly modelId: Model["id"];
  private readonly commands = new Map<string, SlashCommand<Model>>();

  constructor(options: CommandManagerOptions<Model>) {
    this.adapter = options.adapter;
    this.logger = options.logger;
    this.modelId = options.modelId;
  }

  /** Adds every command, or none of them when one is invalid. */
  load(commands: readonly AnyCommand<Model>[]): Result<true, ArcscordError<"COMMAND_VALIDATION_FAILED">> {
    const added = new Map<string, SlashCommand<Model>>();
    for (const command of commands) {
      const invalid = validateCommand(command, this.modelId);
      if (invalid) {
        return error(invalid);
      }
      if (!isRunnable(command)) {
        continue;
      }
      const { name } = command.slash;
      if (this.commands.has(name) || added.has(name)) {
        return error(createValidationError(name, { rule: "command-name-unique", message: "is already loaded" }));
      }
      added.set(name, command);
    }

    for (const [name, command] of added) {
      this.commands.set(name, command);
    }
    return ok(true);
  }

  /**
   * Runs the command of an event. Its failures are logged and answered here, so
   * that a queue never delivers again an interaction which already started.
   *
   * @returns `false` when the event is not a command.
   */
  async handle(origin: BaseContext<Model>, event: Model["event"]): Promise<boolean> {
    const incoming = this.adapter.readCommand(event, origin.client);
    if (!incoming) {
      return false;
    }

    const startedAt = Date.now();
    const meta = {
      command: incoming.name,
      client: origin.client.name,
      interactionId: incoming.interactionId,
      guildId: incoming.guildId,
      userId: incoming.userId,
    };

    const command = this.commands.get(incoming.name);
    if (!command) {
      await this.reportFailure(incoming, meta, new ArcscordError({
        code: "COMMAND_NOT_FOUND",
        message: `No command named "${incoming.name}" is loaded`,
        metadata: { commandName: incoming.name },
      }));
      return true;
    }

    const [optionsError, options] = parseOptions(incoming, command.slash.options ?? {});
    if (optionsError !== null) {
      await this.reportFailure(incoming, meta, optionsError);
      return true;
    }

    const context = createCommandContext(origin, command, incoming, options);
    if (command.defer) {
      const [deferError] = await context.deferReply(command.defer === "ephemeral" ? { flags: MessageFlags.Ephemeral } : {});
      if (deferError !== null) {
        // Discord may have accepted it, so no other answer is attempted.
        this.logger.logError(deferError, meta);
        return true;
      }
    }

    const outcome = await runCommand(command, context);
    const timedMeta = { ...meta, durationMs: Date.now() - startedAt };
    switch (outcome.status) {
      case "failure":
        await this.reportFailure(incoming, timedMeta, outcome.failure);
        break;
      case "defect":
        await this.reportFailure(incoming, timedMeta, outcome.defect);
        break;
      default:
        this.logger.debug(`command ${outcome.status}`, timedMeta);
    }
    return true;
  }

  /** Logs a failure and tells the user, with an ID to find it in the logs. */
  private async reportFailure(incoming: IncomingCommand<Model>, meta: Record<string, unknown>, failure: unknown): Promise<void> {
    const incidentId = randomUUID();
    this.logger.logError(failure, { ...meta, incidentId });

    const { responder } = incoming;
    const content = `An internal error occurred. Error ID: ${incidentId}. Please contact the bot owner if the error recurs.`;
    const [replyError] = await sendFailure();
    if (replyError !== null) {
      this.logger.logError(replyError, { ...meta, incidentId });
    }

    function sendFailure(): Promise<Result<unknown, ArcscordError>> {
      const message = { content, flags: MessageFlags.Ephemeral };
      if (responder.replied) {
        return runOperation<unknown>("followUp", () => responder.followUp(message));
      }
      return responder.deferred
        ? runOperation<unknown>("editReply", () => responder.editReply({ content }))
        : runOperation<unknown>("reply", () => responder.reply(message));
    }
  }
}

async function runCommand<Model extends ArcModel>(
  command: SlashCommand<Model>,
  context: SlashCommandContext<Model>,
): Promise<CommandOutcome> {
  try {
    const additional: Record<string, unknown> = {};
    for (const middleware of command.use ?? []) {
      const result = await middleware.run(context);
      if (result.status === "failure") {
        return { status: "failure", failure: await result.failure };
      }
      if (result.status === "cancel") {
        const exit = normalizeHandlerReturn(await result.result);
        return exit.status === "success" ? { status: "cancelled" } : exit;
      }
      additional[middleware.name] = result.value;
    }

    return normalizeHandlerReturn(await command.run(Object.assign(context, { additional })));
  }
  catch (defect) {
    return { status: "defect", defect };
  }
}
