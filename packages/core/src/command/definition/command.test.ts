import type { ArcModel } from "../../model";
import { describe, expect, it } from "vitest";
import { commandsToJSON } from "../publication/command_transformer";
import { createCommandFactory, createSubCommandFactory } from "./command.func";

const createCommand = createCommandFactory<ArcModel>("test");
const createSubCommand = createSubCommandFactory<ArcModel>("test");
function run(): void {}

describe("createCommand", () => {
  it("creates the same command from both forms", () => {
    const definition = {
      name: "avatar",
      description: "Show an avatar",
      options: { user: { type: "user", description: "User" } },
    } as const;
    const flat = createCommand({ ...definition, defer: "ephemeral", use: [], run });

    expect(flat).toEqual({ modelId: "test", slash: definition, defer: "ephemeral", use: [], run });
    expect(createCommand({ slash: definition, defer: "ephemeral", use: [], run })).toEqual(flat);
  });

  it("keeps the menus apart from the slash definition", () => {
    const slash = { name: "avatar", description: "Show an avatar" };
    const menus = { user: { name: "Avatar" }, message: { name: "Author avatar" } };

    expect(createCommand({ ...slash, ...menus, run })).toEqual({ modelId: "test", slash, ...menus, run });
    expect(createCommand({ ...menus, run })).toEqual({ modelId: "test", ...menus, run });
  });

  it("gathers subcommands", () => {
    const ban = createSubCommand({ name: "ban", description: "Ban", run });
    const slash = { name: "mod", description: "Moderation" };
    const children = { subCommands: [ban], subCommandGroups: { more: { description: "More", subCommands: [ban] } } };

    expect(ban).toEqual({ modelId: "test", name: "ban", description: "Ban", run });
    expect(createCommand({ ...slash, ...children })).toEqual({ modelId: "test", slash, ...children });
  });
});

describe("commandsToJSON", () => {
  it("converts every property to the API format", () => {
    const command = createCommand({
      name: "avatar",
      nameLocalizations: { fr: "photo" },
      description: "Show an avatar",
      descriptionLocalizations: { fr: "Affiche une photo" },
      defaultMemberPermissions: ["ManageGuild", "BanMembers"],
      nsfw: true,
      contexts: ["guild", "botDm"],
      integrationTypes: ["guildInstall", "userInstall"],
      options: {
        user: { type: "user", description: "User", required: true },
        size: { type: "integer", description: "Size", choices: { Small: 256 }, min_value: 1, max_value: 512 },
        color: { type: "string", description: "Color", choices: ["red", { name: "Blue", nameLocalizations: { fr: "Bleu" }, value: "blue" }] },
        channel: { type: "channel", description: "Channel", channel_types: ["guildText", "guildForum"] },
      },
      run,
    });

    expect(JSON.parse(JSON.stringify(commandsToJSON([command])))).toEqual([{
      type: 1,
      name: "avatar",
      name_localizations: { fr: "photo" },
      description: "Show an avatar",
      description_localizations: { fr: "Affiche une photo" },
      default_member_permissions: "36",
      nsfw: true,
      contexts: [0, 1],
      integration_types: [0, 1],
      options: [
        { type: 6, name: "user", description: "User", required: true },
        { type: 4, name: "size", description: "Size", min_value: 1, max_value: 512, choices: [{ name: "Small", value: 256 }] },
        {
          type: 3,
          name: "color",
          description: "Color",
          choices: [{ name: "red", value: "red" }, { name: "Blue", name_localizations: { fr: "Bleu" }, value: "blue" }],
        },
        { type: 7, name: "channel", description: "Channel", channel_types: [0, 15] },
      ],
    }]);
  });

  it("gives one entry for each surface", () => {
    const command = createCommand({
      name: "avatar",
      description: "Show an avatar",
      user: { name: "Avatar", nameLocalizations: { fr: "Photo" }, contexts: ["guild"] },
      message: { name: "Author avatar", defaultMemberPermissions: "BanMembers" },
      run,
    });

    expect(JSON.parse(JSON.stringify(commandsToJSON([command, createCommand({ user: { name: "Profile" }, run })])))).toEqual([
      { type: 1, name: "avatar", description: "Show an avatar" },
      { type: 2, name: "Avatar", name_localizations: { fr: "Photo" }, contexts: [0] },
      { type: 3, name: "Author avatar", default_member_permissions: "4" },
      { type: 2, name: "Profile" },
    ]);
  });

  it("nests subcommands, groups and suggested options", () => {
    const set = createSubCommand({
      name: "set",
      nameLocalizations: { fr: "definir" },
      description: "Set",
      options: { key: { type: "string", description: "Key", autocomplete: true, required: true } },
      autocomplete: { key: () => {} },
      run,
    });
    const command = createCommand({
      name: "mod",
      description: "Moderation",
      defaultMemberPermissions: "BanMembers",
      subCommands: [createSubCommand({ name: "ban", description: "Ban", run })],
      subCommandGroups: { config: { description: "Settings", descriptionLocalizations: { fr: "Réglages" }, subCommands: [set] } },
    });

    expect(JSON.parse(JSON.stringify(commandsToJSON([command])))).toEqual([{
      type: 1,
      name: "mod",
      description: "Moderation",
      default_member_permissions: "4",
      options: [
        { type: 1, name: "ban", description: "Ban" },
        {
          type: 2,
          name: "config",
          description: "Settings",
          description_localizations: { fr: "Réglages" },
          options: [{
            type: 1,
            name: "set",
            name_localizations: { fr: "definir" },
            description: "Set",
            options: [{ type: 3, name: "key", description: "Key", required: true, autocomplete: true }],
          }],
        },
      ],
    }]);
  });
});
