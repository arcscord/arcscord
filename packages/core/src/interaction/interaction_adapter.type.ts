import type { Locale } from "discord-api-types/v10";
import type { Client } from "../client";
import type { CommandOptionType, DeferReplyOptions, NamedChoice } from "../command";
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

type IncomingBase<Model extends ArcModel, Interaction> = {
  /** Name of the command, without its subcommand. */
  readonly name: string;
  readonly interactionId: string;
  readonly interaction: Interaction;
  readonly user: Model["entities"]["user"];
  readonly userId: string;
  /** Server where the interaction happens. */
  readonly guildId: string | null;
  /** Server where the command is published, `null` when it is global. */
  readonly commandGuildId: string | null;
  readonly channelId: string;
  readonly locale: `${Locale}`;
  /** Context members specific to the adapter. */
  readonly context: Model["command"]["context"];
};

/** Options of a slash command. */
type IncomingOptions = {
  readonly subCommandGroup?: string;
  readonly subCommand?: string;
  /** Reads an option of the subcommand when there is one, otherwise of the command. */
  readOption: (name: string, type: CommandOptionType) => OptionReading;
};

/** Slash command received by a client, as read by an adapter. */
export type IncomingSlashCommand<Model extends ArcModel = ArcModel>
  = IncomingBase<Model, Model["command"]["interactions"]["slash"]> & IncomingOptions & {
    readonly type: "slash";
    readonly responder: InteractionResponder<Model>;
  };

/** Command picked in the menu of a user. */
export type IncomingUserCommand<Model extends ArcModel = ArcModel>
  = IncomingBase<Model, Model["command"]["interactions"]["user"]> & {
    readonly type: "user";
    readonly responder: InteractionResponder<Model>;
    readonly targetUser: Model["entities"]["user"];
    readonly targetMember: Model["entities"]["member"] | null;
  };

/** Command picked in the menu of a message. */
export type IncomingMessageCommand<Model extends ArcModel = ArcModel>
  = IncomingBase<Model, Model["command"]["interactions"]["message"]> & {
    readonly type: "message";
    readonly responder: InteractionResponder<Model>;
    readonly targetMessage: Model["entities"]["message"];
  };

/** Command to run, whatever its surface. */
export type IncomingCommand<Model extends ArcModel = ArcModel>
  = IncomingMessageCommand<Model> | IncomingSlashCommand<Model> | IncomingUserCommand<Model>;

/** Request for suggestions while a user fills an option. */
export type IncomingAutocomplete<Model extends ArcModel = ArcModel>
  = IncomingBase<Model, Model["command"]["interactions"]["autocomplete"]> & IncomingOptions & {
    readonly type: "autocomplete";
    /** Option being filled, with the text typed so far. */
    readonly focused: { readonly name: string; readonly value: string };
    /** Rejects when it fails, like the operations of a responder. */
    sendChoices: (choices: readonly NamedChoice<number | string>[]) => Promise<unknown>;
  };

/** Everything the core needs from an adapter to run commands. */
export type InteractionAdapter<Model extends ArcModel = ArcModel> = {
  /** Returns `undefined` when the event is not about a command. */
  readInteraction: (event: Model["event"], client: Client<Model>) => IncomingAutocomplete<Model> | IncomingCommand<Model> | undefined;
};
