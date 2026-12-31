import type { ApiCommand, ApiModel } from "@arcscord/adapter-api";
import type { DiscordJsCommand } from "@arcscord/adapter-discordjs";
import type { CommandMiddlewareRun, OptionsList, OptionValues, ReplyResult } from "@arcscord/core";
import type {
  APIAttachment,
  APIInteractionDataResolvedChannel,
  APIInteractionGuildMember,
  APIMessage,
  APIRole,
  APIUser,
} from "discord-api-types/v10";
import type { Attachment, Guild, GuildBasedChannel, GuildMember, Message, Role, User } from "discord.js";
import * as api from "@arcscord/adapter-api";
import * as discordjs from "@arcscord/adapter-discordjs";
import { MessageFlags } from "discord-api-types/v10";
import { EmbedBuilder } from "discord.js";
import { describe, expectTypeOf, it } from "vitest";

const entities = {
  user: { type: "user", description: "", required: true },
  role: { type: "role", description: "", required: true },
  channel: { type: "channel", description: "", channel_types: ["guildText"], required: true },
  mentionable: { type: "mentionable", description: "", required: true },
  attachment: { type: "attachment", description: "" },
} as const satisfies OptionsList;

class NativeSession extends discordjs.CommandMiddleware {
  readonly name = "session";

  run(ctx: Parameters<discordjs.CommandMiddleware["run"]>[0]): CommandMiddlewareRun<{ tag: string }> {
    return this.next({ tag: ctx.user.tag });
  }
}

class NativeGuard extends discordjs.CommandMiddleware {
  readonly name = "guard";

  async run(): Promise<CommandMiddlewareRun<number>> {
    return Math.random() > 0.5 ? this.next(1) : this.cancel();
  }
}

class ApiSession extends api.CommandMiddleware {
  readonly name = "session";

  run(ctx: Parameters<api.CommandMiddleware["run"]>[0]): CommandMiddlewareRun<string> {
    return this.next(ctx.user.username);
  }
}

describe("options", () => {
  it("resolves entities of each model", () => {
    discordjs.createCommand({
      name: "a",
      description: "",
      options: entities,
      run: (ctx) => {
        expectTypeOf(ctx.options).toEqualTypeOf<{
          readonly user: User;
          readonly role: Role;
          readonly channel: GuildBasedChannel;
          readonly mentionable: Role | User;
          readonly attachment: Attachment | undefined;
        }>();
      },
    });
    api.createCommand({
      name: "a",
      description: "",
      options: entities,
      run: (ctx) => {
        expectTypeOf(ctx.options).toEqualTypeOf<{
          readonly user: APIUser;
          readonly role: APIRole;
          readonly channel: APIInteractionDataResolvedChannel;
          readonly mentionable: APIRole | APIUser;
          readonly attachment: APIAttachment | undefined;
        }>();
      },
    });
  });

  it("infers primitives, choices and requirement from an inline definition", () => {
    api.createCommand({
      name: "a",
      description: "",
      options: {
        text: { type: "string", description: "", required: true },
        flag: { type: "boolean", description: "", required: false },
        ratio: { type: "number", description: "", min_value: 0 },
        list: { type: "string", description: "", choices: ["red", "blue"], required: true },
        record: { type: "integer", description: "", choices: { one: 1, two: 2 } },
        named: { type: "number", description: "", choices: [{ name: "Half", value: 0.5 }, 1], required: true },
      },
      run: (ctx) => {
        expectTypeOf(ctx.options.text).toEqualTypeOf<string>();
        expectTypeOf(ctx.options.flag).toEqualTypeOf<boolean | undefined>();
        expectTypeOf(ctx.options.ratio).toEqualTypeOf<number | undefined>();
        expectTypeOf(ctx.options.list).toEqualTypeOf<"blue" | "red">();
        expectTypeOf(ctx.options.record).toEqualTypeOf<1 | 2 | undefined>();
        expectTypeOf(ctx.options.named).toEqualTypeOf<0.5 | 1>();
        // @ts-expect-error unknown option.
        void ctx.options.missing;
      },
    });
  });

  it("accepts broadly typed options", () => {
    const options: OptionsList = {};
    api.createCommand({
      name: "a",
      description: "",
      options,
      run: ctx => expectTypeOf(ctx.options).toEqualTypeOf<OptionValues<ApiModel, OptionsList>>(),
    });
  });

  it("has no option by default", () => {
    api.createCommand({
      name: "a",
      description: "",
      run: ({ options }) => expectTypeOf(options).toEqualTypeOf<OptionValues<ApiModel, Record<never, never>>>(),
    });
  });

  it("refuses invalid options", () => {
    // @ts-expect-error unknown type.
    api.createCommand({
      name: "a",
      description: "",
      options: { a: { type: "nope", description: "" } },
      run: () => {},
    });
    // @ts-expect-error choices of another type.
    api.createCommand({
      name: "a",
      description: "",
      options: { a: { type: "string", description: "", choices: [1] } },
      run: () => {},
    });
  });
});

