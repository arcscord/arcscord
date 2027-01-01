import type { ApiModel } from "@arcscord/adapter-api";
import type { DiscordJsModel } from "@arcscord/adapter-discordjs";
import { Buffer } from "node:buffer";
import * as api from "@arcscord/adapter-api";
import * as discordjs from "@arcscord/adapter-discordjs";
import { MessageFlags } from "discord-api-types/v10";
import { ButtonBuilder, ContainerBuilder } from "discord.js";
import { expectTypeOf, it } from "vitest";

it("sends the same message with both models", () => {
  const shared = [api.v2Message("Hello"), discordjs.v2Message(api.container("Hello"), new ContainerBuilder())] as const;
  for (const message of shared) {
    expectTypeOf(message).toExtend<ApiModel["command"]["reply"]>();
    expectTypeOf(message).toExtend<ApiModel["command"]["editReply"]>();
    expectTypeOf(message).toExtend<DiscordJsModel["command"]["reply"]>();
    expectTypeOf(message).toExtend<DiscordJsModel["command"]["editReply"]>();
  }
  discordjs.actionRow(new ButtonBuilder(), api.button({ customId: "a", label: "A", style: "primary" }));
});

it("accepts the options of each model, in every answer", () => {
  api.createCommand({
    name: "a",
    description: "",
    run: async (ctx) => {
      await ctx.reply(api.v2Message({ allowed_mentions: { parse: [] }, flags: MessageFlags.Ephemeral }, "Hello"));
      await ctx.editReply(api.v2Message({ attachments: [], content: null, embeds: [] }, "Hello"));
      await ctx.followUp(api.v2Message({ files: [{ name: "a.txt", data: "" }] }, "Hello"));
    },
  });
  discordjs.createCommand({
    name: "a",
    description: "",
    run: async (ctx) => {
      await ctx.reply(discordjs.v2Message({ allowedMentions: { parse: [] }, flags: "Ephemeral" }, "Hello"));
      await ctx.editReply(discordjs.v2Message({ attachments: [], content: null, embeds: [] }, "Hello"));
      await ctx.followUp(discordjs.v2Message({ files: [Buffer.from("")] }, "Hello"));
    },
  });
});

it("refuses other options", () => {
  // @ts-expect-error this option has another name in Discord.js.
  discordjs.v2Message({ allowed_mentions: { parse: [] } }, "Hello");
  // @ts-expect-error this option has another name in the API.
  api.v2Message({ allowedMentions: { parse: [] } }, "Hello");
  // @ts-expect-error Components V2 replaces the content.
  api.v2Message({ content: "Hello" }, "Hello");
  // @ts-expect-error `deferReply` and `reply` already handle this.
  discordjs.v2Message({ withResponse: true }, "Hello");
});
