import type { ArcModel } from "../model";
import type { ClientTransport, EventSink } from "../transport";

/** Lifecycle state shared by clients and Apps. */
export type LifecycleState = "idle" | "starting" | "running" | "stopping" | "failed";

/** Options of a transport-neutral client. */
export type ClientOptions<Model extends ArcModel = ArcModel> = {
  /**
   * Local name, unique within an App.
   * @default "main"
   */
  name?: string;
  /**
   * Discord application ID. Required when events come from the App ingress,
   * otherwise discovered when the client becomes ready.
   */
  applicationId?: string;
  transport: ClientTransport<Model>;
};

/** @internal */
export type ClientStartOptions<Model extends ArcModel> = {
  sink: EventSink<Model>;
  signal: AbortSignal;
  timeoutMs: number;
};
