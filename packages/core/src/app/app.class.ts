import type { Result } from "@arcscord/error";
import type { Client, LifecycleState } from "../client";
import type { AnyCommand, CommandBatch, CommandScope } from "../command";
import type { BaseContext } from "../context";
import type { LoggerInterface } from "../logger";
import type { ArcModel } from "../model";
import type { EventDelivery, EventIngress, EventSink, IncomingEvent } from "../transport";
import type { AppOptions, AppStartReport } from "./app.type";
import { error, ok } from "@arcscord/error";
import { ClientRegistry } from "../client";
import { CommandManager } from "../command/command_manager.class";
import { ArcscordError } from "../errors";
import { ArcLogger, createLogger } from "../logger";
import { createDeadline, raceAbort } from "../utils/abort";
import { ClientSession } from "./client_session";

type Operation<Model extends ArcModel>
  = | { kind: "start"; promise: Promise<Result<AppStartReport<Model>, ArcscordError>>; signal: AbortSignal }
    | { kind: "stop"; promise: Promise<Result<true, ArcscordError>> };

type PendingClient<Model extends ArcModel> = {
  client: Client<Model>;
  controller: AbortController;
  promise: Promise<unknown>;
};

/**
 * Owns the clients, their lifecycle and the routing of incoming events.
 *
 * Create it with the `createApp` function of an adapter.
 */
export class App<Model extends ArcModel = ArcModel> {
  readonly clients: ClientRegistry<Model>;
  readonly logger: LoggerInterface;
  /** Event source shared by the clients without their own connection. */
  readonly ingress: EventIngress<Model> | undefined;

  private readonly modelId: Model["id"];
  /** Absent when the App was created without an interaction adapter. */
  private readonly commands: CommandManager<Model> | undefined;
  private readonly onClientFailure: "abort" | "continue";
  private readonly startTimeout: number;
  private readonly stopTimeout: number;
  private readonly registered = new Map<string, Client<Model>>();
  /** Clients being started by `clients.add()`. */
  private readonly pending = new Map<string, PendingClient<Model>>();
  private readonly removing = new Map<string, Promise<Result<Client<Model>, ArcscordError>>>();
  private readonly startFailures = new Map<Client<Model>, ArcscordError>();
  /** Present from the start of a client until it has stopped processing events. */
  private readonly sessions = new Map<Client<Model>, ClientSession>();

  private currentState: LifecycleState = "idle";
  private ingressActive = false;
  /** Aborted and replaced by every `stop()`. */
  private lifecycle = new AbortController();
  /** Latest queued operation, until it settles. */
  private operation: Operation<Model> | undefined;
  private queue: Promise<unknown> = Promise.resolve();

  /** @throws {TypeError} When the configuration is invalid. */
  constructor(options: AppOptions<Model>) {
    this.modelId = options.modelId;
    this.ingress = options.ingress;
    this.onClientFailure = options.onClientFailure ?? "abort";
    this.startTimeout = options.startTimeout ?? 30_000;
    if (!Number.isFinite(this.startTimeout) || this.startTimeout <= 0) {
      throw new TypeError("startTimeout must be a finite, positive number");
    }
    this.stopTimeout = options.stopTimeout ?? 10_000;
    if (!Number.isFinite(this.stopTimeout) || this.stopTimeout < 0) {
      throw new TypeError("stopTimeout must be a finite number, zero or more");
    }

    this.logger = createLogger(
      options.logger?.customLogger ?? ArcLogger,
      "app",
      options.logger?.loggerFunc,
      options.logger,
    );

    this.commands = options.interactions && new CommandManager({
      adapter: options.interactions,
      logger: this.logger,
      modelId: this.modelId,
      executionHandlers: options.executionHandlers,
      errorMessage: options.errorMessage,
    });
    // Before the clients, which would stay attached to this App.
    if (options.commands?.length) {
      const [invalid] = this.loadCommands(options.commands);
      if (invalid !== null) {
        throw new TypeError(invalid.message, { cause: invalid });
      }
    }

    for (const client of options.clients ?? []) {
      const invalid = this.validateClient(client);
      if (invalid) {
        for (const registered of this.registered.values()) {
          registered.detach();
        }
        throw new TypeError(invalid.message, { cause: invalid });
      }
      this.register(client);
    }

    this.clients = new ClientRegistry(this.registered, {
      add: client => this.addClient(client),
      remove: name => this.removeClient(name),
    });
  }

