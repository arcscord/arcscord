import type { Result } from "@arcscord/error";
import type { ArcModel } from "../model";
import type { ShardState } from "../shard";
import type { ClientTransport, EventSink, GatewayControl, RestClient, ShardUpdate } from "../transport";
import type { ClientData, ClientOptions, ClientStartOptions, LifecycleState } from "./client.type";
import { error, ok } from "@arcscord/error";
import { ArcscordError } from "../errors";
import { createDeadline, raceAbort } from "../utils/abort";

/**
 * One bot identity: its name, REST access and optional Gateway connection.
 *
 * Its lifecycle is driven by the App it belongs to. Create it with the
 * `createClient` function of an adapter.
 */
export class Client<Model extends ArcModel = ArcModel> {
  readonly name: string;
  /** Labels given at creation. Empty by default. */
  readonly data: ClientData;

  /** Runtime private: a transport can hold credentials which must not be logged. */
  readonly #transport: ClientTransport<Model>;
  private readonly shardStates = new Map<number, ShardState>();
  private readonly configuredApplicationId: string | undefined;
  private discoveredApplicationId: string | undefined;
  private currentState: LifecycleState = "idle";
  private owner: object | undefined;
  /** Called when a shard becomes ready during a start. */
  private onStartProgress: (() => void) | undefined;
  /** Called when a shard belongs to another application during a start. */
  private onForeignShard: ((applicationId: string) => void) | undefined;
  /** Last queued release of the transport. */
  private cleanup: Promise<unknown> = Promise.resolve();
  /** Settles once the latest `transport.open()` is over, even if its start was aborted. */
  private opening: Promise<void> | undefined;

  constructor(options: ClientOptions<Model>) {
    this.name = options.name ?? "main";
    if (!this.name) {
      throw new TypeError("client name must not be empty");
    }
    this.data = Object.freeze({ ...options.data });
    this.configuredApplicationId = options.applicationId;
    this.#transport = options.transport;
  }

  /** Discord application ID, when configured or already discovered. */
  get applicationId(): string | undefined {
    return this.configuredApplicationId ?? this.discoveredApplicationId;
  }

  /**
   * `running` means that the client can process events. With an App ingress it
   * says nothing about the connection between the bot and Discord.
   */
  get state(): LifecycleState {
    return this.currentState;
  }

  /** Latest known state of each shard. */
  get shards(): ReadonlyMap<number, ShardState> {
    return this.shardStates;
  }

  /** Underlying library objects. They can change after a restart. */
  get native(): Model["native"] {
    return this.#transport.native;
  }

  get rest(): RestClient {
    return this.#transport.rest;
  }

  /** Gateway commands, when this client can reach a Gateway. */
  get gateway(): GatewayControl | undefined {
    return this.#transport.gateway;
  }

  /** Identifier of the adapter model. */
  get modelId(): Model["id"] {
    return this.#transport.modelId;
  }

  /** Whether the client receives events by itself instead of from its App. */
  get hasOwnIngress(): boolean {
    return this.#transport.ingress !== undefined;
  }

  /** Whether the client already belongs to an App. */
  get attached(): boolean {
    return this.owner !== undefined;
  }

  /** @internal */
  attach(owner: object): void {
    this.owner = owner;
  }

  /** @internal */
  detach(): void {
    this.owner = undefined;
  }

  /** @internal */
  async start(options: ClientStartOptions<Model>): Promise<Result<true, ArcscordError>> {
    if (this.currentState === "running") {
      return ok(true);
    }

    this.currentState = "starting";
    const identity = new AbortController();
    const deadline = createDeadline(AbortSignal.any([options.signal, identity.signal]), options.timeoutMs);
    this.onForeignShard = applicationId => identity.abort(new ArcscordError({
      code: "CLIENT_START_FAILED",
      message: `Client "${this.name}" belongs to application ${this.applicationId}, but a shard connected as ${applicationId}`,
      metadata: { clientName: this.name, reason: "application-id-mismatch" },
    }));
    this.onStartProgress = deadline.restart;

    try {
      await raceAbort(this.connect(options.sink, deadline.signal), deadline.signal);
      identity.signal.throwIfAborted();
      this.currentState = "running";
      return ok(true);
    }
    catch (cause) {
      const failure = this.createStartError(cause, options, deadline.timedOut());
      // Some shards may already have delivered events.
      await options.beforeRelease?.();
      const [cleanupError] = await this.release();
      if (cleanupError !== null) {
        options.sink.reportError(cleanupError);
      }
      this.currentState = "failed";
      return error(failure);
    }
    finally {
      this.onStartProgress = undefined;
      this.onForeignShard = undefined;
      deadline.clear();
    }
  }

