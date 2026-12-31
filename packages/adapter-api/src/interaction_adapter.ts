import type { CommandOptionType, InteractionAdapter, OptionReading } from "@arcscord/core";
import type { APIChatInputApplicationCommandInteraction, APIInteraction } from "discord-api-types/v10";
import type { ApiModel } from "./model.type";
import { commandOptionTypes } from "@arcscord/core";
import { ApplicationCommandType, InteractionType } from "discord-api-types/v10";
import { ApiResponder } from "./interaction_responder.class";

/** Reads interactions from Discord API data, and answers them with the REST client. */
export const interactionAdapter: InteractionAdapter<ApiModel> = {
  readInteraction: ({ data: interaction }, client) => {
    if (!isSlashCommand(interaction)) {
      return undefined;
    }
    const member = interaction.member ?? null;
    // Discord sends the user in the member for a server, and alone elsewhere.
    const user = member?.user ?? interaction.user!;

    return {
      type: "slash",
      name: interaction.data.name,
      interactionId: interaction.id,
      interaction,
      user,
      userId: user.id,
      guildId: interaction.guild_id ?? null,
      commandGuildId: interaction.data.guild_id ?? null,
      channelId: interaction.channel.id,
      locale: interaction.locale,
      context: { channel: interaction.channel, member },
      responder: new ApiResponder(interaction, client.rest),
      readOption: (name, type) => readOption(interaction, name, type),
    };
  },
};

function isSlashCommand(interaction: APIInteraction): interaction is APIChatInputApplicationCommandInteraction {
  return interaction.type === InteractionType.ApplicationCommand
    && interaction.data.type === ApplicationCommandType.ChatInput;
}

function readOption(
  { data: { options, resolved } }: APIChatInputApplicationCommandInteraction,
  name: string,
  type: CommandOptionType,
): OptionReading {
  const option = options?.find(received => received.name === name);
  if (!option) {
    return { status: "missing" };
  }
  if (option.type !== commandOptionTypes[type] || !("value" in option)) {
    return { status: "type-mismatch" };
  }

  // Entities are given apart, by ID.
  const id = String(option.value);
  switch (type) {
    case "attachment":
      return readEntity(resolved?.attachments?.[id]);
    case "channel": {
      const channel = resolved?.channels?.[id];
      return channel ? { status: "found", value: channel, channelType: channel.type } : { status: "unresolved" };
    }
    case "mentionable":
      return readEntity(resolved?.users?.[id] ?? resolved?.roles?.[id]);
    case "role":
      return readEntity(resolved?.roles?.[id]);
    case "user":
      return readEntity(resolved?.users?.[id]);
    default:
      return { status: "found", value: option.value };
  }
}

function readEntity(value: object | undefined): OptionReading {
  return value ? { status: "found", value } : { status: "unresolved" };
}
