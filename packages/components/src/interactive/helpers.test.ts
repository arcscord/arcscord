import { ButtonStyle, ChannelType, ComponentType, SelectMenuDefaultValueType } from "discord-api-types/v10";
import { StringSelectMenuOptionBuilder } from "discord.js";
import { describe, expect, it } from "vitest";
import { actionRow } from "./action-row";
import { button, linkButton, premiumButton } from "./button";
import {
  channelSelectMenu,
  mentionableSelectMenu,
  roleSelectMenu,
  stringSelectMenu,
  userSelectMenu,
} from "./select-menu";

describe("button helpers", () => {
  it("creates each kind of button", () => {
    expect(button({ customId: "save", label: "Save", style: "primary", disabled: true })).toEqual({
      type: ComponentType.Button,
      style: ButtonStyle.Primary,
      custom_id: "save",
      label: "Save",
      disabled: true,
    });
    expect(linkButton({ url: "https://discord.com", emoji: "🔗" })).toEqual({
      type: ComponentType.Button,
      style: ButtonStyle.Link,
      url: "https://discord.com",
      emoji: { name: "🔗", animated: false },
    });
    expect(premiumButton({ skuId: "123", id: 4 })).toEqual({
      type: ComponentType.Button,
      style: ButtonStyle.Premium,
      sku_id: "123",
      id: 4,
    });
  });

  it("names the helper in errors", () => {
    expect(() => linkButton({ url: "nope", label: "Open" })).toThrow(expect.objectContaining({ rule: "url", path: "linkButton.url" }));
    expect(() => button({ customId: "a", style: "link", label: "Open" } as never)).toThrow(expect.objectContaining({ path: "button.url" }));
  });
});

describe("select menu helpers", () => {
  it("returns the menu alone, ready for an action row", () => {
    const menu = stringSelectMenu({
      customId: "kind",
      options: [
        "bug",
        { label: "New idea", value: "idea", emoji: "💡" },
        new StringSelectMenuOptionBuilder().setLabel("Other").setValue("other"),
      ],
    });
    expect(menu).toEqual({
      type: ComponentType.StringSelect,
      custom_id: "kind",
      options: [
        { label: "bug", value: "bug" },
        { label: "New idea", value: "idea", emoji: { name: "💡", animated: false } },
        { label: "Other", value: "other" },
      ],
    });
    expect(actionRow(menu).components).toEqual([menu]);
  });

  it("creates menus of users, roles, and mentionables", () => {
    const user = [{ id: "1", type: SelectMenuDefaultValueType.User } as const];
    expect(userSelectMenu({ customId: "a", defaultValues: user })).toEqual({ type: ComponentType.UserSelect, custom_id: "a", default_values: user });
    expect(roleSelectMenu({ customId: "b", maxValues: 2 })).toEqual({ type: ComponentType.RoleSelect, custom_id: "b", max_values: 2 });
    expect(mentionableSelectMenu({ customId: "c", placeholder: "Who?" })).toEqual({ type: ComponentType.MentionableSelect, custom_id: "c", placeholder: "Who?" });
  });

  it("resolves channel type names", () => {
    expect(channelSelectMenu({ customId: "a", channelTypes: ["guildText", ChannelType.GuildForum] })).toEqual({
      type: ComponentType.ChannelSelect,
      custom_id: "a",
      channel_types: [ChannelType.GuildText, ChannelType.GuildForum],
    });
    expect(() => channelSelectMenu({ customId: "a", channelTypes: ["toString"] } as never)).toThrow(expect.objectContaining({
      rule: "channel-types",
      path: "channelSelectMenu.channelTypes[0]",
    }));
    expect(() => channelSelectMenu({ customId: "a", channelTypes: ["guildText", ChannelType.GuildText] })).toThrow(expect.objectContaining({
      rule: "channel-types-unique",
    }));
  });
});