  get state(): LifecycleState {
    return this.currentState;
  }

  /**
   * Starts every client, then the shared ingress. Concurrent calls share the
   * same operation, and starting a running App has no effect.
   */
  start(): Promise<Result<AppStartReport<Model>, ArcscordError>> {
    if (this.operation?.kind === "start" && !this.operation.signal.aborted) {
      return this.operation.promise;
    }

    const { signal } = this.lifecycle;
    const promise = this.enqueue(() => this.runStart(signal));
    this.track({ kind: "start", promise, signal });
    return promise;
  }

  /**
   * Stops the App, and aborts a start in progress. New events are refused, then
   * the commands in progress have up to `stopTimeout` to finish before the
   * connections are closed. `ctx.signal` tells them to hurry.
   *
   * A command must not wait for this promise, which waits for the command.
   */
  stop(): Promise<Result<true, ArcscordError>> {
    this.lifecycle.abort(new Error("The App was stopped"));
    this.lifecycle = new AbortController();

    if (this.operation?.kind === "stop") {
      return this.operation.promise;
    }

    const promise = this.enqueue(() => this.runStop());
    this.track({ kind: "stop", promise });
    return promise;
  }

  /**
   * Adds commands, even while the App runs. When one is invalid, none of them
   * is added. Without a scope they are available for every client, including
   * those added later.
   *
   * This does not publish them to Discord: see `commandsFor()`.
   *
   * @example
   * ```ts
   * const [err, batch] = app.loadCommands([branding], {
   *   clients: client => client.data.kind === "custom",
   * });
   * ```
   */
  loadCommands(
    commands: readonly AnyCommand<Model>[],
    scope?: CommandScope<Model>,
  ): Result<CommandBatch<Model>, ArcscordError<"COMMAND_VALIDATION_FAILED">> {
    return this.commands?.load(commands, scope) ?? error(new ArcscordError({
      code: "COMMAND_VALIDATION_FAILED",
      message: "This App has no interaction adapter, so it cannot run commands",
      metadata: { rule: "interaction-adapter-missing" },
    }));
  }

  /**
   * Lists the commands to publish for a client: the global ones, or those of
   * one server with `guildId`. It follows the same rules as their execution.
   *
   * @throws {ArcscordError} When a client filter fails.
   */
  commandsFor(client: Client<Model>, options: { guildId?: string } = {}): AnyCommand<Model>[] {
    return this.commands?.list(client, options.guildId) ?? [];
  }

  /** Processes one routed event. Events without a handler are only traced. */
  protected async dispatch(context: BaseContext<Model>, event: Model["event"]): Promise<void> {
    if (await this.commands?.handle(context, event)) {
      return;
    }
    this.logger.trace("event ignored: no handler", {
      event: event.name,
      client: context.client.name,
      shard: context.shard?.id,
    });
  }

  private enqueue<T>(run: () => Promise<T>): Promise<T> {
    const promise = this.queue.then(run);
    this.queue = promise.catch(() => {});
    return promise;
  }

  private track(operation: Operation<Model>): void {
    this.operation = operation;
    const clear = (): void => {
      if (this.operation === operation) {
        this.operation = undefined;
      }
    };
    void operation.promise.then(clear, clear);
  }

