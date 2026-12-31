import type { ArcModel } from "../model";
import type { EventIngress } from "./event_ingress.type";
import type { GatewayControl } from "./gateway_control.type";
import type { RestClient } from "./rest_client.type";

/** Everything an adapter provides to run one client. */
export type ClientTransport<Model extends ArcModel = ArcModel> = {
  readonly modelId: Model["id"];
  /** Underlying library objects. They can change after a restart. */
  readonly native: Model["native"];
  /** Omitted when the client receives its events from the App ingress. */
  readonly ingress?: EventIngress<Model>;
  readonly rest: RestClient;
  readonly gateway?: GatewayControl;
  /**
   * Prepares resources before each start. When it settles after `signal` was
   * aborted, `close()` is called again.
   */
  open?: (signal: AbortSignal) => Promise<void> | void;
  /** Releases resources after the ingress stopped. Must be idempotent, but calls never overlap. */
  close?: () => Promise<void> | void;
};
