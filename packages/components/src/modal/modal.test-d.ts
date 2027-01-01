import type { APILabelComponent, APIModalInteractionResponseCallbackData } from "discord-api-types/v10";
import type {
  ButtonBuilder,
  ButtonInteraction,
  CheckboxBuilder,
  CheckboxComponentData,
  CheckboxGroupBuilder,
  CheckboxGroupComponentData,
  ColorPickerComponentData,
  FileUploadBuilder,
  FileUploadComponentData,
  LabelBuilder,
  LabelComponentData,
  ModalBuilder,
  ModalComponentData,
  RadioGroupBuilder,
  RadioGroupComponentData,
  StringSelectMenuBuilder,
  TextInputBuilder,
  TextInputComponentData,
} from "discord.js";
import type { ModalFieldDefinition } from "./fields";
import type { LabelChildInput, LabelInput, ModalInput } from "./modal";
import { describe, expectTypeOf, it } from "vitest";
import {
  createModalFields,
  modalCheckbox,
  modalColorPicker,
  modalRadioGroup,
  modalStringSelect,
  modalTextInput,
  modalUserSelect,
} from "./fields";
import { buildModal } from "./modal";

describe("modal public types", () => {
  it("accepts Discord.js data and builders", () => {
    expectTypeOf<ModalComponentData>().toExtend<ModalInput>();
    expectTypeOf<ModalBuilder>().toExtend<ModalInput>();
    expectTypeOf<LabelComponentData>().toExtend<LabelInput>();
    expectTypeOf<LabelBuilder>().toExtend<LabelInput>();
    expectTypeOf<TextInputComponentData>().toExtend<LabelChildInput>();
    expectTypeOf<FileUploadComponentData>().toExtend<LabelChildInput>();
    expectTypeOf<RadioGroupComponentData>().toExtend<LabelChildInput>();
    expectTypeOf<CheckboxGroupComponentData>().toExtend<LabelChildInput>();
    expectTypeOf<CheckboxComponentData>().toExtend<LabelChildInput>();
    expectTypeOf<ColorPickerComponentData>().toExtend<LabelChildInput>();
    expectTypeOf<TextInputBuilder>().toExtend<LabelChildInput>();
    expectTypeOf<StringSelectMenuBuilder>().toExtend<LabelChildInput>();
    expectTypeOf<FileUploadBuilder>().toExtend<LabelChildInput>();
    expectTypeOf<RadioGroupBuilder>().toExtend<LabelChildInput>();
    expectTypeOf<CheckboxGroupBuilder>().toExtend<LabelChildInput>();
    expectTypeOf<CheckboxBuilder>().toExtend<LabelChildInput>();
    expectTypeOf<ButtonBuilder>().not.toExtend<LabelChildInput>();
  });

  it("returns a modal that Discord.js can show", () => {
    expectTypeOf(buildModal).returns.toEqualTypeOf<APIModalInteractionResponseCallbackData>();
    expectTypeOf<APIModalInteractionResponseCallbackData>().toExtend<Parameters<ButtonInteraction["showModal"]>[0]>();
  });
});

describe("modal field types", () => {
  const fields = createModalFields({
    reason: modalTextInput({ label: "Reason" }),
    kind: modalStringSelect({ label: "Kind", options: ["bug", { label: "Idea", value: "idea" }], maxValues: 2 }),
    member: modalUserSelect({ label: "Member", required: false }),
    level: modalRadioGroup({ label: "Level", options: ["low", "high"] }),
    sure: modalCheckbox({ label: "Sure?" }),
    color: modalColorPicker({ label: "Color", required: false }),
  });

  it("keeps what the core needs to infer values", () => {
    expectTypeOf(fields.kind.customId).toEqualTypeOf<"kind">();
    expectTypeOf(fields.kind.definition.maxValues).toEqualTypeOf<2>();
    expectTypeOf(fields.kind.definition.options).toEqualTypeOf<readonly ["bug", { readonly label: "Idea"; readonly value: "idea" }]>();
    expectTypeOf(fields.member.definition.required).toEqualTypeOf<false>();
    expectTypeOf(fields.member.definition.type).toEqualTypeOf<"user">();
    expectTypeOf(fields.color.definition).toEqualTypeOf<{ readonly label: "Color"; readonly required: false } & { readonly type: "color" }>();
    expectTypeOf(fields.reason.definition).toExtend<ModalFieldDefinition>();
    expectTypeOf(fields.reason.label()).toEqualTypeOf<APILabelComponent>();
  });

  it("only accepts the texts of each field", () => {
    fields.reason.label({ label: "Raison", placeholder: "…", value: "…" });
    fields.kind.label({ options: { bug: { label: "Un bug" }, idea: { description: "…" } } });
    fields.level.label({ options: { low: { label: "Bas" } } });
    // @ts-expect-error This option does not exist.
    fields.kind.label({ options: { other: { label: "Autre" } } });
    // @ts-expect-error A menu has no written value.
    fields.member.label({ value: "…" });
    // @ts-expect-error A color picker has no placeholder.
    fields.color.label({ placeholder: "…" });
    // @ts-expect-error A checkbox has no placeholder.
    fields.sure.label({ placeholder: "…" });
  });

  it("refuses unknown options", () => {
    // @ts-expect-error This option is misspelled.
    modalTextInput({ label: "Reason", placeHolder: "…" });
    // @ts-expect-error A field needs a label.
    modalUserSelect({ required: false });
    // @ts-expect-error A checkbox cannot be required.
    modalCheckbox({ label: "Sure?", required: true });
    // @ts-expect-error Modals cannot have disabled components.
    modalUserSelect({ label: "Member", disabled: true });
  });
});