  private async runStart(signal: AbortSignal): Promise<Result<AppStartReport<Model>, ArcscordError>> {
    await Promise.all(this.removing.values());

    if (signal.aborted) {
      return error(this.createStoppedError());
    }
    if (this.currentState === "running") {
      return ok(this.createReport());
    }

    this.currentState = "starting";
    this.startFailures.clear();

    const failure = await this.startClients(signal) ?? await this.startIngress(signal);
    if (failure === undefined && !signal.aborted) {
      this.currentState = "running";
      return ok(this.createReport());
    }

    const [cleanupError] = await this.shutdown();
    if (cleanupError !== null) {
      this.logger.logError(cleanupError);
    }
    if (signal.aborted) {
      this.currentState = cleanupError === null ? "idle" : "failed";
      return error(this.createStoppedError());
    }
    this.currentState = "failed";
    return error(failure!);
  }

  private async startClients(signal: AbortSignal): Promise<ArcscordError | undefined> {
    const strict = this.onClientFailure === "abort";
    const siblings = new AbortController();
    const clientSignal = AbortSignal.any([signal, siblings.signal]);
    const clients = [...this.registered.values()];
    let firstFailure: ArcscordError | undefined;

    await Promise.all(clients.map(async (client) => {
      const [failure] = await this.startClient(client, clientSignal);
      if (failure === null) {
        return;
      }
      this.startFailures.set(client, failure);
      firstFailure ??= failure;
      if (strict) {
        siblings.abort(new Error(`Client "${client.name}" failed to start`));
      }
      else if (!signal.aborted) {
        this.logger.logError(failure);
      }
    }));

    if (strict || this.startFailures.size === clients.length) {
      return firstFailure;
    }
    return undefined;
  }

  private startClient(client: Client<Model>, signal: AbortSignal): Promise<Result<true, ArcscordError>> {
    this.sessions.set(client, new ClientSession());
    return client.start({
      sink: this.createClientSink(client),
      beforeRelease: () => this.drain(client),
      signal,
      timeoutMs: this.startTimeout,
    });
  }

  private async startIngress(signal: AbortSignal): Promise<ArcscordError | undefined> {
    if (!this.ingress || signal.aborted) {
      return undefined;
    }

    this.ingressActive = true;
    const deadline = createDeadline(signal, this.startTimeout);
    try {
      await raceAbort(this.ingress.start(this.createSharedSink(), deadline.signal), deadline.signal);
      return undefined;
    }
    catch (cause) {
      return deadline.timedOut()
        ? new ArcscordError({
            code: "INGRESS_START_FAILED",
            message: `The App ingress was not ready after ${this.startTimeout}ms`,
            metadata: { reason: "timeout", timeoutMs: this.startTimeout },
            cause,
          })
        : new ArcscordError({
            code: "INGRESS_START_FAILED",
            message: "The App ingress failed to start",
            metadata: { reason: "transport" },
            cause,
          });
    }
    finally {
      deadline.clear();
    }
  }

  private async runStop(): Promise<Result<true, ArcscordError>> {
    await Promise.all([
      ...[...this.pending.values()].map(({ promise }) => promise),
      ...this.removing.values(),
    ]);

    if (this.currentState === "idle") {
      return ok(true);
    }

    this.currentState = "stopping";
    const result = await this.shutdown();
    this.currentState = result[0] === null ? "idle" : "failed";
    return result;
  }

  /** Refuses the next events of a client, then waits for those in progress. */
  private async drain(client: Client<Model>): Promise<void> {
    client.refuseEvents();
    const session = this.sessions.get(client);
    const abandoned = await session?.drain(new Error(`Client "${client.name}" is stopping`), this.stopTimeout);
    this.sessions.delete(client);
    if (abandoned) {
      this.logger.warn(`events still in progress after ${this.stopTimeout}ms: the client stops without them`, {
        client: client.name,
        events: abandoned,
        commands: this.commands?.listRunning(client),
      });
    }
  }

