import type {
  CommandOptionType,
  IncomingAutocomplete,
  IncomingCommand,
  IncomingUserCommand,
  InteractionAdapter,
  InteractionResponder,
  OptionReading,
} from "@arcscord/core";
import type {
  AutocompleteInteraction,
  ChatInputCommandInteraction,
  MessageContextMenuCommandInteraction,
  UserContextMenuCommandInteraction,
} from "discord.js";
import type { DiscordJsModel } from "./model.type";
import { commandOptionTypes } from "@arcscord/core";

type SlashInteraction = AutocompleteInteraction | ChatInputCommandInteraction;
type RepliableInteraction = ChatInputCommandInteraction | MessageContextMenuCommandInteraction | UserContextMenuCommandInteraction;

/** Reads and answers interactions with the native methods of Discord.js. */
export const interactionAdapter: InteractionAdapter<DiscordJsModel> = {
  readInteraction: ({ data: interaction }) => {
    if (interaction.isChatInputCommand()) {
      return readSlashCommand(interaction);
    }
    if (interaction.isUserContextMenuCommand()) {
      return readUserCommand(interaction);
    }
    if (interaction.isMessageContextMenuCommand()) {
      return readMessageCommand(interaction);
    }
    return interaction.isAutocomplete() ? readAutocomplete(interaction) : undefined;
  },
};

function readSlashCommand(interaction: ChatInputCommandInteraction): IncomingCommand<DiscordJsModel> {
  return {
    ...readBase(interaction),
    ...readPath(interaction),
    type: "slash",
    responder: createResponder(interaction),
    readOption: (name, type) => readOption(interaction, name, type),
  };
}

function readUserCommand(interaction: UserContextMenuCommandInteraction): IncomingCommand<DiscordJsModel> {
  return {
    ...readBase(interaction),
    type: "user",
    responder: createResponder(interaction),
    targetUser: interaction.targetUser,
    targetMember: interaction.targetMember,
  };
}

function readMessageCommand(interaction: MessageContextMenuCommandInteraction): IncomingCommand<DiscordJsModel> {
  return {
    ...readBase(interaction),
    type: "message",
    responder: createResponder(interaction),
    targetMessage: interaction.targetMessage,
  };
}

function readAutocomplete(interaction: AutocompleteInteraction): IncomingAutocomplete<DiscordJsModel> {
  const { name, value } = interaction.options.getFocused(true);
  return {
    ...readBase(interaction),
    ...readPath(interaction),
    type: "autocomplete",
    focused: { name, value: String(value) },
    readOption: (option, type) => readOption(interaction, option, type),
    sendChoices: choices => interaction.respond(choices),
  };
}

type BaseFields<Interaction> = Omit<IncomingUserCommand<DiscordJsModel>, "interaction" | "responder" | "targetMember" | "targetUser" | "type"> & {
  readonly interaction: Interaction;
};

/** Everything which does not depend on the kind of command. */
function readBase<Interaction extends AutocompleteInteraction | RepliableInteraction>(interaction: Interaction): BaseFields<Interaction> {
  return {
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
  };
}

function readPath({ options }: SlashInteraction): { subCommandGroup?: string; subCommand?: string } {
  return {
    subCommandGroup: options.getSubcommandGroup(false) ?? undefined,
    subCommand: options.getSubcommand(false) ?? undefined,
  };
}

function readOption(interaction: SlashInteraction, name: string, type: CommandOptionType): OptionReading {
  // Discord.js already looks inside the subcommand.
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
function createResponder(interaction: RepliableInteraction): InteractionResponder<DiscordJsModel> {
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