  /** @internal */
  refuseEvents(): void {
    if (this.currentState === "running" || this.currentState === "starting") {
      this.currentState = "stopping";
    }
  }

  /** @internal */
  async stop(): Promise<Result<true, ArcscordError>> {
    if (this.currentState === "idle") {
      return ok(true);
    }

    this.currentState = "stopping";
    const [failure] = await this.release();
    if (failure !== null) {
      this.currentState = "failed";
      return error(failure);
    }
    this.currentState = "idle";
    return ok(true);
  }

  /** @internal */
  updateShard({ applicationId, ...shard }: ShardUpdate): void {
    if (applicationId) {
      if (this.applicationId && this.applicationId !== applicationId) {
        this.onForeignShard?.(applicationId);
        return;
      }
      this.discoveredApplicationId = applicationId;
    }
    this.shardStates.set(shard.id, shard);
    if (shard.status === "ready") {
      this.onStartProgress?.();
    }
  }

  private async connect(sink: EventSink<Model>, signal: AbortSignal): Promise<void> {
    // An aborted start can leave an opening behind, which must not overlap this one.
    await this.opening;
    signal.throwIfAborted();

    const opening = this.open(sink, signal);
    this.opening = opening.catch(() => {});
    await opening;
    signal.throwIfAborted();
    await this.#transport.ingress?.start(sink, signal);
  }

  private async open(sink: EventSink<Model>, signal: AbortSignal): Promise<void> {
    try {
      await this.#transport.open?.(signal);
    }
    finally {
      // The client may have been released while the transport was opening.
      if (signal.aborted) {
        try {
          await this.enqueueCleanup(async () => this.#transport.close?.());
        }
        catch (cause) {
          sink.reportError(cause);
        }
      }
    }
  }

  /** Runs releases one at a time: a transport only has to support successive calls. */
  private enqueueCleanup<T>(run: () => Promise<T>): Promise<T> {
    const promise = this.cleanup.then(run);
    this.cleanup = promise.catch(() => {});
    return promise;
  }

  private release(): Promise<Result<true, ArcscordError<"CLIENT_STOP_FAILED">>> {
    return this.enqueueCleanup(() => this.runRelease());
  }

  private async runRelease(): Promise<Result<true, ArcscordError<"CLIENT_STOP_FAILED">>> {
    const failures: unknown[] = [];
    for (const step of [
      () => this.#transport.ingress?.stop(),
      () => this.#transport.close?.(),
    ]) {
      try {
        await step();
      }
      catch (cause) {
        failures.push(cause);
      }
    }

    this.shardStates.clear();
    this.discoveredApplicationId = undefined;

    if (failures.length === 0) {
      return ok(true);
    }
    return error(new ArcscordError({
      code: "CLIENT_STOP_FAILED",
      message: `Client "${this.name}" did not stop cleanly`,
      metadata: { clientName: this.name },
      cause: failures.length === 1 ? failures[0] : new AggregateError(failures, "Several resources failed to close"),
    }));
  }

  private createStartError(
    cause: unknown,
    { signal, timeoutMs }: ClientStartOptions<Model>,
    timedOut: boolean,
  ): ArcscordError {
    if (cause instanceof ArcscordError) {
      return cause;
    }
    if (timedOut) {
      return new ArcscordError({
        code: "CLIENT_READY_TIMEOUT",
        message: `Client "${this.name}" was not ready after ${timeoutMs}ms`,
        metadata: { clientName: this.name, timeoutMs },
        cause,
      });
    }
    return new ArcscordError({
      code: "CLIENT_START_FAILED",
      message: signal.aborted
        ? `Client "${this.name}" start was aborted`
        : `Client "${this.name}" failed to start`,
      metadata: { clientName: this.name, reason: signal.aborted ? "aborted" : "transport" },
      cause,
    });
  }
}