  /** Stops the ingress first so that no event reaches a stopped client. */
  private async shutdown(): Promise<Result<true, ArcscordError>> {
    const failures: ArcscordError[] = [];
    const clients = [...this.registered.values()];
    // At the same time as the ingress, which may wait for its deliveries before it stops.
    const drained = Promise.all(clients.map(client => this.drain(client)));

    if (this.ingress && this.ingressActive) {
      try {
        await this.ingress.stop();
        this.ingressActive = false;
      }
      catch (cause) {
        failures.push(new ArcscordError({
          code: "INGRESS_STOP_FAILED",
          message: "The App ingress did not stop cleanly",
          metadata: {},
          cause,
        }));
      }
    }

    await drained;
    const results = await Promise.all(clients.map(client => client.stop()));
    for (const [failure] of results) {
      if (failure !== null) {
        failures.push(failure);
      }
    }

    const [first, ...others] = failures;
    for (const other of others) {
      this.logger.logError(other);
    }
    return first ? error(first) : ok(true);
  }

  private async addClient(client: Client<Model>): Promise<Result<Client<Model>, ArcscordError>> {
    // No other await here: a stop() called right after must see this operation.
    while (this.operation) {
      await this.operation.promise;
    }

    const invalid = this.validateClient(client);
    if (invalid) {
      return error(invalid);
    }
    if (this.currentState !== "running") {
      this.register(client);
      return ok(client);
    }

    client.attach(this);
    const controller = new AbortController();
    const signal = AbortSignal.any([this.lifecycle.signal, controller.signal]);
    const promise = this.startClient(client, signal);
    this.pending.set(client.name, { client, controller, promise });

    const [failure] = await promise;
    this.pending.delete(client.name);
    if (failure === null) {
      // Registered even if a stop was requested meanwhile, so that it is stopped with the others.
      this.register(client);
      return ok(client);
    }

    client.detach();
    return error(failure);
  }

  private async removeClient(name: string): Promise<Result<Client<Model>, ArcscordError>> {
    // No other await here: a stop() called right after must see this operation.
    while (this.operation) {
      await this.operation.promise;
    }

    const pending = this.pending.get(name);
    if (pending) {
      pending.controller.abort(new Error(`Client "${name}" was removed`));
      await pending.promise;
    }

    const current = this.removing.get(name);
    if (current) {
      return current;
    }

    const client = this.registered.get(name);
    if (!client) {
      return pending
        ? ok(pending.client)
        : error(new ArcscordError({
            code: "CLIENT_NOT_FOUND",
            message: `Unknown client "${name}"`,
            metadata: { clientName: name },
          }));
    }

    const removal = this.runRemoval(client);
    this.removing.set(name, removal);
    try {
      return await removal;
    }
    finally {
      this.removing.delete(name);
    }
  }

  private async runRemoval(client: Client<Model>): Promise<Result<Client<Model>, ArcscordError>> {
    await this.drain(client);
    const [failure] = await client.stop();
    if (failure !== null) {
      return error(failure);
    }
    this.registered.delete(client.name);
    this.startFailures.delete(client);
    client.detach();
    return ok(client);
  }

  private register(client: Client<Model>): void {
    client.attach(this);
    this.registered.set(client.name, client);
  }

  private validateClient(client: Client<Model>): ArcscordError | undefined {
    const clientName = client.name;
    const invalid = (
      reason: ArcscordError<"CLIENT_CONFIG_INVALID">["metadata"]["reason"],
      message: string,
    ): ArcscordError => new ArcscordError({
      code: "CLIENT_CONFIG_INVALID",
      message: `Client "${clientName}" ${message}`,
      metadata: { clientName, reason },
    });

    if (client.modelId !== this.modelId) {
      return invalid("model-mismatch", `uses the model "${client.modelId}", but the App uses "${this.modelId}"`);
    }
    if (client.attached) {
      return new ArcscordError({
        code: "CLIENT_ALREADY_ATTACHED",
        message: `Client "${clientName}" already belongs to an App`,
        metadata: { clientName },
      });
    }

    const others = [...this.registered.values(), ...[...this.pending.values()].map(({ client: other }) => other)];
    if (others.some(other => other.name === clientName)) {
      return new ArcscordError({
        code: "CLIENT_NAME_DUPLICATE",
        message: `Another client is already named "${clientName}"`,
        metadata: { clientName },
      });
    }

    if (client.hasOwnIngress) {
      return undefined;
    }
    if (!this.ingress) {
      return invalid("ingress-missing", "has no event source, and the App has no shared ingress");
    }
    if (!client.applicationId) {
      return invalid("application-id-missing", "needs an applicationId to use the App ingress");
    }
    if (others.some(other => !other.hasOwnIngress && other.applicationId === client.applicationId)) {
      return invalid("application-id-duplicate", `shares the applicationId ${client.applicationId} with another client`);
    }
    return undefined;
  }

