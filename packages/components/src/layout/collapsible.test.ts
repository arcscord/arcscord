import { ButtonStyle, ComponentType } from "discord-api-types/v10";
import { CollapsibleBuilder, CollapsibleItemBuilder, ContainerBuilder, TextDisplayBuilder } from "discord.js";
import { describe, expect, it } from "vitest";
import { file } from "../display/file";
import { mediaGallery } from "../display/media-gallery";
import { separator } from "../display/separator";
import { thumbnail } from "../display/thumbnail";
import { actionRow } from "../interactive/action-row";
import { v2Message } from "../message/message";
import { validateCollapsible, validateContainer, validateMessageComponent } from "../validation";
import { collapsible } from "./collapsible";
import { container } from "./container";
import { accessory, section } from "./section";

const textItem = { label: "Item", components: ["Text"] };

describe("collapsible", () => {
  it("normalizes items and string children", () => {
    expect(collapsible({
      id: 2,
      items: [
        { label: "New", description: "What's new", expanded: true, components: ["Body"] },
        { label: "Fixes", components: [new TextDisplayBuilder().setContent("Fixed")] },
      ],
    })).toEqual({
      type: ComponentType.Collapsible,
      id: 2,
      items: [
        { label: "New", description: "What's new", expanded: true, components: [{ type: ComponentType.TextDisplay, content: "Body" }] },
        { label: "Fixes", components: [{ type: ComponentType.TextDisplay, content: "Fixed" }] },
      ],
    });
  });

  it("accepts items as arguments, with or without options", () => {
    const other = { label: "Other", expanded: true, components: ["Body"] };
    const expected = collapsible({ items: [textItem, other] });
    const itemBuilder = new CollapsibleItemBuilder()
      .setLabel("Item")
      .addTextDisplayComponents(new TextDisplayBuilder().setContent("Text"));

    expect(collapsible(textItem, other)).toEqual(expected);
    expect(collapsible({ id: 4 }, textItem, other)).toEqual({ ...expected, id: 4 });
    expect(collapsible({ id: 4, items: [textItem] })).toEqual(collapsible({ id: 4 }, textItem));
    expect(collapsible(itemBuilder, other)).toEqual(collapsible({ items: [itemBuilder, other] }));
  });

  it.each([
    ["options without items", [{ id: 4 }], "collapsible.items"],
    ["an item without components", [{ label: "Item" }], "collapsible.items[0].components"],
    ["items after complete data", [{ items: [textItem] }, textItem], "collapsible.items[0].label"],
    ["eleven items", Array.from({ length: 11 }).fill(textItem), "collapsible.items"],
  ])("rejects %s passed as arguments", (_, args, path) => {
    expect(() => Reflect.apply(collapsible, undefined, args)).toThrow(expect.objectContaining({ path }));
  });

  it("accepts every supported child component", () => {
    const result = collapsible({
      items: [{
        label: "Everything",
        components: [
          "Text",
          actionRow({ style: "primary", customId: "open", label: "Open" }),
          file({ file: { url: "attachment://file.txt" } }),
          mediaGallery({ items: [{ media: { url: "https://example.com/image.png" } }] }),
          section("Section", accessory(thumbnail({ media: { url: "https://example.com/thumb.png" } }))),
          separator(),
        ],
      }],
    });
    expect(result.items[0]?.components.map(component => component.type)).toEqual([
      ComponentType.TextDisplay,
      ComponentType.ActionRow,
      ComponentType.File,
      ComponentType.MediaGallery,
      ComponentType.Section,
      ComponentType.Separator,
    ]);
  });

  it("normalizes builders and raw API data", () => {
    const item = new CollapsibleItemBuilder()
      .setLabel("Builder")
      .addTextDisplayComponents(new TextDisplayBuilder().setContent("Text"));
    const expected = {
      type: ComponentType.Collapsible,
      items: [{ label: "Builder", components: [{ type: ComponentType.TextDisplay, content: "Text" }] }],
    };
    expect(collapsible({ items: [item] })).toEqual(expected);
    expect(validateCollapsible(new CollapsibleBuilder().addItems(item))).toEqual(expected);
    expect(validateCollapsible({
      type: ComponentType.Collapsible,
      items: [{
        label: "Raw",
        components: [{
          type: ComponentType.ActionRow,
          components: [{ type: ComponentType.Button, style: ButtonStyle.Primary, custom_id: "raw", label: "Raw" }],
        }],
      }],
    })).toMatchObject({ items: [{ components: [{ components: [{ custom_id: "raw" }] }] }] });
  });

  it("accepts Discord's exact limits", () => {
    expect(collapsible({
      items: Array.from({ length: 10 }, () => ({ label: "l".repeat(100), description: "d".repeat(100), components: ["Text"] })),
    }).items).toHaveLength(10);
  });

  it.each([
    ["no items", [], "collapsible-cardinality", "collapsible.items"],
    ["eleven items", Array.from({ length: 11 }).fill(textItem), "collapsible-cardinality", "collapsible.items"],
    ["an item without components", [{ label: "Empty", components: [] }], "collapsible-item-cardinality", "collapsible.items[0].components"],
    ["a missing label", [{ components: ["Text"] }], "string", "collapsible.items[0].label"],
    ["an empty label", [{ ...textItem, label: "" }], "string-length", "collapsible.items[0].label"],
    ["a long label", [{ ...textItem, label: "l".repeat(101) }], "string-length", "collapsible.items[0].label"],
    ["an empty description", [{ ...textItem, description: "" }], "string-length", "collapsible.items[0].description"],
    ["a long description", [{ ...textItem, description: "d".repeat(101) }], "string-length", "collapsible.items[0].description"],
    ["a non-boolean expanded", [{ ...textItem, expanded: "yes" }], "boolean", "collapsible.items[0].expanded"],
    ["a nested collapsible", [{ label: "Outer", components: [collapsible({ items: [textItem] })] }], "component-placement", "collapsible.items[0].components[0].type"],
    ["a nested container", [{ label: "Outer", components: [container("Text")] }], "component-placement", "collapsible.items[0].components[0].type"],
  ])("rejects %s", (_name, items, rule, path) => {
    expect(() => collapsible({ items } as never)).toThrow(expect.objectContaining({ rule, path }));
  });

  it("can be placed in containers and at the top level", () => {
    const value = collapsible({ items: [textItem] });
    expect(container("Title", value).components[1]).toEqual(value);
    expect(v2Message(value).components).toEqual([value]);
    expect(validateMessageComponent(value)).toEqual(value);
    expect(validateContainer(new ContainerBuilder().addCollapsibleComponents(
      new CollapsibleBuilder().addItems({ label: "Item", components: [{ type: ComponentType.TextDisplay, content: "Text" }] }),
    )).components).toEqual([value]);
  });

  it("applies message-wide checks to item children", () => {
    const row = actionRow({ style: "primary", customId: "same", label: "Same" });
    expect(() => v2Message(row, collapsible({ items: [{ label: "Item", components: [row] }] }))).toThrow(expect.objectContaining({
      rule: "unique-custom-id",
      path: "message.components[1].items[0].components[0].components[0].customId",
    }));
    expect(() => v2Message("a".repeat(2001), collapsible({ items: [{ label: "Item", components: ["b".repeat(2000)] }] })))
      .toThrow(expect.objectContaining({ rule: "message-displayable-text-size" }));
  });

  it("counts itself and item children, but not the items, toward the 40-component limit", () => {
    const withChildren = (count: number) => collapsible({
      items: [
        { label: "First", components: ["Text"] },
        { label: "Second", components: Array.from<string>({ length: count - 1 }).fill("Text") },
      ],
    });
    expect(() => v2Message(withChildren(39))).not.toThrow();
    expect(() => v2Message(withChildren(40))).toThrow(expect.objectContaining({
      rule: "message-component-count",
      details: { maximum: 40, actual: 41 },
    }));
  });
});
