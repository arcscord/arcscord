import type { Result } from "@arcscord/error";
import type { Client } from "../client";
import type { BaseContext } from "../context";
import type { ExecutionExit } from "../execution/execution_exit";
import type { IncomingAutocomplete, IncomingCommand, InteractionAdapter } from "../interaction";
import type { LoggerInterface } from "../logger";
import type { ArcModel } from "../model";
import type { AnyCommandContext } from "./context/command_context";
import type { AnyCommand, RunnableCommand } from "./definition/command.type";
import type { CommandErrorInfos, CommandErrorMessage, CommandExecutionHandler, CommandExecutionInfos, CommandOutcome } from "./execution/command_execution.type";
import type { OptionsList } from "./option/option.type";
import type { CommandBatch, CommandScope } from "./registry/command_scope.type";
import { randomUUID } from "node:crypto";
import { error, ok } from "@arcscord/error";
import { MessageFlags } from "discord-api-types/v10";
import { ArcscordError } from "../errors";
import { createExecutionControls, runExecutionChain } from "../execution/execution_chain";
import { normalizeHandlerReturn } from "../execution/execution_exit";
import { createAutocompleteContext, createCommandContext } from "./context/command_context";
import { isParentCommand } from "./definition/command_validation";
import { createDefaultErrorMessage, sendErrorMessage } from "./execution/error_message";
import { parseOptions } from "./option/option_parser";
import { CommandRegistry } from "./registry/command_registry.class";

/** `cancelled` when a middleware stopped the command normally. */
type CommandExit = ExecutionExit<string | true> | { status: "cancelled" };

type CommandManagerOptions<Model extends ArcModel> = {
  adapter: InteractionAdapter<Model>;
  logger: LoggerInterface;
  modelId: Model["id"];
  executionHandlers?: readonly CommandExecutionHandler<Model>[];
  errorMessage?: CommandErrorMessage<Model> | false;
};

/** Added to every log of an interaction. */
type CommandMeta = { command: string } & Record<string, unknown>;

/** Command found for an interaction. */
type ResolvedCommand<Model extends ArcModel> = {
  command: RunnableCommand<Model>;
  options: OptionsList;
};

/** Runs the commands of an App. */
export class CommandManager<Model extends ArcModel = ArcModel> {
  private readonly adapter: InteractionAdapter<Model>;
  private readonly logger: LoggerInterface;
  private readonly registry: CommandRegistry<Model>;
  private readonly executionHandlers: readonly CommandExecutionHandler<Model>[];
  private readonly errorMessage: CommandErrorMessage<Model> | false | undefined;

  constructor(options: CommandManagerOptions<Model>) {
    this.adapter = options.adapter;
    this.logger = options.logger;
    this.registry = new CommandRegistry(options.modelId, options.logger);
    this.executionHandlers = options.executionHandlers ?? [];
    this.errorMessage = options.errorMessage;
  }

  /** Adds every command, or none of them when one is invalid. */
  load(commands: readonly AnyCommand<Model>[], scope?: CommandScope<Model>): Result<CommandBatch<Model>, ArcscordError<"COMMAND_VALIDATION_FAILED">> {
    return this.registry.load(commands, scope);
  }

  /** Lists the commands to publish for a client, globally or in one server. */
  list(client: Client<Model>, guildId?: string): AnyCommand<Model>[] {
    return this.registry.list(client, guildId);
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
    const resolved = this.resolve(origin.client, incoming);

    if (incoming.type === "autocomplete") {
      await this.suggest(origin, incoming, resolved, meta);
    }
    else {
      await this.execute(origin, incoming, resolved, meta);
    }
    return true;
  }

