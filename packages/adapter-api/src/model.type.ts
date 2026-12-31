import type { REST } from "@discordjs/rest";
import type { WebSocketManager } from "@discordjs/ws";
import type {
  APIAttachment,
  APIInteraction,
  APIInteractionDataResolvedChannel,
  APIInteractionDataResolvedGuildMember,
  APIMessage,
  APIRole,
  APIUser,
} from "discord-api-types/v10";

/** Library objects created by the adapter. Absent when provided from outside. */
export type ApiNative = {
  readonly rest?: REST;
  readonly ws?: WebSocketManager;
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
  event: { readonly name: "INTERACTION_CREATE"; readonly data: APIInteraction };
};
