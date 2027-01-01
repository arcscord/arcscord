import { ComponentType, TextInputStyle } from "discord-api-types/v10";
import {
  ActionRowBuilder,
  FileUploadBuilder,
  LabelBuilder,
  ModalBuilder,
  TextDisplayBuilder,
  TextInputBuilder,
} from "discord.js";
import { describe, expect, it } from "vitest";
import { validateLabel, validateModal } from "../validation";
import { buildModal, modalLabel } from "./modal";

const textInput = { type: ComponentType.TextInput, customId: "reason", style: TextInputStyle.Short } as const;

function label(component: object): unknown {
  return () => validateLabel({ type: ComponentType.Label, label: "Label", component } as never);
}

describe("buildModal", () => {
  it("creates Discord API data from strings, data, and builders", () => {
    expect(buildModal({
      title: "Report",
      customId: "report",
      components: [
        "Intro",
        new TextDisplayBuilder().setContent("Builder"),
        modalLabel({ label: "Reason", description: "Be brief", component: { ...textInput, minLength: 1, maxLength: 20, required: false } }),
        new LabelBuilder().setLabel("Proof").setFileUploadComponent(new FileUploadBuilder().setCustomId("proof").setMaxValues(3)),
      ],
    })).toEqual({
      title: "Report",
      custom_id: "report",
      components: [
        { type: ComponentType.TextDisplay, content: "Intro" },
        { type: ComponentType.TextDisplay, content: "Builder" },
        {
          type: ComponentType.Label,
          label: "Reason",
          description: "Be brief",
          component: { type: ComponentType.TextInput, custom_id: "reason", style: 1, min_length: 1, max_length: 20, required: false },
        },
        { type: ComponentType.Label, label: "Proof", component: { type: ComponentType.FileUpload, custom_id: "proof", max_values: 3 } },
      ],
    });
  });

  it("keeps complete builders and the action rows that Discord deprecated", () => {
    const builder = new ModalBuilder().setTitle("Old").setCustomId("old").addComponents(
      new ActionRowBuilder<TextInputBuilder>().addComponents(
        new TextInputBuilder().setCustomId("name").setLabel("Name").setStyle(TextInputStyle.Short),
      ),
    );
    const modal = buildModal(builder);
    expect(modal).toEqual(builder.toJSON());
    expect(validateModal(modal)).toEqual(modal);
  });

  it.each([
    ["long title", { title: "t".repeat(46) }, "string-length", "modal.title"],
    ["missing custom id", { customId: undefined }, "string", "modal.customId"],
    ["no component", { components: [] }, "modal-components", "modal.components"],
    ["six components", { components: Array.from({ length: 6 }).fill("Text") }, "modal-components", "modal.components"],
    ["unlabeled input", { components: [textInput] }, "component-placement", "modal.components[0].type"],
    ["two inputs in a row", { components: [{ type: 1, components: [{ ...textInput, label: "A" }, { ...textInput, label: "B" }] }] }, "action-row-cardinality", "modal.components[0].components"],
    ["duplicate custom id", { components: [1, 2].map(() => ({ type: 18, label: "A", component: textInput })) }, "unique-custom-id", "modal.components[1].component.customId"],
    ["duplicate id", { components: [{ type: 10, id: 3, content: "A" }, { type: 18, label: "A", component: { ...textInput, id: 3 } }] }, "unique-component-id", "modal.components[1].component.id"],
  ])("rejects a modal with %s", (_, change, rule, path) => {
    expect(() => buildModal({ title: "Title", customId: "modal", components: ["Text"], ...change } as never)).toThrow(expect.objectContaining({ rule, path }));
  });
});

describe("modal component validation", () => {
  const options = (count: number) => Array.from({ length: count }, (_, index) => ({ label: `Option ${index}`, value: String(index) }));
  const radio = { type: ComponentType.RadioGroup, customId: "a" };
  const group = { type: ComponentType.CheckboxGroup, customId: "a" };
  const file = { type: ComponentType.FileUpload, customId: "a" };
  const select = { type: ComponentType.StringSelect, customId: "a", options: options(2) };

  it.each([
    ["a label on a labeled input", { ...textInput, label: "Twice" }, "text-input-label", "label"],
    ["an unknown text style", { ...textInput, style: 3 }, "text-input-style", "style"],
    ["inverted text lengths", { ...textInput, minLength: 5, maxLength: 4 }, "text-input-bounds", undefined],
    ["a long placeholder", { ...textInput, placeholder: "p".repeat(101) }, "string-length", "placeholder"],
    ["a disabled menu", { ...select, disabled: true }, "modal-disabled-component", "disabled"],
    ["a required menu without minimum", { ...select, minValues: 0 }, "modal-required-minimum", "minValues"],
    ["one radio option", { ...radio, options: options(1) }, "modal-group-options", "options"],
    ["eleven radio options", { ...radio, options: options(11) }, "modal-group-options", "options"],
    ["two default radio options", { ...radio, options: options(2).map(option => ({ ...option, default: true })) }, "modal-group-defaults", "options"],
    ["equal radio values", { ...radio, options: ["a", "a"] }, "modal-group-option-value", "options[1]"],
    ["an empty checkbox group", { ...group, options: [] }, "modal-group-options", "options"],
    ["too many required checkboxes", { ...group, options: options(2), minValues: 3 }, "modal-field-bounds", undefined],
    ["a required checkbox group without minimum", { ...group, options: options(2), minValues: 0 }, "modal-required-minimum", "minValues"],
    ["eleven files", { ...file, maxValues: 11 }, "integer-range", "maxValues"],
    ["a required upload without minimum", { ...file, minValues: 0 }, "modal-required-minimum", "minValues"],
    ["an unknown file type", { ...file, fileTypes: ["pdf"] }, "file-type", "fileTypes[0]"],
    ["an invalid color", { type: ComponentType.ColorPicker, customId: "a", default: 0x1000000 }, "integer-range", "default"],
    ["a button", { type: ComponentType.Button, customId: "a", style: 1, label: "A" }, "component-placement", "type"],
  ])("rejects %s", (_, component, rule, field) => {
    expect(label(component)).toThrow(expect.objectContaining({
      rule,
      path: field === undefined ? "label.component" : `label.component.${field}`,
    }));
  });

  it("keeps the API fields of every component", () => {
    const components = [
      { type: ComponentType.StringSelect, custom_id: "a", options: options(2), required: false, min_values: 0, max_values: 2 },
      { type: ComponentType.UserSelect, custom_id: "a", required: true },
      { type: ComponentType.FileUpload, custom_id: "a", file_types: ["image", ".pdf"], min_values: 0, max_values: 10, required: false },
      { type: ComponentType.RadioGroup, custom_id: "a", options: options(10), required: false },
      { type: ComponentType.CheckboxGroup, custom_id: "a", options: options(3), min_values: 1, max_values: 2 },
      { type: ComponentType.Checkbox, custom_id: "a", default: true, id: 2 },
      { type: ComponentType.ColorPicker, custom_id: "a", default: 0xFF0000, required: false },
      { type: ComponentType.TextInput, custom_id: "a", style: 2, value: "", placeholder: "Text", required: true },
    ];
    for (const component of components) {
      expect(validateLabel({ type: ComponentType.Label, label: "Label", component } as never).component).toEqual(component);
    }
  });
});