  /** Finds a command without any request to Discord. */
  private resolve(
    client: Client<Model>,
    incoming: IncomingAutocomplete<Model> | IncomingCommand<Model>,
  ): Result<ResolvedCommand<Model>, ArcscordError<"COMMAND_FILTER_FAILED" | "COMMAND_NOT_FOUND">> {
    const surface = incoming.type === "autocomplete" ? "slash" : incoming.type;
    let command: AnyCommand<Model> | undefined;
    try {
      command = this.registry.find(client, surface, incoming.name, incoming.commandGuildId);
    }
    catch (failure) {
      return error(failure as ArcscordError<"COMMAND_FILTER_FAILED">);
    }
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
    resolution: Result<ResolvedCommand<Model>, ArcscordError>,
    meta: CommandMeta,
  ): Promise<void> {
    const controls = createExecutionControls<string | true>(Date.now());
    const [notFound, resolved] = resolution;
    const command = resolved?.command;
    const [invalid, context] = notFound !== null ? error(notFound) : createContext(origin, incoming, resolved, meta.command);

    // Before the handlers, which could be too slow for Discord.
    let deferError: ArcscordError | null = null;
    if (command?.defer && context) {
      [deferError] = await context.deferReply(command.defer === "ephemeral" ? { flags: MessageFlags.Ephemeral } : {});
    }

    const infos: CommandExecutionInfos<Model> = {
      ...origin,
      commandName: meta.command,
      type: incoming.type,
      interactionId: incoming.interactionId,
      interaction: incoming.interaction,
      user: incoming.user,
      userId: incoming.userId,
      guildId: incoming.guildId,
      channelId: incoming.channelId,
      locale: incoming.locale,
      command,
      context: context ?? undefined,
    };
    const outcome = await runExecutionChain(this.executionHandlers, { ...infos, ...controls }, async () => {
      const failure = invalid ?? deferError;
      if (failure !== null) {
        return controls.complete({ status: "failure", failure });
      }
      const exit = await runCommand(command!, context!);
      return exit.status === "cancelled" ? controls.cancel() : controls.complete(exit);
    }, hidden => void this.logOutcome(hidden, meta));

    const failed = this.logOutcome(outcome, meta);
    // When the defer fails, Discord may have accepted it, so no other answer is attempted.
    if (failed && deferError === null) {
      await this.sendErrorMessage(incoming, { ...infos, ...failed }, meta);
    }
  }

  /** Returns what the error message needs when the outcome is a failure. */
  private logOutcome(outcome: CommandOutcome, meta: CommandMeta): Pick<CommandErrorInfos<Model>, "exit" | "incidentId"> | undefined {
    const timedMeta = { ...meta, durationMs: outcome.durationMs };
    if (outcome.kind === "cancelled" || outcome.exit.status === "success") {
      this.logger.debug(`command ${outcome.kind === "cancelled" ? "cancelled" : "success"}`, timedMeta);
      return undefined;
    }

    const { exit, incidentId = randomUUID() } = outcome;
    this.logger.logError(exit.status === "failure" ? exit.failure : exit.defect, { ...timedMeta, incidentId });
    return { exit, incidentId };
  }

  /** Tells the user that the command failed, with an ID to find it in the logs. */
  private async sendErrorMessage(incoming: IncomingCommand<Model>, infos: CommandErrorInfos<Model>, meta: CommandMeta): Promise<void> {
    if (this.errorMessage === false) {
      return;
    }

    const { incidentId } = infos;
    let message: object | string = createDefaultErrorMessage(incidentId);
    try {
      const custom: unknown = this.errorMessage ? await this.errorMessage(infos) : message;
      if (custom === false) {
        return;
      }
      if (typeof custom !== "string" && (typeof custom !== "object" || custom === null)) {
        throw new TypeError("errorMessage must return a message, or false to send nothing");
      }
      message = custom;
    }
    catch (failure) {
      this.logger.logError(failure, { ...meta, incidentId });
    }

    const [failure] = await sendErrorMessage(incoming.responder, message);
    if (failure !== null) {
      this.logger.logError(failure, { ...meta, incidentId });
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
}

/** Creates the context of a command, unless its options are invalid. */
function createContext<Model extends ArcModel>(
  origin: BaseContext<Model>,
  incoming: IncomingCommand<Model>,
  { command, options }: ResolvedCommand<Model>,
  commandName: string,
): Result<AnyCommandContext<Model>, ArcscordError> {
  const [invalid, values] = incoming.type === "slash" ? parseOptions(commandName, incoming, options) : ok({});
  return invalid !== null ? error(invalid) : ok(createCommandContext(origin, command, incoming, values));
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
): Promise<CommandExit> {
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
