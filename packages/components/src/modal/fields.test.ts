import { ChannelType, ComponentType } from "discord-api-types/v10";
import { describe, expect, it } from "vitest";
import {
  createModalFields,
  modalChannelSelect,
  modalCheckbox,
  modalCheckboxGroup,
  modalColorPicker,
  modalFileUpload,
  modalMentionableSelect,
  modalRadioGroup,
  modalRoleSelect,
  modalStringSelect,
  modalTextInput,
  modalUserSelect,
} from "./fields";

describe("modal fields", () => {
  it("describes a field with data only", () => {
    expect(modalTextInput({ label: "Reason", required: false })).toEqual({ type: "text", label: "Reason", required: false });
  });

  it("names every field and creates its component", () => {
    const fields = createModalFields({
      text: modalTextInput({ label: "Text", maxLength: 10 }),
      string: modalStringSelect({ label: "String", options: ["a", { label: "B", value: "b" }], maxValues: 2 }),
      user: modalUserSelect({ label: "User", required: false }),
      role: modalRoleSelect({ label: "Role" }),
      mentionable: modalMentionableSelect({ label: "Mentionable" }),
      channel: modalChannelSelect({ label: "Channel", channelTypes: ["guildText"] }),
      file: modalFileUpload({ label: "File", fileTypes: ["image"] }),
      radio: modalRadioGroup({ label: "Radio", options: ["a", "b"] }),
      group: modalCheckboxGroup({ label: "Group", options: ["a"] }),
      color: modalColorPicker({ label: "Color", default: 0xFF0000, required: false }),
      checkbox: modalCheckbox({ label: "Checkbox", description: "Yes?", default: true }),
    });
    const options = [{ label: "a", value: "a" }];
    expect(Object.values(fields).map(field => field.label().component)).toEqual([
      { type: ComponentType.TextInput, custom_id: "text", style: 1, max_length: 10 },
      { type: ComponentType.StringSelect, custom_id: "string", options: [...options, { label: "B", value: "b" }], max_values: 2 },
      { type: ComponentType.UserSelect, custom_id: "user", required: false },
      { type: ComponentType.RoleSelect, custom_id: "role" },
      { type: ComponentType.MentionableSelect, custom_id: "mentionable" },
      { type: ComponentType.ChannelSelect, custom_id: "channel", channel_types: [ChannelType.GuildText] },
      { type: ComponentType.FileUpload, custom_id: "file", file_types: ["image"] },
      { type: ComponentType.RadioGroup, custom_id: "radio", options: [...options, { label: "b", value: "b" }] },
      { type: ComponentType.CheckboxGroup, custom_id: "group", options },
      { type: ComponentType.ColorPicker, custom_id: "color", default: 0xFF0000, required: false },
      { type: ComponentType.Checkbox, custom_id: "checkbox", default: true },
    ]);
    expect(fields.checkbox.label()).toMatchObject({ type: ComponentType.Label, label: "Checkbox", description: "Yes?" });
  });

  it("replaces texts without changing the definition", () => {
    const { kind, reason } = createModalFields({
      kind: modalStringSelect({ label: "Kind", placeholder: "Choose", options: ["bug", { label: "Idea", value: "idea", default: true }] }),
      reason: modalTextInput({ label: "Reason", style: "paragraph", value: "Default" }),
    });
    expect(kind.label({
      label: "Type",
      description: "Une aide",
      placeholder: undefined,
      options: { bug: { label: "Un bug", description: "Cassé" }, idea: { label: "Une idée" } },
    })).toEqual({
      type: ComponentType.Label,
      label: "Type",
      description: "Une aide",
      component: {
        type: ComponentType.StringSelect,
        custom_id: "kind",
        placeholder: "Choose",
        options: [
          { label: "Un bug", value: "bug", description: "Cassé" },
          { label: "Une idée", value: "idea", default: true },
        ],
      },
    });
    expect(kind.label()).toMatchObject({ label: "Kind", component: { options: [{ label: "bug" }, { label: "Idea" }] } });
    expect(reason.label({ value: "" }).component).toMatchObject({ style: 2, value: "" });
  });

  it("checks fields when they are created", () => {
    expect(() => createModalFields({ kind: modalRadioGroup({ label: "Kind", options: ["only"] }) })).toThrow(expect.objectContaining({
      rule: "modal-group-options",
      path: "fields.kind.component.options",
    }));
  });
});
