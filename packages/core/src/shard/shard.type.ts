/** Identity of a Gateway session within one client. */
export type Shard = {
  readonly id: number;
  /** Total number of shards of the bot, when known. */
  readonly count?: number;
};

/** Connection status of a shard. */
export type ShardStatus = "connecting" | "ready" | "reconnecting" | "disconnected";

/** Latest known state of a shard. */
export type ShardState = Shard & {
  readonly status: ShardStatus;
};
