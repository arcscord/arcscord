import type { ApiCommand, ApiModel } from "@arcscord/adapter-api";
import type { DiscordJsCommand } from "@arcscord/adapter-discordjs";
import type { CommandMiddlewareRun, OptionsList, OptionValues, ReplyResult } from "@arcscord/core";
import type {
  APIAttachment,
  APIInteractionDataResolvedChannel,
  APIInteractionDataResolvedGuildMember,
  APIInteractionGuildMember,
  APIMessage,
  APIRole,
  APIUser,
} from "discord-api-types/v10";
import type { Attachment, AutocompleteInteraction, ChatInputCommandInteraction, Guild, GuildBasedChannel, GuildMember, Message, Role, User, UserContextMenuCommandInteraction } from "discord.js";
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
    api.createCommand({
      name: "a",
      description: "",
      // @ts-expect-error unknown type.
      options: { a: { type: "nope", description: "" } },
      run: () => {},
    });
    api.createCommand({
      name: "a",
      description: "",
      // @ts-expect-error choices of another type.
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
    // @ts-expect-error unknown permission.
    api.createCommand({ name: "a", description: "", defaultMemberPermissions: "Nope", run: () => {} });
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

describe("menus", () => {
  it("adds the menus to a slash command", () => {
    const command = discordjs.createCommand({
      name: "avatar",
      description: "",
      options: { user: { type: "user", description: "" } },
      user: { name: "Avatar" },
      message: { name: "Author avatar" },
      use: [new NativeSession()],
      run: (ctx) => {
        expectTypeOf(ctx.additional.session).toEqualTypeOf<{ tag: string }>();
        expectTypeOf(ctx.type).toEqualTypeOf<"message" | "slash" | "user">();
        switch (ctx.type) {
          case "slash":
            expectTypeOf(ctx.options.user).toEqualTypeOf<User | undefined>();
            expectTypeOf(ctx.interaction).toEqualTypeOf<ChatInputCommandInteraction>();
            break;
          case "user":
            expectTypeOf(ctx.targetUser).toEqualTypeOf<User>();
            expectTypeOf(ctx.targetMember).toEqualTypeOf<APIInteractionDataResolvedGuildMember | GuildMember | null>();
            expectTypeOf(ctx.interaction).toEqualTypeOf<UserContextMenuCommandInteraction>();
            break;
          case "message":
            expectTypeOf(ctx.targetMessage).toEqualTypeOf<Message>();
        }
        return ctx.reply("");
      },
    });
    expectTypeOf(command.slash.name).toEqualTypeOf<"avatar">();
  });

  it("only offers the declared surfaces", () => {
    discordjs.createCommand({
      name: "a",
      description: "",
      run: ctx => expectTypeOf(ctx.type).toEqualTypeOf<"slash">(),
    });
    discordjs.createCommand({
      slash: { name: "a", description: "" },
      user: { name: "A" },
      run: ctx => expectTypeOf(ctx.type).toEqualTypeOf<"slash" | "user">(),
    });
    api.createCommand({
      user: { name: "A" },
      run: (ctx) => {
        expectTypeOf(ctx.type).toEqualTypeOf<"user">();
        expectTypeOf(ctx.targetUser).toEqualTypeOf<APIUser>();
        expectTypeOf(ctx.targetMember).toEqualTypeOf<APIInteractionDataResolvedGuildMember | null>();
        // @ts-expect-error a menu has no option.
        void ctx.options;
        if (ctx.inGuild()) {
          expectTypeOf(ctx.guildId).toEqualTypeOf<string>();
          expectTypeOf(ctx.targetUser).toEqualTypeOf<APIUser>();
        }
      },
    });
    api.createCommand({
      message: { name: "A" },
      use: [new ApiSession()],
      run: (ctx) => {
        expectTypeOf(ctx.targetMessage).toEqualTypeOf<APIMessage>();
        expectTypeOf(ctx.additional.session).toEqualTypeOf<string>();
      },
    });
    api.createCommand({
      user: { name: "A" },
      message: { name: "B" },
      run: ctx => expectTypeOf(ctx.type).toEqualTypeOf<"message" | "user">(),
    });
  });

  it("refuses an invalid menu", () => {
    // @ts-expect-error no surface.
    api.createCommand({ run: () => {} });
    // @ts-expect-error a menu has no option.
    api.createCommand({ user: { name: "A" }, options: {}, run: () => {} });
  });
});

describe("subcommands", () => {
  const ban = discordjs.createSubCommand({
    name: "ban",
    description: "",
    options: entities,
    use: [new NativeSession()],
    defer: "ephemeral",
    run: (ctx) => {
      expectTypeOf(ctx.type).toEqualTypeOf<"slash">();
      expectTypeOf(ctx.options.user).toEqualTypeOf<User>();
      expectTypeOf(ctx.additional.session).toEqualTypeOf<{ tag: string }>();
    },
  });
  const light = api.createSubCommand({ name: "light", description: "", run: () => {} });

  it("gathers subcommands and groups", () => {
    const command = discordjs.createCommand({
      name: "mod",
      description: "",
      defaultMemberPermissions: "BanMembers",
      subCommands: [ban],
      subCommandGroups: { config: { description: "", subCommands: [ban] } },
    });
    expectTypeOf(command).toExtend<DiscordJsCommand>();
    expectTypeOf(command.slash.name).toEqualTypeOf<"mod">();
    expectTypeOf(ban.name).toEqualTypeOf<"ban">();
    api.createCommand({ name: "mod", description: "", subCommandGroups: { config: { description: "", subCommands: [light] } } });
  });

  it("refuses an invalid parent", () => {
    // @ts-expect-error subcommand of another model.
    discordjs.createCommand({ name: "mod", description: "", subCommands: [light] });
    // @ts-expect-error subcommand of another model, in a group.
    discordjs.createCommand({ name: "mod", description: "", subCommandGroups: { config: { description: "", subCommands: [light] } } });
    // @ts-expect-error a parent does not run.
    discordjs.createCommand({ name: "mod", description: "", subCommands: [ban], run: () => {} });
    // @ts-expect-error a parent has no option.
    discordjs.createCommand({ name: "mod", description: "", subCommands: [ban], options: entities });
    // @ts-expect-error a parent has no menu.
    discordjs.createCommand({ name: "mod", description: "", subCommands: [ban], user: { name: "A" } });
    // @ts-expect-error permissions belong to the parent.
    api.createSubCommand({ name: "a", description: "", defaultMemberPermissions: "BanMembers", run: () => {} });
    // A subcommand cannot be loaded alone, nor a command be nested.
    expectTypeOf(ban).not.toExtend<DiscordJsCommand>();
    const command = discordjs.createCommand({ name: "a", description: "", run: () => {} });
    expectTypeOf(command).not.toExtend<discordjs.DiscordJsSubCommand>();
  });
});

describe("autocomplete", () => {
  const suggested = { type: "string", description: "", autocomplete: true } as const;

  it("gives each handler the context of its option", () => {
    discordjs.createCommand({
      name: "search",
      description: "",
      options: {
        anime: { type: "string", description: "", autocomplete: true, required: true },
        episode: { type: "integer", description: "", autocomplete: true },
        kind: { type: "string", description: "", choices: ["film", "series"] },
        exact: { type: "boolean", description: "" },
        author: { type: "user", description: "" },
      },
      autocomplete: {
        anime: (ctx) => {
          expectTypeOf(ctx.name).toEqualTypeOf<"anime">();
          expectTypeOf(ctx.value).toEqualTypeOf<string>();
          expectTypeOf(ctx.user).toEqualTypeOf<User>();
          expectTypeOf(ctx.interaction).toEqualTypeOf<AutocompleteInteraction>();
          expectTypeOf(ctx.options).toEqualTypeOf<{
            readonly episode?: number;
            readonly kind?: string;
            readonly exact?: boolean;
          }>();
          // @ts-expect-error an autocomplete cannot reply.
          void ctx.reply;
          // @ts-expect-error choices of another type.
          void ctx.sendChoices([1]);
          return ctx.sendChoices(["a", { name: "B", value: "b" }]);
        },
        episode: async (ctx) => {
          expectTypeOf(ctx.value).toEqualTypeOf<string>();
          return ctx.sendChoices({ first: 1 });
        },
      },
      run: (ctx) => {
        expectTypeOf(ctx.options.anime).toEqualTypeOf<string>();
        expectTypeOf(ctx.options.episode).toEqualTypeOf<number | undefined>();
      },
    });
  });

  it("works in the other forms", () => {
    api.createCommand({
      slash: { name: "a", description: "", options: { a: suggested } },
      autocomplete: { a: ctx => ctx.sendChoices([ctx.value]) },
      run: () => {},
    });
    api.createSubCommand({
      name: "a",
      description: "",
      options: { a: suggested },
      autocomplete: { a: ctx => ctx.sendChoices([ctx.value]) },
      run: () => {},
    });
    const options: OptionsList = {};
    api.createCommand({
      name: "a",
      description: "",
      options,
      autocomplete: { a: ctx => ctx.sendChoices([]) },
      run: () => {},
    });
  });

  it("requires exactly one handler for each suggested option", () => {
    // @ts-expect-error the handler is missing.
    api.createCommand({ name: "a", description: "", options: { a: suggested }, run: () => {} });
    // @ts-expect-error the handler is missing.
    api.createSubCommand({ name: "a", description: "", options: { a: suggested }, run: () => {} });
    // @ts-expect-error unknown option.
    api.createCommand({ name: "a", description: "", options: { a: suggested }, autocomplete: { a: () => {}, b: () => {} }, run: () => {} });
    // @ts-expect-error the option has no autocomplete.
    api.createCommand({ name: "a", description: "", options: { a: { type: "string", description: "" } }, autocomplete: { a: () => {} }, run: () => {} });
    // @ts-expect-error fixed choices and autocomplete.
    api.createCommand({ name: "a", description: "", options: { a: { ...suggested, choices: ["a"] } }, autocomplete: { a: () => {} }, run: () => {} });
    // @ts-expect-error this type has no autocomplete.
    api.createCommand({ name: "a", description: "", options: { a: { type: "user", description: "", autocomplete: true } }, autocomplete: { a: () => {} }, run: () => {} });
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
