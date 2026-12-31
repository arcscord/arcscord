/** Shards of one process: a list of IDs, or an inclusive range. */
type ShardSelection = readonly number[] | { readonly start: number; readonly end: number };

/**
 * Checks the shards of a direct connection, since the libraries silently
 * replace an invalid total or connect no shard at all.
 *
 * @internal
 * @throws {TypeError} When the configuration is invalid.
 */
export function assertSharding(shardCount: number | undefined, shardIds?: ShardSelection): void {
  if (shardCount === undefined) {
    if (shardIds !== undefined) {
      throw new TypeError("shardCount, the total number of shards, is required to select shard IDs");
    }
    return;
  }
  if (!Number.isSafeInteger(shardCount) || shardCount < 1) {
    throw new TypeError(`shardCount must be a positive integer, received ${shardCount}`);
  }
  if (shardIds === undefined) {
    return;
  }

  const isRange = "start" in shardIds;
  const ids = isRange ? [shardIds.start, shardIds.end] : shardIds;
  if (ids.length === 0) {
    throw new TypeError("at least one shard ID is required");
  }
  for (const id of ids) {
    if (!Number.isSafeInteger(id) || id < 0 || id >= shardCount) {
      throw new TypeError(`shard ID ${id} must be an integer between 0 and ${shardCount - 1}`);
    }
  }
  if (isRange) {
    if (shardIds.start > shardIds.end) {
      throw new TypeError(`shard range ${shardIds.start}-${shardIds.end} is reversed`);
    }
  }
  else if (new Set(ids).size !== ids.length) {
    throw new TypeError("shard IDs must be unique");
  }
}
