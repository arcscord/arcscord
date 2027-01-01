import type { App } from "../app";
import type { Client } from "../client";
import type { ArcModel } from "../model";
import type { Shard } from "../shard";

/** Origin shared by every handler context. */
export type BaseContext<Model extends ArcModel = ArcModel> = {
  readonly app: App<Model>;
  /** Client which received the event. */
  readonly client: Client<Model>;
  /** Absent when the event does not come from a Gateway shard. */
  readonly shard?: Shard;
  /**
   * Aborted when the client is about to stop. The connection stays open up to
   * `stopTimeout`, so that a long command can still answer.
   */
  readonly signal: AbortSignal;
};
