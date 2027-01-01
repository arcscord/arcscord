import { ButtonStyle, ComponentType, MenuActionItemStyle, MessageFlags } from "discord-api-types/v10";
import {
  ActionRowBuilder,
  ButtonBuilder,
  MenuActionItemBuilder,
  OverflowMenuBuilder,
  OverflowMenuGroupBuilder,
  StringSelectMenuBuilder,
} from "discord.js";
import { describe, expect, it } from "vitest";
import { accessory, section } from "../layout/section";
import { v2Message } from "../message/message";
import {
  validateActionRow,
  validateMenuActionItem,
  validateMessageComponent,
  validateOverflowMenu,
  validateSection,
  validateV2Message,
} from "../validation";
import { actionRow } from "./action-row";
import { menuActionItem, overflowMenu } from "./overflow-menu";

function items(count: number, prefix = "item") {
  return Array.from({ length: count }, (_, index) => ({ customId: `${prefix}-${index}`, label: `Item ${index}` }));
}

function menu(prefix = "item") {
  return overflowMenu({ groups: [{ components: items(1, prefix) }] });
}

describe("menuActionItem", () => {
  it("creates items and resolves string styles and emojis", () => {
    expect(menuActionItem({
      id: 3,
      customId: "ban",
      label: "Ban",
      style: "danger",
      description: "Remove the member",
      emoji: "🔨",
      disabled: true,
    })).toEqual({
      type: ComponentType.MenuActionItem,
      id: 3,
      custom_id: "ban",
      label: "Ban",
      style: MenuActionItemStyle.Danger,
      description: "Remove the member",
      emoji: { animated: false, name: "🔨" },
      disabled: true,
    });
  });

  it.each([
    ["default", MenuActionItemStyle.Default],
    [MenuActionItemStyle.Danger, MenuActionItemStyle.Danger],
  ] as const)("normalizes the %s style", (style, expected) => {
    expect(menuActionItem({ customId: "item", label: "Item", style }).style).toBe(expected);
  });

  it("leaves the style to Discord's default when omitted", () => {
    expect(menuActionItem({ customId: "item", label: "Item" })).toEqual({
      type: ComponentType.MenuActionItem,
      custom_id: "item",
      label: "Item",
    });
  });

  it("creates link items", () => {
    expect(menuActionItem({ style: "link", url: "https://example.com", label: "Docs" })).toEqual({
      type: ComponentType.MenuActionItem,
      style: MenuActionItemStyle.Link,
      url: "https://example.com",
      label: "Docs",
    });
  });

  it("accepts Discord's exact length limits", () => {
    expect(() => menuActionItem({
      customId: "c".repeat(100),
      label: "l".repeat(80),
      description: "d".repeat(100),
    })).not.toThrow();
  });

  it.each([
    ["missing custom id", { label: "Item" }, "string", "menuActionItem.customId"],
    ["empty label", { customId: "item", label: "" }, "string-length", "menuActionItem.label"],
    ["long label", { customId: "item", label: "l".repeat(81) }, "string-length", "menuActionItem.label"],
    ["empty description", { customId: "item", label: "Item", description: "" }, "string-length", "menuActionItem.description"],
    ["long description", { customId: "item", label: "Item", description: "d".repeat(101) }, "string-length", "menuActionItem.description"],
    ["long custom id", { customId: "c".repeat(101), label: "Item" }, "string-length", "menuActionItem.customId"],
    ["unknown style", { customId: "item", label: "Item", style: 4 }, "menu-action-item-style", "menuActionItem.style"],
    ["inherited style name", { customId: "item", label: "Item", style: "toString" }, "menu-action-item-style", "menuActionItem.style"],
    ["empty emoji", { customId: "item", label: "Item", emoji: {} }, "emoji-identity", "menuActionItem.emoji"],
    ["url without link style", { customId: "item", label: "Item", url: "https://example.com" }, "menu-action-item-url", "menuActionItem.url"],
    ["link without url", { label: "Item", style: "link" }, "string", "menuActionItem.url"],
    ["link with custom id", { customId: "item", label: "Item", style: "link", url: "https://example.com" }, "link-menu-action-item-custom-id", "menuActionItem.customId"],
    ["link with unsupported protocol", { label: "Item", style: "link", url: "ftp://example.com" }, "url-protocol", "menuActionItem.url"],
    ["long url", { label: "Item", style: "link", url: `https://example.com/${"a".repeat(512)}` }, "string-length", "menuActionItem.url"],
  ])("rejects %s", (_name, options, rule, path) => {
    expect(() => menuActionItem(options as never)).toThrow(expect.objectContaining({
      rule,
      path,
      componentType: ComponentType.MenuActionItem,
    }));
  });
});

