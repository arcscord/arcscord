import type { Result } from "@arcscord/error";
import type { BaseContext } from "../context";
import type { ExecutionExit } from "../execution/execution_exit";
import type { IncomingAutocomplete, IncomingCommand, InteractionAdapter } from "../interaction";
import type { LoggerInterface } from "../logger";
import type { ArcModel } from "../model";
import type { AnyCommand, RunnableCommand } from "./command.type";
import type { AnyCommandContext } from "./command_context";
import type { CommandSurface } from "./command_context.type";
import type { OptionsList } from "./option.type";
import { randomUUID } from "node:crypto";
import { error, ok } from "@arcscord/error";
import { MessageFlags } from "discord-api-types/v10";
import { ArcscordError } from "../errors";
import { normalizeHandlerReturn } from "../execution/execution_exit";
import { runOperation } from "../interaction/interaction_operation";
import { createAutocompleteContext, createCommandContext } from "./command_context";
import { createValidationError, isParentCommand, validateCommand } from "./command_validation";
import { parseOptions } from "./option_parser";

/** `cancelled` when a middleware stopped the command normally. */
type CommandOutcome = ExecutionExit<unknown> | { status: "cancelled" };

type CommandManagerOptions<Model extends ArcModel> = {
  adapter: InteractionAdapter<Model>;
  logger: LoggerInterface;
  modelId: Model["id"];
};

/** Added to every log of an interaction. */
type CommandMeta = { command: string } & Record<string, unknown>;

/** Command found for an interaction. */
type ResolvedCommand<Model extends ArcModel> = {
  command: RunnableCommand<Model>;
  options: OptionsList;
};

/** Stores the commands of an App and runs them. */
export class CommandManager<Model extends ArcModel = ArcModel> {
  private readonly adapter: InteractionAdapter<Model>;
  private readonly logger: LoggerInterface;
  private readonly modelId: Model["id"];
  /** Indexed by surface and name, since each surface has its own names. */
  private readonly commands = new Map<string, AnyCommand<Model>>();

  constructor(options: CommandManagerOptions<Model>) {
    this.adapter = options.adapter;
    this.logger = options.logger;
    this.modelId = options.modelId;
  }

  /** Adds every command, or none of them when one is invalid. */
  load(commands: readonly AnyCommand<Model>[]): Result<true, ArcscordError<"COMMAND_VALIDATION_FAILED">> {
    const added = new Map<string, AnyCommand<Model>>();
    for (const command of commands) {
      const invalid = validateCommand(command, this.modelId);
      if (invalid) {
        return error(invalid);
      }
      for (const surface of ["slash", "user", "message"] as const) {
        const name = command[surface]?.name;
        if (name === undefined) {
          continue;
        }
        const key = getKey(surface, name);
        if (this.commands.has(key) || added.has(key)) {
          return error(createValidationError(name, { rule: "command-name-unique", message: `is already loaded as a ${surface} command` }));
        }
        added.set(key, command);
      }
    }

    for (const [key, command] of added) {
      this.commands.set(key, command);
    }
    return ok(true);
  }

  /**
   * Runs the command of an event. Its failures are logged and answered here, so
   * that a queue never delivers again an interaction which already started.
   *
   * @returns `false` when the event is not about a command.
   */
  async handle(origin: BaseContext<Model>, event: Model["event"]): Promise<boolean> {
    const incoming = this.adapter.readInteraction(event, origin.client);
    if (!incoming) {
      return false;
    }

    const name = getFullName(incoming);
    const meta = {
      command: name,
      type: incoming.type,
      client: origin.client.name,
      interactionId: incoming.interactionId,
      guildId: incoming.guildId,
      userId: incoming.userId,
    };
    const resolved = this.resolve(incoming);

    if (incoming.type === "autocomplete") {
      await this.suggest(origin, incoming, resolved, meta);
    }
    else {
      await this.execute(origin, incoming, resolved, meta);
    }
    return true;
  }

