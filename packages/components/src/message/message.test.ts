import { ComponentType, MessageFlags } from "discord-api-types/v10";
import { ContainerBuilder, MessageFlagsBitField, TextDisplayBuilder } from "discord.js";
import { describe, expect, it } from "vitest";
import { container } from "../layout/container";
import { v2Message } from "./message";

describe("v2Message", () => {
  it("sets Components V2 while preserving every resolvable flag", () => {
    const result = v2Message({ flags: [MessageFlags.Ephemeral, MessageFlags.SuppressNotifications] }, "Hello");
    expect(Number(result.flags) & MessageFlags.IsComponentsV2).toBeTruthy();
    expect(Number(result.flags) & MessageFlags.Ephemeral).toBeTruthy();
    expect(Number(result.flags) & MessageFlags.SuppressNotifications).toBeTruthy();
  });

  it.each([
    ["a number", MessageFlags.Ephemeral],
    ["a numeric string", "64"],
    ["a name", "Ephemeral"],
    ["a Discord.js bit field", new MessageFlagsBitField("Ephemeral")],
    ["a nested list", [["Ephemeral"], new MessageFlagsBitField()]],
  ] as const)("resolves flags from %s", (_, flags) => {
    expect(v2Message({ flags }, "Hello").flags).toBe(MessageFlags.Ephemeral | MessageFlags.IsComponentsV2);
  });

  it.each([-1, 1.5, "Unknown", "toString", null, {}, ["Unknown"]])("rejects unresolvable flags %j", (flags) => {
    expect(() => v2Message({ flags } as never, "Hello")).toThrow(expect.objectContaining({
      rule: "message-flags",
      path: "message.flags",
    }));
  });

  it("returns other options unchanged", () => {
    const files = [Symbol("file")];
    expect(v2Message({ ephemeral: true, files }, "Hello")).toEqual({
      ephemeral: true,
      files,
      flags: MessageFlags.IsComponentsV2,
      components: [{ type: ComponentType.TextDisplay, content: "Hello" }],
    });
  });

  it("preserves explicit legacy-field resets for message migrations", () => {
    expect(v2Message({ content: null, embeds: [], stickers: [] }, "Migrated")).toMatchObject({
      content: null,
      embeds: [],
      stickers: [],
      components: [{ type: ComponentType.TextDisplay, content: "Migrated" }],
    });
  });

  it("distinguishes a builder passed first from message options", () => {
    const builder = new ContainerBuilder().addTextDisplayComponents(
      new TextDisplayBuilder().setContent("Builder message"),
    );
    expect(v2Message(builder)).toMatchObject({
      components: [{ type: ComponentType.Container, components: [{ content: "Builder message" }] }],
    });
  });

  it("normalizes raw API objects recursively", () => {
    expect(v2Message({
      type: ComponentType.Container,
      accent_color: 0x123456,
      components: [{ type: ComponentType.TextDisplay, content: "Raw" }],
    })).toMatchObject({
      components: [{ accent_color: 0x123456, components: [{ content: "Raw" }] }],
    });
  });

  it("accepts helper output", () => {
    expect(v2Message(container("Hello")).components).toHaveLength(1);
  });
});
