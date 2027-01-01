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
import { startDiagnostic } from "../diagnostics/diagnostic_operation";
import { ArcscordError } from "../errors";
import { createExecutionControls, runExecutionChain } from "../execution/execution_chain";
import { normalizeHandlerReturn } from "../execution/execution_exit";
import { createAutocompleteContext, createCommandContext } from "./context/command_context";
import { isParentCommand } from "./definition/command_validation";
import { commandDiagnostics } from "./diagnostics/command_diagnostics";
import { createDefaultErrorMessage, sendErrorMessage } from "./execution/error_message";
import { parseOptions } from "./option/option_parser";
import { CommandRegistry } from "./registry/command_registry.class";

/** `cancelled` when a middleware stopped the command normally. */
type CommandExit = ExecutionExit<string | true> | { status: "cancelled" };

type FailedExit = Exclude<ExecutionExit<unknown>, { status: "success" }>;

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
  private readonly running = new Set<{ client: Client<Model>; command: string; interactionId: string }>();

  constructor(options: CommandManagerOptions<Model>) {
    this.adapter = options.adapter;
    this.logger = options.logger;
    this.registry = new CommandRegistry(options.modelId, options.logger);
    this.executionHandlers = options.executionHandlers ?? [];
    this.errorMessage = options.errorMessage;
  }

  /** Adds every command, or none of them when one is invalid. */
  load(commands: readonly AnyCommand<Model>[], scope?: CommandScope<Model>): Result<CommandBatch<Model>, ArcscordError<"COMMAND_VALIDATION_FAILED">> {
    const diagnostic = startDiagnostic(commandDiagnostics.load, () => ({ commands, scope: scope ?? {} }));
    const loaded = this.registry.load(commands, scope);
    if (loaded[0] === null) {
      diagnostic?.end({});
    }
    else {
      diagnostic?.fail({ error: loaded[0] });
    }
    return loaded;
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

    const entry = { client: origin.client, command: name, interactionId: incoming.interactionId };
    this.running.add(entry);
    try {
      if (incoming.type === "autocomplete") {
        await this.suggest(origin, incoming, resolved, meta);
      }
      else {
        await this.execute(origin, incoming, resolved, meta);
      }
    }
    finally {
      this.running.delete(entry);
    }
    return true;
  }

  /** Commands and autocompletes in progress for a client. */
  listRunning(client: Client<Model>): { command: string; interactionId: string }[] {
    return [...this.running]
      .filter(entry => entry.client === client)
      .map(({ command, interactionId }) => ({ command, interactionId }));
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
    const diagnostic = startDiagnostic(commandDiagnostics.execute, () =>
      ({ ...describeOrigin(origin, incoming, meta.command), type: incoming.type }));
    const controls = createExecutionControls<string | true>(Date.now());
    const [notFound, resolved] = resolution;
    const command = resolved?.command;
    const [invalid, context] = notFound !== null ? error(notFound) : createContext(origin, incoming, resolved, meta.command);

    // Before the handlers, which could be too slow for Discord.
    let deferError: ArcscordError | null = null;
    if (command?.defer && context) {
      [deferError] = await context.deferReply(command.defer === "ephemeral" ? { flags: MessageFlags.Ephemeral } : {});
    }

    const getInfos = (): CommandExecutionInfos<Model> => ({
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
    });
    const run = async (): Promise<CommandOutcome> => {
      const failure = invalid ?? deferError;
      if (failure !== null) {
        return controls.complete({ status: "failure", failure });
      }
      const exit = await runCommand(command!, context!);
      return exit.status === "cancelled" ? controls.cancel() : controls.complete(exit);
    };
    const outcome = this.executionHandlers.length === 0
      ? await run()
      : await runExecutionChain(this.executionHandlers, { ...getInfos(), ...controls }, run, hidden => void this.logOutcome(hidden, meta));

    const failed = this.logOutcome(outcome, meta);
    if (failed) {
      diagnostic?.fail({ ...describeFailure(failed.exit), incidentId: failed.incidentId });
    }
    else {
      diagnostic?.end({ status: outcome.kind === "cancelled" ? "cancelled" : "success" });
    }
    // When the defer fails, Discord may have accepted it, so no other answer is attempted.
    if (failed && deferError === null) {
      await this.sendErrorMessage(incoming, { ...getInfos(), ...failed }, meta);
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
    this.logger.logError(describeFailure(exit).error, { ...timedMeta, incidentId });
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
    resolution: Result<ResolvedCommand<Model>, ArcscordError>,
    commandMeta: CommandMeta,
  ): Promise<void> {
    const optionName = incoming.focused.name;
    const diagnostic = startDiagnostic(commandDiagnostics.autocomplete, () =>
      ({ ...describeOrigin(origin, incoming, commandMeta.command), optionName }));
    const startedAt = Date.now();
    const meta = { ...commandMeta, option: optionName };

    const exit = await runAutocomplete(origin, incoming, resolution, commandMeta.command);
    if (exit.status === "success") {
      this.logger.debug("autocomplete success", { ...meta, durationMs: Date.now() - startedAt });
      diagnostic?.end({});
    }
    else {
      const failure = describeFailure(exit);
      this.logger.logError(failure.error, meta);
      diagnostic?.fail(failure);
    }
  }
}

async function runAutocomplete<Model extends ArcModel>(
  origin: BaseContext<Model>,
  incoming: IncomingAutocomplete<Model>,
  [notFound, resolved]: Result<ResolvedCommand<Model>, ArcscordError>,
  commandName: string,
): Promise<ExecutionExit<unknown>> {
  if (notFound !== null) {
    return { status: "failure", failure: notFound };
  }

  const { command, options } = resolved;
  const optionName = incoming.focused.name;
  const handler = getOwn(command.autocomplete, optionName);
  if (!handler) {
    return {
      status: "failure",
      failure: new ArcscordError({
        code: "AUTOCOMPLETE_HANDLER_NOT_FOUND",
        message: `Command "${commandName}" has no autocomplete handler for the option "${optionName}"`,
        metadata: { commandName, optionName },
      }),
    };
  }

  try {
    return normalizeHandlerReturn(await handler(createAutocompleteContext(origin, command, incoming, options)));
  }
  catch (defect) {
    return { status: "defect", defect };
  }
}

function describeOrigin(origin: BaseContext<any>, incoming: IncomingAutocomplete<any> | IncomingCommand<any>, commandName: string): {
  commandName: string;
  clientName: string;
  shardId: number | undefined;
  interactionId: string;
  userId: string;
  guildId: string | null;
  channelId: string;
} {
  const { channelId, guildId, interactionId, userId } = incoming;
  return { commandName, clientName: origin.client.name, shardId: origin.shard?.id, interactionId, userId, guildId, channelId };
}

function describeFailure(exit: FailedExit): { status: FailedExit["status"]; error: unknown } {
  return { status: exit.status, error: exit.status === "failure" ? exit.failure : exit.defect };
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