  /** Finds a command without any request to Discord. */
  private resolve(incoming: IncomingAutocomplete<Model> | IncomingCommand<Model>): Result<ResolvedCommand<Model>, ArcscordError<"COMMAND_NOT_FOUND">> {
    const surface = incoming.type === "autocomplete" ? "slash" : incoming.type;
    const command = this.commands.get(getKey(surface, incoming.name));
    const { subCommand, subCommandGroup } = getPath(incoming);

    if (command && !isParentCommand(command)) {
      if (subCommand === undefined) {
        return ok({ command, options: command.slash?.options ?? {} });
      }
    }
    else if (command) {
      const siblings = subCommandGroup === undefined
        ? command.subCommands
        : getOwn(command.subCommandGroups, subCommandGroup)?.subCommands;
      const found = siblings?.find(({ name }) => name === subCommand);
      if (found) {
        return ok({ command: found, options: found.options ?? {} });
      }
    }

    const commandName = getFullName(incoming);
    return error(new ArcscordError({
      code: "COMMAND_NOT_FOUND",
      message: `No ${surface} command named "${commandName}" is loaded`,
      metadata: { commandName },
    }));
  }

  private async execute(
    origin: BaseContext<Model>,
    incoming: IncomingCommand<Model>,
    [notFound, resolved]: Result<ResolvedCommand<Model>, ArcscordError>,
    meta: CommandMeta,
  ): Promise<void> {
    const startedAt = Date.now();
    if (notFound !== null) {
      return this.reportFailure(incoming, meta, notFound);
    }

    const { command } = resolved;
    const [optionsError, options] = incoming.type === "slash"
      ? parseOptions(meta.command, incoming, resolved.options)
      : ok({});
    if (optionsError !== null) {
      return this.reportFailure(incoming, meta, optionsError);
    }

    const context = createCommandContext(origin, command, incoming, options);
    if (command.defer) {
      const [deferError] = await context.deferReply(command.defer === "ephemeral" ? { flags: MessageFlags.Ephemeral } : {});
      if (deferError !== null) {
        // Discord may have accepted it, so no other answer is attempted.
        this.logger.logError(deferError, meta);
        return;
      }
    }

    const outcome = await runCommand(command, context);
    const timedMeta = { ...meta, durationMs: Date.now() - startedAt };
    switch (outcome.status) {
      case "failure":
        return this.reportFailure(incoming, timedMeta, outcome.failure);
      case "defect":
        return this.reportFailure(incoming, timedMeta, outcome.defect);
      default:
        this.logger.debug(`command ${outcome.status}`, timedMeta);
    }
  }

  /** Discord cannot show an error in an autocomplete, so failures are only logged. */
  private async suggest(
    origin: BaseContext<Model>,
    incoming: IncomingAutocomplete<Model>,
    [notFound, resolved]: Result<ResolvedCommand<Model>, ArcscordError>,
    commandMeta: CommandMeta,
  ): Promise<void> {
    const startedAt = Date.now();
    const optionName = incoming.focused.name;
    const meta = { ...commandMeta, option: optionName };
    if (notFound !== null) {
      this.logger.logError(notFound, meta);
      return;
    }

    const { command, options } = resolved;
    const handler = getOwn(command.autocomplete, optionName);
    if (!handler) {
      this.logger.logError(new ArcscordError({
        code: "AUTOCOMPLETE_HANDLER_NOT_FOUND",
        message: `Command "${meta.command}" has no autocomplete handler for the option "${optionName}"`,
        metadata: { commandName: meta.command, optionName },
      }), meta);
      return;
    }

    try {
      const exit = normalizeHandlerReturn(await handler(createAutocompleteContext(origin, command, incoming, options)));
      if (exit.status === "success") {
        this.logger.debug("autocomplete success", { ...meta, durationMs: Date.now() - startedAt });
      }
      else {
        this.logger.logError(exit.status === "failure" ? exit.failure : exit.defect, meta);
      }
    }
    catch (defect) {
      this.logger.logError(defect, meta);
    }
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

function getKey(surface: CommandSurface, name: string): string {
  return `${surface}:${name}`;
}

function getPath(incoming: IncomingAutocomplete<any> | IncomingCommand<any>): { subCommandGroup?: string; subCommand?: string } {
  return incoming.type === "slash" || incoming.type === "autocomplete" ? incoming : {};
}

/** Name as typed by the user, such as `mod config set`. */
function getFullName(incoming: IncomingAutocomplete<any> | IncomingCommand<any>): string {
  const { subCommand, subCommandGroup } = getPath(incoming);
  return [incoming.name, subCommandGroup, subCommand].filter(part => part !== undefined).join(" ");
}

/** Reads a record with a name received from Discord. */
function getOwn<Value>(record: { readonly [name: string]: Value } | undefined, name: string): Value | undefined {
  return record && Object.hasOwn(record, name) ? record[name] : undefined;
}

async function runCommand<Model extends ArcModel>(
  command: RunnableCommand<Model>,
  context: AnyCommandContext<Model>,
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
