import type { APIModalInteractionResponseCallbackData } from "discord-api-types/v10";
import type { ModalSubmitInteraction } from "discord.js";
import {
  buildModal,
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
} from "@arcscord/components";
import { componentIds } from "./ids";

const inputs = createModalFields({
  reason: modalTextInput({ label: "Reason", description: "A few words", style: "paragraph", maxLength: 200 }),
  kind: modalStringSelect({ label: "Kind", options: ["bug", { label: "New idea", value: "idea", emoji: "💡" }], maxValues: 2 }),
  member: modalUserSelect({ label: "User (optional)", required: false }),
  role: modalRoleSelect({ label: "Role (optional)", required: false }),
});

const choices = createModalFields({
  target: modalMentionableSelect({ label: "User or role (optional)", required: false }),
  channel: modalChannelSelect({ label: "Text channel (optional)", channelTypes: ["guildText"], required: false }),
  level: modalRadioGroup({ label: "Level", options: ["low", { label: "High", value: "high", description: "Very important" }] }),
  days: modalCheckboxGroup({ label: "Days (optional)", options: ["monday", "tuesday"], minValues: 0, required: false }),
  sure: modalCheckbox({ label: "Are you sure?", default: true }),
});

const extras = createModalFields({
  proof: modalFileUpload({ label: "Image (optional)", fileTypes: ["image"], minValues: 0, maxValues: 2, required: false }),
  color: modalColorPicker({ label: "Color (optional)", default: 0x5865F2, required: false }),
});

/** Modals by the custom ID of the button that opens them. */
export const modals: Readonly<Record<string, () => APIModalInteractionResponseCallbackData>> = {
  [componentIds.modals.inputs]: () => buildModal({
    title: "Text and select menus",
    customId: componentIds.modals.inputs,
    components: [
      "Strings become **text displays**.",
      inputs.reason.label({ label: "Reason (translated)", placeholder: "Replaced text" }),
      inputs.kind.label({ options: { bug: { label: "A bug", description: "Replaced option" } } }),
      inputs.member.label(),
      inputs.role.label(),
    ],
  }),
  [componentIds.modals.choices]: () => buildModal({
    title: "Choices",
    customId: componentIds.modals.choices,
    components: Object.values(choices).map(field => field.label()),
  }),
  [componentIds.modals.extras]: () => buildModal({
    title: "Files and colors",
    customId: componentIds.modals.extras,
    components: Object.values(extras).map(field => field.label()),
  }),
};

/** Reads the answers with Discord.js, without the text written by the user. */
export function readModal({ customId, fields }: ModalSubmitInteraction): object {
  switch (customId) {
    case componentIds.modals.inputs:
      return {
        reasonLength: fields.getTextInputValue(inputs.reason.customId).length,
        kind: fields.getStringSelectValues(inputs.kind.customId),
        users: fields.getSelectedUsers(inputs.member.customId)?.size ?? 0,
        roles: fields.getSelectedRoles(inputs.role.customId)?.size ?? 0,
      };
    case componentIds.modals.choices: {
      const target = fields.getSelectedMentionables(choices.target.customId);
      return {
        targets: target ? target.users.size + target.roles.size : 0,
        channels: fields.getSelectedChannels(choices.channel.customId)?.size ?? 0,
        level: fields.getRadioGroup(choices.level.customId),
        days: fields.getCheckboxGroup(choices.days.customId),
        sure: fields.getCheckbox(choices.sure.customId),
      };
    }
    default:
      return {
        files: fields.getUploadedFiles(extras.proof.customId)?.size ?? 0,
        color: fields.getPickedColor(extras.color.customId),
      };
  }
}
