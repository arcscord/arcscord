import type { RestFile } from "@arcscord/core";
import type { REST } from "@discordjs/rest";
import type { WebSocketManager } from "@discordjs/ws";
import type {
  APIApplicationCommandAutocompleteInteraction,
  APIAttachment,
  APIChatInputApplicationCommandInteraction,
  APIInteraction,
  APIInteractionDataResolvedChannel,
  APIInteractionDataResolvedGuildMember,
  APIInteractionGuildMember,
  APIInteractionResponseCallbackData,
  APIMessage,
  APIMessageApplicationCommandInteraction,
  APIRole,
  APIUser,
  APIUserApplicationCommandInteraction,
  RESTPatchAPIInteractionOriginalResponseJSONBody,
} from "discord-api-types/v10";

/** Library objects created by the adapter. Absent when provided from outside. */
export type ApiNative = {
  readonly rest?: REST;
  readonly ws?: WebSocketManager;
};

/** Accepts builders, such as those of `@discordjs/builders`, in place of JSON objects. */
type WithBuilders<Message extends { components?: unknown; embeds?: unknown }>
  = Omit<Message, "components" | "embeds"> & {
    [Key in "components" | "embeds"]?: BuildableList<Message[Key]>;
  };

type BuildableList<List> = List extends readonly (infer Item)[]
  ? readonly (Item | { toJSON: () => Item })[]
  : List;

/** Discord API message, with its files and optional builders. */
export type ApiReply = WithBuilders<APIInteractionResponseCallbackData> & {
  files?: readonly RestFile[];
};

/** Changes to a Discord API message. */
export type ApiEditReply = WithBuilders<RESTPatchAPIInteractionOriginalResponseJSONBody> & {
  files?: readonly RestFile[];
};

/** Raw Discord API data. Channels and members are partial, as Discord sends them. */
export type ApiModel = {
  id: "api";
  native: ApiNative;
  entities: {
    attachment: APIAttachment;
    channel: APIInteractionDataResolvedChannel;
    member: APIInteractionDataResolvedGuildMember;
    message: APIMessage;
    role: APIRole;
    user: APIUser;
  };
  command: {
    interactions: {
      autocomplete: APIApplicationCommandAutocompleteInteraction;
      message: APIMessageApplicationCommandInteraction;
      slash: APIChatInputApplicationCommandInteraction;
      user: APIUserApplicationCommandInteraction;
    };
    context: {
      /** Partial channel, as Discord sends it. */
      readonly channel: APIChatInputApplicationCommandInteraction["channel"];
      readonly member: APIInteractionGuildMember | null;
    };
    guildContext: { readonly member: APIInteractionGuildMember };
    reply: ApiReply;
    editReply: ApiEditReply;
  };
  event: { readonly name: "INTERACTION_CREATE"; readonly data: APIInteraction };
};
