import type {
  CommandOptionType,
  InteractionAdapter,
  InteractionResponder,
  OptionReading,
} from "@arcscord/core";
import type { ChatInputCommandInteraction } from "discord.js";
import type { DiscordJsModel } from "./model.type";
import { commandOptionTypes } from "@arcscord/core";

/** Reads and answers interactions with the native methods of Discord.js. */
export const interactionAdapter: InteractionAdapter<DiscordJsModel> = {
  readInteraction: ({ data: interaction }) => interaction.isChatInputCommand()
    ? {
        type: "slash",
        name: interaction.commandName,
        interactionId: interaction.id,
        interaction,
        user: interaction.user,
        userId: interaction.user.id,
        guildId: interaction.guildId,
        commandGuildId: interaction.commandGuildId,
        channelId: interaction.channelId,
        locale: interaction.locale,
        context: {
          channel: interaction.channel,
          guild: interaction.guild,
          member: interaction.member,
        },
        responder: createResponder(interaction),
        readOption: (name, type) => readOption(interaction, name, type),
      }
    : undefined,
};

function readOption(interaction: ChatInputCommandInteraction, name: string, type: CommandOptionType): OptionReading {
  const option = interaction.options.get(name);
  if (!option) {
    return { status: "missing" };
  }
  if (option.type !== commandOptionTypes[type]) {
    return { status: "type-mismatch" };
  }

  switch (type) {
    case "attachment":
      return readEntity(option.attachment);
    case "channel":
      return isNative(option.channel)
        ? { status: "found", value: option.channel, channelType: option.channel.type }
        : { status: "unresolved" };
    case "mentionable":
      return readEntity(option.user ?? (isNative(option.role) ? option.role : undefined));
    case "role":
      return readEntity(isNative(option.role) ? option.role : undefined);
    case "user":
      return readEntity(option.user);
    default:
      return { status: "found", value: option.value };
  }
}

function readEntity(value: object | null | undefined): OptionReading {
  return value ? { status: "found", value } : { status: "unresolved" };
}

/**
 * Discord.js gives the API object of a role or channel when its server is not
 * cached. Only its own objects have a `guild`.
 */
function isNative<Entity extends object>(entity: Entity | null | undefined): entity is Extract<Entity, { guild: unknown }> {
  return entity !== null && entity !== undefined && "guild" in entity;
}

/** Discord.js tracks the state, including the answers sent directly with the interaction. */
function createResponder(interaction: ChatInputCommandInteraction): InteractionResponder<DiscordJsModel> {
  return {
    get deferred() {
      return interaction.deferred;
    },
    get replied() {
      return interaction.replied;
    },
    reply: message => interaction.reply(message),
    editReply: message => interaction.editReply(message),
    followUp: message => interaction.followUp(message),
    deferReply: options => interaction.deferReply(options),
    fetchReply: () => interaction.fetchReply(),
  };
}
