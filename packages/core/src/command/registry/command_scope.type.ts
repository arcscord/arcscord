import type { Client } from "../../client";
import type { ArcModel } from "../../model";
import type { AnyCommand } from "../definition/command.type";

/** Decides whether a client has the commands of a batch. It must be synchronous. */
export type ClientFilter<Model extends ArcModel = ArcModel> = (client: Client<Model>) => boolean;

/** Where the commands of a batch are available. Everywhere by default. */
export type CommandScope<Model extends ArcModel = ArcModel> = {
  /** IDs of the servers where the commands are published, instead of globally. */
  guilds?: readonly string[];
  /**
   * Names of the clients, or a filter. Both are checked for each interaction,
   * so they also cover the clients added later.
   */
  clients?: ClientFilter<Model> | readonly string[];
};

/** Commands loaded together. */
export type CommandBatch<Model extends ArcModel = ArcModel> = {
  readonly commands: readonly AnyCommand<Model>[];
  /**
   * Removes the commands from the App. Those which are running finish normally.
   * This does not unpublish them from Discord.
   */
  unload: () => void;
};
