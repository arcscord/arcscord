import type { ClientData } from "@arcscord/core";
import type { Client as DiscordClient, ClientOptions as DiscordClientOptions } from "discord.js";
import type { DiscordJsModel } from "./model.type";
import { assertSharding, Client } from "@arcscord/core";
import { DiscordJsTransport } from "./transport.class";

/** Local identity of a client. */
export type ClientIdentity = {
  /**
   * Local name, unique within an App.
   * @default "main"
   */
  name?: string;
  /** Discord application ID. Discovered when the client is ready if omitted. */
  applicationId?: string;
  /**
   * Free labels, read by the filters of `app.loadCommands()`. Not meant for
   * secrets.
   */
  data?: ClientData;
};

/**
 * Shards of an owned client. A process which only runs some of them must know
 * the total, otherwise Discord.js assumes a wrong one.
 */
export type ShardingOptions
  = | {
    /** Total number of shards. */
    shardCount?: number;
    shards?: "auto";
  }
  | {
    /** Total number of shards, across every process. */
    shardCount: number;
    /** Shards managed by this process. */
    shards: number | readonly number[];
  };

/** Creates and owns a Discord.js client. */
export type OwnedClientOptions = ClientIdentity & Omit<DiscordClientOptions, "shardCount" | "shards"> & ShardingOptions & {
  token: string;
  native?: undefined;
};

/**
 * Uses an existing Discord.js client. You stay responsible for its login and
 * destruction: the App waits for it to be ready and only removes its listeners.
 */
export type ExternalClientOptions = ClientIdentity & {
  native: DiscordClient;
};

export type CreateClientOptions = ExternalClientOptions | OwnedClientOptions;

/**
 * Creates a client running on Discord.js.
 *
 * @example
 * ```ts
 * const client = createClient({ token: process.env.TOKEN!, intents: ["Guilds"] });
 * ```
 */
export function createClient(options: CreateClientOptions): Client<DiscordJsModel> {
  if (options.native) {
    const { applicationId, data, name, native } = options;
    return new Client({ applicationId, data, name, transport: new DiscordJsTransport({ client: native }) });
  }

  const { applicationId, data, name, native: _native, token, ...discordOptions } = options;
  if (!token) {
    throw new TypeError("createClient requires a token");
  }
  const { shardCount, shards } = discordOptions;
  assertSharding(shardCount, shards === "auto" ? undefined : typeof shards === "number" ? [shards] : shards);
  if (shardCount === undefined) {
    // Discord.js refuses an explicit undefined.
    delete discordOptions.shardCount;
  }

  return new Client({
    applicationId,
    data,
    name,
    transport: new DiscordJsTransport({ options: discordOptions, token }),
  });
}
