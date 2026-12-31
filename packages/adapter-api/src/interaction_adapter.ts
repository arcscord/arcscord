import type {
  Client,
  CommandOptionType,
  IncomingAutocomplete,
  IncomingCommand,
  IncomingUserCommand,
  InteractionAdapter,
  OptionReading,
} from "@arcscord/core";
import type {
  APIApplicationCommandAutocompleteInteraction,
  APIChatInputApplicationCommandInteraction,
  APIMessageApplicationCommandInteraction,
  APIUserApplicationCommandInteraction,
} from "discord-api-types/v10";
import type { ApiModel } from "./model.type";
import { commandOptionTypes } from "@arcscord/core";
import { ApplicationCommandOptionType, ApplicationCommandType, InteractionType } from "discord-api-types/v10";
import { ApiResponder } from "./interaction_responder.class";

type SlashInteraction = APIApplicationCommandAutocompleteInteraction | APIChatInputApplicationCommandInteraction;
type CommandInteraction = APIMessageApplicationCommandInteraction | APIUserApplicationCommandInteraction | SlashInteraction;

/** Reads interactions from Discord API data, and answers them with the REST client. */
export const interactionAdapter: InteractionAdapter<ApiModel> = {
  readInteraction: ({ data: interaction }, client) => {
    if (interaction.type === InteractionType.ApplicationCommandAutocomplete) {
      return readAutocomplete(interaction, client);
    }
    if (interaction.type !== InteractionType.ApplicationCommand) {
      return undefined;
    }
    // Discord gives the type of the command inside the data.
    switch (interaction.data.type) {
      case ApplicationCommandType.ChatInput:
        return readSlashCommand(interaction as APIChatInputApplicationCommandInteraction, client);
      case ApplicationCommandType.User:
        return readUserCommand(interaction as APIUserApplicationCommandInteraction, client);
      case ApplicationCommandType.Message:
        return readMessageCommand(interaction as APIMessageApplicationCommandInteraction, client);
      default:
        return undefined;
    }
  },
};

function readSlashCommand(interaction: APIChatInputApplicationCommandInteraction, client: Client<ApiModel>): IncomingCommand<ApiModel> {
  const { options, ...path } = readPath(interaction);
  return {
    ...readBase(interaction),
    ...path,
    type: "slash",
    responder: new ApiResponder(interaction, client.rest),
    readOption: (name, type) => readOption(interaction, options, name, type),
  };
}

function readUserCommand(interaction: APIUserApplicationCommandInteraction, client: Client<ApiModel>): IncomingCommand<ApiModel> {
  const { resolved, target_id: targetId } = interaction.data;
  return {
    ...readBase(interaction),
    type: "user",
    responder: new ApiResponder(interaction, client.rest),
    targetUser: resolved.users[targetId],
    // Absent in private messages, or when the user is not in the server.
    targetMember: resolved.members?.[targetId] ?? null,
  };
}

function readMessageCommand(interaction: APIMessageApplicationCommandInteraction, client: Client<ApiModel>): IncomingCommand<ApiModel> {
  return {
    ...readBase(interaction),
    type: "message",
    responder: new ApiResponder(interaction, client.rest),
    targetMessage: interaction.data.resolved.messages[interaction.data.target_id],
  };
}

function readAutocomplete(
  interaction: APIApplicationCommandAutocompleteInteraction,
  client: Client<ApiModel>,
): IncomingAutocomplete<ApiModel> {
  const { options, ...path } = readPath(interaction);
  const focused = options.find(option => "focused" in option && option.focused);
  if (!focused || !("value" in focused)) {
    throw new Error("The autocomplete interaction has no focused option");
  }
  const responder = new ApiResponder(interaction, client.rest);
  return {
    ...readBase(interaction),
    ...path,
    type: "autocomplete",
    focused: { name: focused.name, value: String(focused.value) },
    readOption: (name, type) => readOption(interaction, options, name, type),
    sendChoices: choices => responder.sendChoices(choices),
  };
}

type BaseFields<Interaction> = Omit<IncomingUserCommand<ApiModel>, "interaction" | "responder" | "targetMember" | "targetUser" | "type"> & {
  readonly interaction: Interaction;
};

/** Everything which does not depend on the kind of command. */
function readBase<Interaction extends CommandInteraction>(interaction: Interaction): BaseFields<Interaction> {
  const member = interaction.member ?? null;
  // Discord sends the user in the member for a server, and alone elsewhere.
  const user = member?.user ?? interaction.user!;
  // Always sent for a command, but optional in the type of an autocomplete.
  const channel = interaction.channel!;

  return {
    name: interaction.data.name,
    interactionId: interaction.id,
    interaction,
    user,
    userId: user.id,
    guildId: interaction.guild_id ?? null,
    commandGuildId: interaction.data.guild_id ?? null,
    channelId: channel.id,
    locale: interaction.locale,
    context: { channel, member },
  };
}

type ReceivedOptions = NonNullable<SlashInteraction["data"]["options"]>;

/** Discord nests the options inside the subcommand, itself inside its group. */
function readPath({ data }: SlashInteraction): { subCommandGroup?: string; subCommand?: string; options: ReceivedOptions } {
  let options: ReceivedOptions = data.options ?? [];
  let subCommandGroup: string | undefined;
  let subCommand: string | undefined;

  if (options[0]?.type === ApplicationCommandOptionType.SubcommandGroup) {
    subCommandGroup = options[0].name;
    options = options[0].options;
  }
  if (options[0]?.type === ApplicationCommandOptionType.Subcommand) {
    subCommand = options[0].name;
    options = options[0].options ?? [];
  }
  return { subCommandGroup, subCommand, options };
}

function readOption(
  { data: { resolved } }: SlashInteraction,
  options: ReceivedOptions,
  name: string,
  type: CommandOptionType,
): OptionReading {
  const option = options.find(received => received.name === name);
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
