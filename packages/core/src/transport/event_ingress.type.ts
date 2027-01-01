import type { ArcModel } from "../model";
import type { Shard, ShardState } from "../shard";

/** One event received from Discord, directly or through a relay. */
export type IncomingEvent<Model extends ArcModel = ArcModel> = {
  /**
   * Discord application that received the event.
   * Required when the ingress is shared by several clients.
   */
  readonly applicationId?: string;
  /** Originating Gateway shard. Absent for HTTP interactions. */
  readonly shard?: Shard;
  readonly event: Model["event"];
};

/** Status change of one shard. */
export type ShardUpdate = ShardState & {
  /** Required when the ingress is shared by several clients. */
  readonly applicationId?: string;
};

/**
 * Result of a delivery, available once the event has been processed.
 *
 * - `handled`: processing completed, or was given up because the App stopped.
 *   It must not be delivered again.
 * - `failed`: processing threw. The error is already logged by the App.
 * - `rejected`: no processing was attempted. `application-mismatch` means that
 *   the source of one client delivered an event of another application.
 */
export type EventDelivery
  = | { readonly status: "handled" }
    | { readonly status: "failed"; readonly error: unknown }
    | { readonly status: "rejected"; readonly reason: "application-mismatch" | "not-running" | "unknown-client" };

/** Receives everything an ingress produces. */
export type EventSink<Model extends ArcModel = ArcModel> = {
  /** Never rejects. Queues should acknowledge according to the delivery. */
  deliver: (event: IncomingEvent<Model>) => Promise<EventDelivery>;
  updateShard: (update: ShardUpdate) => void;
  /** Reports a runtime error which does not stop the ingress. */
  reportError: (error: unknown) => void;
};

/**
 * Source of Discord events: a local Gateway connection, a queue, HTTP...
 *
 * It belongs either to one client or to the App, which then routes events to
 * its clients by application ID.
 */
export type EventIngress<Model extends ArcModel = ArcModel> = {
  /**
   * Resolves when events can be received. Must reject promptly when `signal`
   * is aborted; `stop()` is always called afterwards.
   */
  start: (sink: EventSink<Model>, signal: AbortSignal) => Promise<void>;
  /**
   * Releases every resource. Must be safe after a failed or partial start.
   * It can wait for the deliveries in progress, for example to acknowledge
   * them: they all end within the `stopTimeout` of the App.
   */
  stop: () => Promise<void>;
};
