import type { GatewayPresenceUpdateData } from "discord-api-types/v10";

/** Commands sent to the Gateway. Absent when a client cannot reach it. */
export type GatewayControl = {
  /** Updates the presence of one shard, or of every shard when omitted. */
  updatePresence: (presence: GatewayPresenceUpdateData, shardId?: number) => Promise<void>;
};
