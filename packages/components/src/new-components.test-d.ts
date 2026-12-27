import type { APICollapsibleComponent, APIOverflowMenuComponent } from "discord-api-types/v10";
import type { InteractionReplyOptions, MessageCreateOptions } from "discord.js";
import type { ButtonActionRow, OverflowMenuActionRow } from "./action-row";
import type { CanonicalCollapsibleComponentData } from "./collapsible";
import type { CanonicalOverflowMenuComponentData } from "./overflow-menu";
import { ButtonBuilder, CollapsibleBuilder, OverflowMenuBuilder, StringSelectMenuBuilder } from "discord.js";
import { describe, expectTypeOf, it } from "vitest";
import { actionRow } from "./action-row";
import { collapsible } from "./collapsible";
import { container } from "./container";
import { v2Message } from "./message";
import { menuActionItem, overflowMenu } from "./overflow-menu";
import { accessory, section } from "./section";
import { validateCollapsible, validateMessageComponent, validateOverflowMenu } from "./validation";

describe("overflow menu and collapsible public types", () => {
  it("keeps button-only rows narrow and widens rows with overflow menus", () => {
    const button = new ButtonBuilder();
    const menu = new OverflowMenuBuilder();
    expectTypeOf(actionRow(button, button)).toEqualTypeOf<ButtonActionRow>();
    expectTypeOf(actionRow(button, menu)).toEqualTypeOf<OverflowMenuActionRow>();
    // @ts-expect-error Buttons and overflow menus share the five-component limit.
    actionRow(button, button, button, button, button, menu);
    // @ts-expect-error A select menu must be the only component in its row.
    actionRow(new StringSelectMenuBuilder(), menu);
  });

  it("returns canonical data for every input form", () => {
    expectTypeOf(validateOverflowMenu({} as APIOverflowMenuComponent)).toEqualTypeOf<CanonicalOverflowMenuComponentData>();
    expectTypeOf(validateCollapsible({} as APICollapsibleComponent)).toEqualTypeOf<CanonicalCollapsibleComponentData>();
    expectTypeOf(validateCollapsible(new CollapsibleBuilder())).toEqualTypeOf<CanonicalCollapsibleComponentData>();
  });

  it("rejects invalid nesting before runtime", () => {
    // @ts-expect-error Overflow menus need an action row or section accessory.
    container(new OverflowMenuBuilder());
    // @ts-expect-error Collapsibles cannot be nested.
    collapsible({ items: [{ label: "Outer", components: [new CollapsibleBuilder()] }] });
    // @ts-expect-error A menu action item always needs a label.
    menuActionItem({ customId: "item" });
    // @ts-expect-error An item without a type is ambiguous outside an overflow menu.
    validateMessageComponent({ customId: "item", label: "Item" });
  });

  it("limits groups and items passed as arguments", () => {
    const group = { components: [{ customId: "item", label: "Item" }] };
    const item = { label: "Item", components: ["Text"] };
    expectTypeOf(overflowMenu(group, group)).toEqualTypeOf<CanonicalOverflowMenuComponentData>();
    expectTypeOf(overflowMenu({ id: 1 }, group, group, group, group, group, group, group, group)).toEqualTypeOf<CanonicalOverflowMenuComponentData>();
    expectTypeOf(collapsible(item, item)).toEqualTypeOf<CanonicalCollapsibleComponentData>();
    expectTypeOf(collapsible({ id: 1 }, item, item, item, item, item, item, item, item, item, item)).toEqualTypeOf<CanonicalCollapsibleComponentData>();
    // @ts-expect-error An overflow menu holds at most eight groups.
    overflowMenu(group, group, group, group, group, group, group, group, group);
    // @ts-expect-error A collapsible holds at most ten items.
    collapsible(item, item, item, item, item, item, item, item, item, item, item);
    // @ts-expect-error Options need at least one group.
    overflowMenu({ id: 1 });
    // @ts-expect-error Options need at least one item.
    collapsible({ id: 1 });
    // @ts-expect-error Complete data cannot be combined with more groups.
    overflowMenu({ groups: [group] }, group);
  });

  it("produces payloads accepted by Discord.js", () => {
    const menu = overflowMenu({ groups: [{ components: [menuActionItem({ customId: "item", label: "Item" })] }] });
    const payload = v2Message(
      actionRow(menu),
      section("Text", accessory(menu)),
      collapsible({ items: [{ label: "Item", components: ["Text"] }] }),
    );
    expectTypeOf(payload).toExtend<InteractionReplyOptions>();
    expectTypeOf(payload).toExtend<MessageCreateOptions>();
  });
});