  private createClientSink(client: Client<Model>): EventSink<Model> {
    return {
      deliver: incoming => this.deliver(client, incoming),
      updateShard: (update) => {
        // A start checks the identity by itself, and fails on a mismatch.
        if (client.state === "running" && this.isForeign(client, update.applicationId)) {
          this.logger.warn("shard update ignored: application mismatch", {
            client: client.name,
            applicationId: update.applicationId,
            shard: update.id,
          });
          return;
        }
        client.updateShard(update);
      },
      reportError: cause => this.logger.logError(cause, { client: client.name }),
    };
  }

  private createSharedSink(): EventSink<Model> {
    return {
      deliver: async (incoming) => {
        const client = this.findSharedClient(incoming.applicationId);
        if (!client) {
          this.logger.warn("event rejected: unknown client", {
            applicationId: incoming.applicationId,
            event: incoming.event.name,
          });
          return { status: "rejected", reason: "unknown-client" };
        }
        return this.deliver(client, incoming);
      },
      updateShard: (update) => {
        const client = this.findSharedClient(update.applicationId);
        if (client) {
          client.updateShard(update);
        }
        else {
          this.logger.warn("shard update ignored: unknown client", {
            applicationId: update.applicationId,
            shard: update.id,
          });
        }
      },
      reportError: cause => this.logger.logError(cause, { source: "ingress" }),
    };
  }

  private findSharedClient(applicationId: string | undefined): Client<Model> | undefined {
    if (!applicationId) {
      return undefined;
    }
    for (const client of this.registered.values()) {
      if (!client.hasOwnIngress && client.applicationId === applicationId) {
        return client;
      }
    }
    return undefined;
  }

  /** Whether an explicit application ID contradicts the known identity of a client. */
  private isForeign(client: Client<Model>, applicationId: string | undefined): boolean {
    return applicationId !== undefined
      && client.applicationId !== undefined
      && applicationId !== client.applicationId;
  }

  private async deliver(client: Client<Model>, incoming: IncomingEvent<Model>): Promise<EventDelivery> {
    const session = this.sessions.get(client);
    if (!session || (client.state !== "running" && client.state !== "starting")) {
      return { status: "rejected", reason: "not-running" };
    }
    if (this.isForeign(client, incoming.applicationId)) {
      this.logger.warn("event rejected: application mismatch", {
        client: client.name,
        applicationId: incoming.applicationId,
        event: incoming.event.name,
      });
      return { status: "rejected", reason: "application-mismatch" };
    }

    return session.track(this.process({ app: this, client, shard: incoming.shard, signal: session.signal }, incoming.event));
  }

  private async process(context: BaseContext<Model>, event: Model["event"]): Promise<EventDelivery> {
    try {
      await this.dispatch(context, event);
      return { status: "handled" };
    }
    catch (cause) {
      this.logger.logError(cause, { client: context.client.name, event: event.name });
      return { status: "failed", error: cause };
    }
  }

  private createReport(): AppStartReport<Model> {
    return {
      started: [...this.registered.values()].filter(client => client.state === "running"),
      failed: [...this.startFailures].map(([client, failure]) => ({ client, error: failure })),
    };
  }

  private createStoppedError(): ArcscordError {
    return new ArcscordError({
      code: "APP_STATE_INVALID",
      message: "The App was stopped before it finished starting",
      metadata: { operation: "start", reason: "stopped" },
    });
  }
}
