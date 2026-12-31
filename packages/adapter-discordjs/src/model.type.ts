import type { APIInteractionGuildMember } from "discord-api-types/v10";
import type {
  Attachment,
  ChatInputCommandInteraction,
  Client as DiscordClient,
  Guild,
  GuildBasedChannel,
  GuildMember,
  Interaction,
  InteractionEditReplyOptions,
  InteractionReplyOptions,
  Message,
  Role,
  User,
} from "discord.js";

/** Discord.js reply. Use `ctx.fetchReply()` to get the message. */
export type DiscordJsReply = Omit<InteractionReplyOptions, "ephemeral" | "fetchReply" | "withResponse">;

/** Native Discord.js objects provided by this adapter. */
export type DiscordJsModel = {
  id: "discordjs";
  native: DiscordClient;
  entities: {
    attachment: Attachment;
    channel: GuildBasedChannel;
    member: GuildMember;
    message: Message;
    role: Role;
    user: User;
  };
  command: {
    interaction: ChatInputCommandInteraction;
    context: {
      /** Absent from the cache in some cases, such as a private message. */
      readonly channel: ChatInputCommandInteraction["channel"];
      /** `null` in private messages, and when the bot is not in the server. */
      readonly guild: Guild | null;
      /** API data when the server is not cached. */
      readonly member: GuildMember | APIInteractionGuildMember | null;
    };
    guildContext: { readonly member: GuildMember | APIInteractionGuildMember };
    reply: DiscordJsReply;
    editReply: InteractionEditReplyOptions;
  };
  event: { readonly name: "interactionCreate"; readonly data: Interaction };
};