describe("overflowMenu", () => {
  it("normalizes flexible, raw, and builder items", () => {
    expect(overflowMenu({
      id: 1,
      groups: [
        {
          label: "Moderation",
          components: [
            { customId: "flexible", label: "Flexible" },
            { type: ComponentType.MenuActionItem, custom_id: "raw", label: "Raw" },
            new MenuActionItemBuilder().setCustomId("builder").setLabel("Builder"),
          ],
        },
        new OverflowMenuGroupBuilder().addComponents(new MenuActionItemBuilder().setCustomId("group").setLabel("Group")),
      ],
    })).toEqual({
      type: ComponentType.OverflowMenu,
      id: 1,
      groups: [
        {
          label: "Moderation",
          components: [
            { type: ComponentType.MenuActionItem, custom_id: "flexible", label: "Flexible" },
            { type: ComponentType.MenuActionItem, custom_id: "raw", label: "Raw" },
            { type: ComponentType.MenuActionItem, custom_id: "builder", label: "Builder" },
          ],
        },
        { components: [{ type: ComponentType.MenuActionItem, custom_id: "group", label: "Group" }] },
      ],
    });
  });

  it("round-trips through the official builder", () => {
    const output = overflowMenu({ groups: [{ label: "Group", components: items(8) }] });
    expect(validateOverflowMenu(new OverflowMenuBuilder(output))).toEqual(output);
  });

  it.each([
    ["no groups", [], "overflow-menu-cardinality", "overflowMenu.groups"],
    ["nine groups", Array.from({ length: 9 }, (_, index) => ({ components: items(1, `g${index}`) })), "overflow-menu-cardinality", "overflowMenu.groups"],
    ["an empty group", [{ components: [] }], "overflow-menu-group-cardinality", "overflowMenu.groups[0].components"],
    ["nine items in a group", [{ components: items(9) }], "overflow-menu-group-cardinality", "overflowMenu.groups[0].components"],
    ["nine items across groups", [{ components: items(5, "a") }, { components: items(4, "b") }], "overflow-menu-item-count", "overflowMenu.groups"],
    ["an empty group label", [{ label: "", components: items(1) }], "string-length", "overflowMenu.groups[0].label"],
    ["a long group label", [{ label: "l".repeat(81), components: items(1) }], "string-length", "overflowMenu.groups[0].label"],
    ["a button item", [{ components: [{ type: ComponentType.Button, customId: "b", label: "B" }] }], "unexpected-component-type", "overflowMenu.groups[0].components[0].type"],
  ])("rejects %s", (_name, groups, rule, path) => {
    expect(() => overflowMenu({ groups } as never)).toThrow(expect.objectContaining({ rule, path }));
  });
});