describe("definition", () => {
  it("infers the same types from the grouped form", () => {
    const command = discordjs.createCommand({
      slash: { name: "grouped", description: "", options: entities },
      use: [new NativeSession()],
      run: (ctx) => {
        expectTypeOf(ctx.options.user).toEqualTypeOf<User>();
        expectTypeOf(ctx.additional.session).toEqualTypeOf<{ tag: string }>();
        return ctx.ok();
      },
    });
    expectTypeOf(command.slash.name).toEqualTypeOf<"grouped">();
  });

  it("refuses an incomplete or ambiguous definition", () => {
    // @ts-expect-error the description is missing.
    api.createCommand({ name: "a", run: () => {} });
    // @ts-expect-error both forms.
    api.createCommand({ name: "a", description: "", slash: { name: "a", description: "" }, run: () => {} });
    // @ts-expect-error other surfaces are not supported yet.
    api.createCommand({ name: "a", description: "", user: { name: "A" }, run: () => {} });
    // @ts-expect-error unknown permission.
    api.createCommand({ name: "a", description: "", defaultMemberPermissions: "Nope", run: () => {} });
    // @ts-expect-error autocomplete is not supported yet.
    api.createCommand({ name: "a", description: "", options: { a: { type: "string", description: "", autocomplete: true } }, run: () => {} });
    // @ts-expect-error a command returns a string, true or a Result.
    api.createCommand({ name: "a", description: "", run: () => 1 });
  });

  it("keeps the models apart", () => {
    const run = (): void => {};
    const native = discordjs.createCommand({ name: "a", description: "", options: entities, use: [new NativeSession()], run });
    const light = api.createCommand({ name: "a", description: "", options: entities, use: [new ApiSession()], run });

    expectTypeOf(native).toExtend<DiscordJsCommand>();
    expectTypeOf(light).toExtend<ApiCommand>();
    expectTypeOf(native).not.toExtend<ApiCommand>();
    expectTypeOf(light).not.toExtend<DiscordJsCommand>();
    // @ts-expect-error middleware of another model.
    api.createCommand({ name: "a", description: "", use: [new NativeSession()], run });
  });
});

describe("context", () => {
  it("exposes the values of middlewares", () => {
    discordjs.createCommand({
      name: "a",
      description: "",
      use: [new NativeSession(), new NativeGuard()],
      run: ctx => expectTypeOf(ctx.additional).toEqualTypeOf<{
        readonly session: { tag: string };
        readonly guard: number;
      }>(),
    });
  });

  it("narrows the context in a server", () => {
    discordjs.createCommand({
      name: "a",
      description: "",
      options: entities,
      run: (ctx) => {
        expectTypeOf(ctx.guildId).toEqualTypeOf<string | null>();
        expectTypeOf(ctx.guild).toEqualTypeOf<Guild | null>();
        if (!ctx.inGuild()) {
          expectTypeOf(ctx.guildId).toEqualTypeOf<string | null>();
          return;
        }
        expectTypeOf(ctx.guildId).toEqualTypeOf<string>();
        expectTypeOf(ctx.guild).toEqualTypeOf<Guild | null>();
        expectTypeOf(ctx.member).toExtend<GuildMember | APIInteractionGuildMember>();
        expectTypeOf(ctx.options.user).toEqualTypeOf<User>();
      },
    });
    api.createCommand({
      name: "a",
      description: "",
      run: (ctx) => {
        // @ts-expect-error the API does not provide the server.
        void ctx.guild;
        expectTypeOf(ctx.member).toEqualTypeOf<APIInteractionGuildMember | null>();
        if (ctx.inGuild()) {
          expectTypeOf(ctx.member).toEqualTypeOf<APIInteractionGuildMember>();
          expectTypeOf(ctx.guildId).toEqualTypeOf<string>();
        }
        return ctx.locale === "fr" ? "French" : true;
      },
    });
  });

  it("accepts the messages of each model", () => {
    const embed = new EmbedBuilder();
    discordjs.createCommand({
      name: "a",
      description: "",
      run: async (ctx) => {
        await ctx.deferReply({ flags: MessageFlags.Ephemeral });
        await ctx.reply("text", { flags: "Ephemeral" });
        await ctx.reply({ embeds: [embed, { title: "JSON" }], files: ["./a.png"], allowedMentions: { parse: [] } });
        await ctx.editReply({ content: null, embeds: [embed] });
        // @ts-expect-error API format.
        await ctx.reply({ allowed_mentions: { parse: [] } });
        // @ts-expect-error the message comes from fetchReply().
        await ctx.reply({ content: "", withResponse: true });
        expectTypeOf(ctx.fetchReply()).toEqualTypeOf<Promise<ReplyResult<Message>>>();
        return ctx.followUp("text");
      },
    });
    api.createCommand({
      name: "a",
      description: "",
      run: async (ctx) => {
        await ctx.reply("text", { flags: MessageFlags.Ephemeral });
        await ctx.reply({ embeds: [embed, { title: "JSON" }], files: [{ name: "a", data: "" }], allowed_mentions: { parse: [] } });
        await ctx.editReply({ content: null, embeds: [embed] });
        // @ts-expect-error Discord.js format.
        await ctx.reply({ allowedMentions: { parse: [] } });
        expectTypeOf(ctx.fetchReply()).toEqualTypeOf<Promise<ReplyResult<APIMessage>>>();
        return ctx.followUp("text");
      },
    });
  });
});
