import type { LocaleString } from "discord-api-types/v10";
import type { Client } from "../client";
import type { CommandOptionType, DeferReplyOptions } from "../command";
import type { ArcModel } from "../model";

/** Option of a received command, as read by an adapter. */
export type OptionReading
  = | { readonly status: "missing" }
    | {
      readonly status: "found";
      readonly value: unknown;
      /** Discord type of the channel, for a channel option. */
      readonly channelType?: number;
    }
  /** Discord did not provide enough data to build the entity. */
    | { readonly status: "unresolved" }
  /** Discord sent another type of option, usually because the published command is outdated. */
    | { readonly status: "type-mismatch" };

/**
 * Answers one interaction. Operations reject when they fail; the core turns
 * these errors into results.
 */
export type InteractionResponder<Model extends ArcModel = ArcModel> = {
  readonly deferred: boolean;
  readonly replied: boolean;
  reply: (message: Model["command"]["reply"]) => Promise<unknown>;
  editReply: (message: Model["command"]["editReply"]) => Promise<unknown>;
  followUp: (message: Model["command"]["reply"]) => Promise<unknown>;
  deferReply: (options: DeferReplyOptions) => Promise<unknown>;
  fetchReply: () => Promise<Model["entities"]["message"]>;
};

/** Slash command received by a client, as read by an adapter. */
export type IncomingCommand<Model extends ArcModel = ArcModel> = {
  readonly name: string;
  readonly interactionId: string;
  readonly interaction: Model["command"]["interactions"]["slash"];
  readonly user: Model["entities"]["user"];
  readonly userId: string;
  readonly guildId: string | null;
  readonly channelId: string;
  readonly locale: LocaleString;
  /** Context members specific to the adapter. */
  readonly context: Model["command"]["context"];
  readonly responder: InteractionResponder<Model>;
  readOption: (name: string, type: CommandOptionType) => OptionReading;
};

/** Everything the core needs from an adapter to run commands. */
export type InteractionAdapter<Model extends ArcModel = ArcModel> = {
  /** Returns `undefined` when the event is not a slash command. */
  readCommand: (event: Model["event"], client: Client<Model>) => IncomingCommand<Model> | undefined;
};