describe("overflow menu placement", () => {
  const button = new ButtonBuilder().setCustomId("warn").setLabel("Warn").setStyle(ButtonStyle.Secondary);

  it("accepts groups as arguments, with or without options", () => {
    const [first, second] = [{ label: "First", components: items(1, "a") }, { components: items(1, "b") }];
    const expected = overflowMenu({ groups: [first, second] });
    const groupBuilder = new OverflowMenuGroupBuilder()
      .setLabel("First")
      .addComponents(new MenuActionItemBuilder().setCustomId("a-0").setLabel("Item 0").setStyle(MenuActionItemStyle.Default));

    expect(overflowMenu(first, second)).toEqual(expected);
    expect(overflowMenu({ id: 4 }, first, second)).toEqual({ ...expected, id: 4 });
    expect(overflowMenu({}, first, second)).toEqual(expected);
    expect(overflowMenu({ id: 4, groups: [first] })).toEqual(overflowMenu({ id: 4 }, first));
    expect(overflowMenu(groupBuilder, second)).toEqual(overflowMenu({ groups: [groupBuilder, second] }));
  });

  it.each([
    ["options without groups", [{ id: 4 }], "overflowMenu.groups"],
    ["a group without components", [{ label: "Group" }], "overflowMenu.groups[0].components"],
    ["groups after complete data", [{ groups: [{ components: items(1) }] }, { components: items(1, "b") }], "overflowMenu.groups[0].components"],
    ["a null group", [null], "overflowMenu.groups[0]"],
    ["nine groups", Array.from({ length: 9 }, (_, index) => ({ components: items(1, `group-${index}`) })), "overflowMenu.groups"],
  ])("rejects %s passed as arguments", (_, args, path) => {
    expect(() => Reflect.apply(overflowMenu, undefined, args)).toThrow(expect.objectContaining({ path }));
  });

  it("combines with buttons in an action row, up to five components", () => {
    expect(actionRow(button, menu()).components).toMatchObject([
      { type: ComponentType.Button, custom_id: "warn" },
      { type: ComponentType.OverflowMenu, groups: [{ components: [{ custom_id: "item-0" }] }] },
    ]);
    expect(actionRow(menu(), menu(), menu(), menu(), menu()).components).toHaveLength(5);
    expect(() => (actionRow as (...args: unknown[]) => unknown)(button, button, button, button, button, menu())).toThrow("between 1 and 5");
  });

  it("cannot share an action row with a select menu", () => {
    const select = new StringSelectMenuBuilder().setCustomId("select").addOptions({ label: "One", value: "one" });
    expect(() => (actionRow as (...args: unknown[]) => unknown)(select, menu())).toThrow(expect.objectContaining({ rule: "action-row-composition" }));
  });

  it("normalizes complete action row builders", () => {
    const row = new ActionRowBuilder<ButtonBuilder | OverflowMenuBuilder>().addComponents(button, new OverflowMenuBuilder(menu()));
    expect(validateActionRow(row).components[1]).toEqual(menu());
  });

  it("is a valid section accessory", () => {
    const result = section("Settings", accessory(menu()));
    expect(result.accessory).toEqual(menu());
    expect(validateSection(result)).toEqual(result);
  });

  it("is rejected at the top level and items are rejected in action rows", () => {
    expect(() => (v2Message as (...args: unknown[]) => unknown)(menu())).toThrow(expect.objectContaining({ rule: "component-placement" }));
    expect(() => validateActionRow({
      type: ComponentType.ActionRow,
      components: [menuActionItem({ customId: "item", label: "Item" })],
    } as never)).toThrow(expect.objectContaining({ rule: "action-row-composition" }));
  });

  it("is supported by the generic component validator", () => {
    const item = menuActionItem({ customId: "item", label: "Item", style: "default" });
    expect(validateMessageComponent(menu())).toEqual(menu());
    expect(validateMessageComponent(item)).toEqual(item);
    expect(validateMenuActionItem(item)).toEqual(item);
  });
});

describe("overflow menus in messages", () => {
  it("detects duplicate custom ids and component ids inside groups", () => {
    const button = { type: ComponentType.Button, style: ButtonStyle.Primary, customId: "item-0", label: "Same" } as const;
    expect(() => v2Message(actionRow(button, menu()))).toThrow(expect.objectContaining({
      rule: "unique-custom-id",
      path: "message.components[0].components[1].groups[0].components[0].customId",
    }));
    expect(() => v2Message(
      { type: ComponentType.TextDisplay, id: 7, content: "Text" },
      section("Section", accessory(overflowMenu({ groups: [{ components: [{ id: 7, customId: "item", label: "Item" }] }] }))),
    )).toThrow(expect.objectContaining({
      rule: "unique-component-id",
      path: "message.components[1].accessory.groups[0].components[0].id",
    }));
  });

  it("counts the menu and each of its items toward the 40-component limit", () => {
    // Each row holds: 1 action row + 1 overflow menu + 8 items = 10 components.
    const rows = Array.from({ length: 4 }, (_, index) => actionRow(overflowMenu({ groups: [{ components: items(8, `row-${index}`) }] })));
    const flags = MessageFlags.IsComponentsV2;
    expect(() => validateV2Message({ flags, components: rows })).not.toThrow();
    expect(() => validateV2Message({ flags, components: [...rows, "Overflow"] })).toThrow(expect.objectContaining({
      rule: "message-component-count",
      details: { maximum: 40, actual: 41 },
    }));
  });
});
