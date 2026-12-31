import type {
  Attachment,
  Channel,
  Client as DiscordClient,
  GuildMember,
  Interaction,
  Message,
  Role,
  User,
} from "discord.js";

/** Native Discord.js objects provided by this adapter. */
export type DiscordJsModel = {
  id: "discordjs";
  native: DiscordClient;
  entities: {
    attachment: Attachment;
    channel: Channel;
    member: GuildMember;
    message: Message;
    role: Role;
    user: User;
  };
  event: { readonly name: "interactionCreate"; readonly data: Interaction };
};
