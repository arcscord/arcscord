import type { APIButtonComponent, APIOverflowMenuComponent } from "discord-api-types/v10";
import { ButtonStyle, ComponentType } from "discord-api-types/v10";
import { describe, expect, it, vi } from "vitest";
import { createMockButtonInteraction, createMockClient } from "#/testing";
import { ButtonContext } from "./button_context";

function makeButtonContext(customId = "btn") {
  const client = createMockClient();
  const interaction = createMockButtonInteraction({ customId });
  return new ButtonContext(client, interaction, { locale: "en" });
}

describe("buttonContext", () => {
  it("isButtonContext returns true", () => {
    expect(makeButtonContext().isButtonContext()).toBe(true);
  });

  it("isModalContext returns false", () => {
    expect(makeButtonContext().isModalContext()).toBe(false);
  });

  it("isSelectMenuContext returns false", () => {
    expect(makeButtonContext().isSelectMenuContext()).toBe(false);
  });

  it("isMessageComponentContext returns true", () => {
    expect(makeButtonContext().isMessageComponentContext()).toBe(true);
  });

  it("stores customId from interaction", () => {
    expect(makeButtonContext("my_button").customId).toBe("my_button");
  });

  it("reads and narrows route parameters without treating empty values as absent", () => {
    const client = createMockClient();
    const interaction = createMockButtonInteraction({ customId: "ticket/$" });
    const ctx = new ButtonContext<[], "ticket/{ticketId}">(client, interaction, {
      locale: "en",
      params: { ticketId: "" },
    });

    expect(ctx.getParam("ticketId")).toBe("");
    expect(ctx.hasParam("ticketId")).toBe(true);
    expect(ctx.getParam("missing")).toBeUndefined();
    expect(ctx.hasParam("missing")).toBe(false);
    expect(ctx.getParam("toString")).toBeUndefined();
    expect(ctx.hasParam("toString")).toBe(false);
  });

  it("sends follow-up replies through the shared repliable context", async () => {
    const ctx = makeButtonContext();
    const followUp = vi.fn(async () => ({}));
    ctx.interaction.followUp = followUp as unknown as typeof ctx.interaction.followUp;

    await expect(ctx.followUp("Done", { ephemeral: true })).resolves.toEqual([null, true]);
    expect(followUp).toHaveBeenCalledWith({ content: "Done", ephemeral: true });
    expect(ctx.hasReply).toBe(true);
  });

  it("normalizes follow-up failures", async () => {
    const ctx = makeButtonContext();
    ctx.interaction.followUp = vi.fn(async () => {
      throw new Error("Discord unavailable");
    }) as unknown as typeof ctx.interaction.followUp;

    const [failure] = await ctx.followUp("Done");

    expect(failure).toMatchObject({
      code: "INTERACTION_OPERATION_FAILED",
      metadata: { operation: "followUp" },
    });
    expect(ctx.hasReply).toBe(false);
  });

  describe("disableComponent with an overflow menu in the row", () => {
    const button: APIButtonComponent = { type: ComponentType.Button, style: ButtonStyle.Primary, custom_id: "btn", label: "Button" };
    const menu: APIOverflowMenuComponent = {
      type: ComponentType.OverflowMenu,
      groups: [{ label: "Group", components: [{ type: ComponentType.MenuActionItem, custom_id: "item", label: "Item" }] }],
    };

    function makeRowContext() {
      const ctx = makeButtonContext();
      const { groups: _groups, ...menuData } = menu;
      const row = {
        type: ComponentType.ActionRow,
        data: { type: ComponentType.ActionRow },
        components: [
          { type: button.type, customId: "btn", data: button, toJSON: () => button },
          // discord.js keeps `groups` out of `data`; only `toJSON()` returns the full menu.
          { type: menu.type, data: menuData, toJSON: () => menu },
        ],
      };
      const update = vi.fn(async () => ({}));
      Object.assign(ctx.interaction, { message: { components: [row] }, componentType: ComponentType.Button, update });
      return { ctx, update };
    }

    it("keeps an untouched menu intact when only the used component is disabled", async () => {
      const { ctx, update } = makeRowContext();
      await expect(ctx.disableComponent("component")).resolves.toEqual([null, true]);
      expect(update).toHaveBeenCalledWith({
        components: [{ type: ComponentType.ActionRow, components: [{ ...button, disabled: true }, menu] }],
      });
    });

    it.each(["actionRow", "all"] as const)("disables every menu item for the %s selection", async (selection) => {
      const { ctx, update } = makeRowContext();
      await expect(ctx.disableComponent(selection)).resolves.toEqual([null, true]);
      expect(update).toHaveBeenCalledWith({
        components: [{
          type: ComponentType.ActionRow,
          components: [
            { ...button, disabled: true },
            {
              type: ComponentType.OverflowMenu,
              groups: [{ label: "Group", components: [{ type: ComponentType.MenuActionItem, custom_id: "item", label: "Item", disabled: true }] }],
            },
          ],
        }],
      });
    });
  });
});
