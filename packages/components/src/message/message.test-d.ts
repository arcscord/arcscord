import type {
  APIInteractionResponseCallbackData,
  APIMessageTopLevelComponent,
  RESTPatchAPIChannelMessageJSONBody,
  RESTPostAPIChannelMessageJSONBody,
} from "discord-api-types/v10";
import type {
  InteractionEditReplyOptions,
  InteractionReplyOptions,
  MessageCreateOptions,
  MessageEditOptions,
} from "discord.js";
import type { MessageV2Payload } from "./message";
import { MessageFlags } from "discord-api-types/v10";
import { ButtonBuilder, ContainerBuilder, MessageFlagsBitField, TextDisplayBuilder } from "discord.js";
import { describe, expectTypeOf, it } from "vitest";
import { createV2Message, v2Message } from "./message";

describe("v2Message public types", () => {
  it("returns a body accepted by Discord.js and by the Discord API", () => {
    const body = v2Message(new ContainerBuilder().addTextDisplayComponents(new TextDisplayBuilder().setContent("Hello")));
    expectTypeOf(body).toEqualTypeOf<MessageV2Payload>();
    expectTypeOf(body.components).toEqualTypeOf<APIMessageTopLevelComponent[]>();
    expectTypeOf(body).toExtend<InteractionReplyOptions>();
    expectTypeOf(body).toExtend<InteractionEditReplyOptions>();
    expectTypeOf(body).toExtend<MessageCreateOptions>();
    expectTypeOf(body).toExtend<MessageEditOptions>();
    expectTypeOf(body).toExtend<APIInteractionResponseCallbackData>();
    expectTypeOf(body).toExtend<RESTPostAPIChannelMessageJSONBody>();
    expectTypeOf(body).toExtend<RESTPatchAPIChannelMessageJSONBody>();
  });

  it("keeps the type of message options", () => {
    const reply: InteractionReplyOptions = v2Message({ ephemeral: true, allowedMentions: { parse: ["users"] } }, "Hello");
    const edit: MessageEditOptions = v2Message({ allowedMentions: { parse: [] } }, "Hello");
    const migration: MessageEditOptions = v2Message({ content: null, embeds: [] }, "Hello");
    expectTypeOf(v2Message({ tts: true }, "Hello").tts).toEqualTypeOf<true>();
    expectTypeOf(v2Message({ flags: "Ephemeral" }, "Hello").flags).toEqualTypeOf<number>();
    v2Message({ flags: [MessageFlags.Ephemeral, new MessageFlagsBitField()] }, "Hello");
    void [reply, edit, migration];
  });

  it("refuses legacy fields and misplaced components", () => {
    // @ts-expect-error Components V2 messages have no content.
    v2Message({ content: "Legacy" }, "Hello");
    // @ts-expect-error Components V2 messages have no embeds.
    v2Message({ embeds: [{ title: "Legacy" }] }, "Hello");
    // @ts-expect-error Components are positional arguments.
    v2Message({ components: ["Hello"] }, "Hello");
    // @ts-expect-error A button needs an action row.
    v2Message(new ButtonBuilder(), "Hello");
    // @ts-expect-error Options alone do not make a message.
    v2Message({ tts: true });
  });
});

describe("createV2Message public types", () => {
  it("checks the options of a Discord.js message", () => {
    const message = createV2Message<InteractionReplyOptions>();
    const reply: InteractionReplyOptions = message({ flags: MessageFlags.Ephemeral, allowedMentions: { parse: ["users"] } }, "Hello");
    expectTypeOf(message({ withResponse: true }, "Hello").withResponse).toEqualTypeOf<true>();
    expectTypeOf(message("Hello")).toEqualTypeOf<MessageV2Payload>();
    const edit: MessageEditOptions = createV2Message<MessageEditOptions>()({ content: null, files: [] }, "Hello");
    // @ts-expect-error This option is misspelled.
    message({ allowedMention: { parse: [] } }, "Hello");
    // @ts-expect-error This option belongs to the Discord API.
    message({ allowed_mentions: { parse: [] } }, "Hello");
    // @ts-expect-error Components V2 messages have no content.
    message({ content: "Legacy" }, "Hello");
    void [reply, edit];
  });

  it("checks the options of a Discord API message", () => {
    const message = createV2Message<RESTPostAPIChannelMessageJSONBody>();
    const body: RESTPostAPIChannelMessageJSONBody = message({ allowed_mentions: { parse: [] }, flags: MessageFlags.SuppressNotifications }, "Hello");
    // @ts-expect-error This option belongs to Discord.js.
    message({ allowedMentions: { parse: [] } }, "Hello");
    void body;
  });
});
