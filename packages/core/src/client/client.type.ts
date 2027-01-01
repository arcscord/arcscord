import type { ArcModel } from "../model";
import type { ClientTransport, EventSink } from "../transport";

/** Lifecycle state shared by clients and Apps. */
export type LifecycleState = "idle" | "starting" | "running" | "stopping" | "failed";

/** Labels attached to a client by the application. */
export type ClientData = { readonly [key: string]: unknown };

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
  /**
   * Free labels, read by the filters of `app.loadCommands()`. Not meant for
   * secrets.
   */
  data?: ClientData;
  transport: ClientTransport<Model>;
};

/** @internal */
export type ClientStartOptions<Model extends ArcModel> = {
  sink: EventSink<Model>;
  signal: AbortSignal;
  timeoutMs: number;
  /** Called when the start fails, before the connection is closed. */
  beforeRelease?: () => Promise<void>;
};
