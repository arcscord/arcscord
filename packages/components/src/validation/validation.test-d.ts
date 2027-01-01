import type { APIButtonComponent, APITextDisplayComponent } from "discord-api-types/v10";
import type { MessageActionRow } from "../interactive/action-row";
import type { MessageV2Payload } from "../message/message";
import { ButtonStyle, ComponentType, MessageFlags } from "discord-api-types/v10";
import { TextDisplayBuilder } from "discord.js";
import { describe, expectTypeOf, it } from "vitest";
import { validateActionRow, validateButton, validateTextDisplay, validateV2Message } from ".";
import { v2Message } from "../message/message";

describe("validator public types", () => {
  it("returns Discord API data", () => {
    const builder = new TextDisplayBuilder().setContent("Builder");
    const raw = { type: 10, content: "Raw" } as APITextDisplayComponent;
    expectTypeOf(validateTextDisplay(builder)).toEqualTypeOf<APITextDisplayComponent>();
    expectTypeOf(validateTextDisplay(raw)).toEqualTypeOf<APITextDisplayComponent>();

    const data = {
      type: ComponentType.Button,
      style: ButtonStyle.Primary,
      customId: "save",
      label: "Save",
    } as const;
    expectTypeOf(validateButton(data)).toEqualTypeOf<APIButtonComponent>();
    expectTypeOf(validateActionRow({ type: ComponentType.ActionRow, components: [data] })).toEqualTypeOf<MessageActionRow>();
  });

  it("keeps the type of other message options", () => {
    expectTypeOf(validateV2Message(v2Message("Body"))).toExtend<MessageV2Payload>();
    const reply = validateV2Message({ components: ["Body"], flags: MessageFlags.IsComponentsV2, ephemeral: true });
    expectTypeOf(reply).toExtend<MessageV2Payload>();
    expectTypeOf(reply.ephemeral).toEqualTypeOf<true>();
    const migration = validateV2Message({ components: ["Body"], flags: MessageFlags.IsComponentsV2, content: null });
    expectTypeOf(migration.content).toEqualTypeOf<null>();
  });
});
