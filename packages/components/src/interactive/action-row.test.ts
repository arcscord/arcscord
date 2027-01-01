import { ButtonStyle, ChannelType, ComponentType, SelectMenuDefaultValueType } from "discord-api-types/v10";
import {
  ActionRowBuilder,
  ButtonBuilder,
  ChannelSelectMenuBuilder,
  MentionableSelectMenuBuilder,
  RoleSelectMenuBuilder,
  StringSelectMenuBuilder,
  UserSelectMenuBuilder,
} from "discord.js";
import { describe, expect, it } from "vitest";
import { validateActionRow } from "../validation";
import { actionRow } from "./action-row";

describe("actionRow", () => {
  it("normalizes one to five buttons", () => {
    const button = new ButtonBuilder().setCustomId("save").setLabel("Save").setStyle(ButtonStyle.Success);
    expect(actionRow(button, button, button, button, button)).toMatchObject({
      type: ComponentType.ActionRow,
      components: [
        { type: ComponentType.Button, custom_id: "save" },
        { type: ComponentType.Button, custom_id: "save" },
        { type: ComponentType.Button, custom_id: "save" },
        { type: ComponentType.Button, custom_id: "save" },
        { type: ComponentType.Button, custom_id: "save" },
      ],
    });
  });

  it("preserves Arcscord string-style button compatibility", () => {
    expect(actionRow({ style: "primary", customId: "open", label: "Open" }).components[0]).toMatchObject({
      type: ComponentType.Button,
      style: ButtonStyle.Primary,
      custom_id: "open",
    });
  });

  it("resolves string button emojis", () => {
    expect(actionRow({ style: "primary", customId: "confirm", emoji: "✅" }).components[0]).toEqual({
      type: ComponentType.Button,
      style: ButtonStyle.Primary,
      custom_id: "confirm",
      emoji: {
        animated: false,
        name: "✅",
      },
    });
  });

  it.each([
    ["string", new StringSelectMenuBuilder().setCustomId("string").addOptions({ label: "One", value: "one" }), ComponentType.StringSelect],
    ["user", new UserSelectMenuBuilder().setCustomId("user"), ComponentType.UserSelect],
    ["role", new RoleSelectMenuBuilder().setCustomId("role"), ComponentType.RoleSelect],
    ["mentionable", new MentionableSelectMenuBuilder().setCustomId("mentionable"), ComponentType.MentionableSelect],
    ["channel", new ChannelSelectMenuBuilder().setCustomId("channel"), ComponentType.ChannelSelect],
  ])("normalizes a single %s select menu", (_name, select, expectedType) => {
    expect(actionRow(select).components).toEqual([
      expect.objectContaining({ type: expectedType, custom_id: select.data.custom_id }),
    ]);
  });

  it("normalizes raw API select fields", () => {
    expect(actionRow({
      type: ComponentType.StringSelect,
      custom_id: "raw-select",
      min_values: 1,
      max_values: 2,
      options: [{ label: "One", value: "one" }],
    }).components[0]).toMatchObject({
      custom_id: "raw-select",
      min_values: 1,
      max_values: 2,
    });
  });

  it("normalizes existing Discord.js action row builders", () => {
    const select = new StringSelectMenuBuilder()
      .setCustomId("existing")
      .addOptions({ label: "Existing", value: "existing" });
    const builder = new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(select);
    expect(validateActionRow(builder)).toMatchObject({
      type: ComponentType.ActionRow,
      components: [{ type: ComponentType.StringSelect, custom_id: "existing" }],
    });
  });

  it("enforces Discord action row cardinality at runtime", () => {
    const button = { type: ComponentType.Button, style: ButtonStyle.Primary, customId: "button" } as const;
    const select = {
      type: ComponentType.UserSelect,
      custom_id: "select",
    } as const;
    expect(() => (actionRow as (...items: unknown[]) => unknown)()).toThrow("between 1 and 5");
    expect(() => (actionRow as (...items: unknown[]) => unknown)(button, button, button, button, button, button)).toThrow("between 1 and 5");
    expect(() => (actionRow as (...items: unknown[]) => unknown)(button, select)).toThrow("exactly one select menu");
    expect(() => (actionRow as (...items: unknown[]) => unknown)(select, select)).toThrow("exactly one select menu");
  });

  // The expected values are those of Discord.js 14.29 `resolvePartialEmoji`.
  it.each([
    ["👍", { name: "👍", animated: false }],
    ["%F0%9F%91%8D", { name: "👍", animated: false }],
    ["<:wave:123456789012345678>", { id: "123456789012345678", name: "wave", animated: false }],
    ["<a:wave:123456789012345678>", { id: "123456789012345678", name: "wave", animated: true }],
    ["a:wave:123456789012345678", { id: "123456789012345678", name: "wave", animated: true }],
    ["wave:123456789012345678", { id: "123456789012345678", name: "wave", animated: false }],
    ["123456789012345678", { id: "123456789012345678" }],
  ])("reads the emoji %s", (emoji, expected) => {
    expect(actionRow({ style: "primary", customId: "emoji", emoji }).components[0]).toMatchObject({ emoji: expected });
  });

  it.each(["", "a:b", "::"])("rejects the emoji %j", (emoji) => {
    expect(() => actionRow({ style: "primary", customId: "emoji", emoji })).toThrow(expect.objectContaining({
      rule: "emoji-identity",
      path: "actionRow.components[0].emoji",
    }));
  });

  it("returns Discord API field names for every select menu", () => {
    const base = { customId: "menu", minValues: 0, maxValues: 2 } as const;
    const expected = { custom_id: "menu", min_values: 0, max_values: 2 };
    expect(actionRow({
      ...base,
      type: ComponentType.ChannelSelect,
      channelTypes: [ChannelType.GuildText],
      defaultValues: [{ id: "1", type: SelectMenuDefaultValueType.Channel }],
    }).components).toEqual([{
      ...expected,
      type: ComponentType.ChannelSelect,
      channel_types: [ChannelType.GuildText],
      default_values: [{ id: "1", type: "channel" }],
    }]);
    for (const [type, valueType] of [
      [ComponentType.UserSelect, SelectMenuDefaultValueType.User],
      [ComponentType.RoleSelect, SelectMenuDefaultValueType.Role],
      [ComponentType.MentionableSelect, SelectMenuDefaultValueType.Role],
    ] as const) {
      const defaultValues = [{ id: "1", type: valueType }];
      expect(actionRow({ ...base, type, defaultValues } as never).components).toEqual([{ ...expected, type, default_values: defaultValues }]);
    }
    expect(actionRow({ style: "premium", skuId: "123" }).components).toEqual([{ type: ComponentType.Button, style: ButtonStyle.Premium, sku_id: "123" }]);
  });
});
