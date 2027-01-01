import {
  accessory,
  actionRow,
  collapsible,
  container,
  file,
  isMessageComponentValidationError,
  mediaGallery,
  menuActionItem,
  modalLabel,
  overflowMenu,
  section,
  separator,
  text,
  thumbnail,
  v2Message,
  validateActionRow,
  validateButton,
  validateCollapsible,
  validateContainer,
  validateFile,
  validateLabel,
  validateMediaGallery,
  validateMediaGalleryItem,
  validateMenuActionItem,
  validateMessageComponent,
  validateModal,
  validateOverflowMenu,
  validateSection,
  validateSelectMenu,
  validateSeparator,
  validateTextDisplay,
  validateThumbnail,
  validateV2Message,
} from "@arcscord/components";
import { ButtonStyle, ComponentType } from "discord-api-types/v10";
import { StringSelectMenuBuilder } from "discord.js";

type ValidationCheck = {
  readonly name: string;
  readonly run: () => unknown;
};

export function runValidationSuite(): string {
  const button = {
    type: ComponentType.Button,
    style: ButtonStyle.Primary,
    customId: "validation-button",
    label: "Validate",
  } as const;
  const select = new StringSelectMenuBuilder()
    .setCustomId("validation-select")
    .addOptions({ label: "One", value: "one" });
  const row = actionRow(button);
  const thumb = thumbnail({ media: { url: "https://cdn.discordapp.com/embed/avatars/0.png" } });
  const galleryItem = { media: { url: "https://cdn.discordapp.com/embed/avatars/1.png" }, description: "Test image" };
  const gallery = mediaGallery({ items: [galleryItem] });
  const fileComponent = file({ file: { url: "attachment://validation.txt" } });
  const sectionComponent = section("Validation section", accessory(thumb));
  const containerComponent = container("Validation container", separator(), row);
  const menuItem = menuActionItem({ customId: "validation-menu-item", label: "Validate" });
  const menu = overflowMenu({ groups: [{ components: [menuItem] }] });
  const collapsibleComponent = collapsible({ items: [{ label: "Validation", components: ["Validation collapsible"] }] });
  const message = v2Message(containerComponent);
  const label = modalLabel({ label: "Validation", component: select });

  const checks: readonly ValidationCheck[] = [
    { name: "validateTextDisplay", run: () => validateTextDisplay(text("Valid")) },
    { name: "validateSeparator", run: () => validateSeparator(separator({ spacing: "large" })) },
    { name: "validateThumbnail", run: () => validateThumbnail(thumb) },
    { name: "validateMediaGalleryItem", run: () => validateMediaGalleryItem(galleryItem) },
    { name: "validateMediaGallery", run: () => validateMediaGallery(gallery) },
    { name: "validateFile", run: () => validateFile(fileComponent) },
    { name: "validateButton", run: () => validateButton(button) },
    { name: "validateSelectMenu", run: () => validateSelectMenu(select) },
    { name: "validateMenuActionItem", run: () => validateMenuActionItem(menuItem) },
    { name: "validateOverflowMenu", run: () => validateOverflowMenu(menu) },
    { name: "validateActionRow", run: () => validateActionRow(row) },
    { name: "validateSection", run: () => validateSection(sectionComponent) },
    { name: "validateCollapsible", run: () => validateCollapsible(collapsibleComponent) },
    { name: "validateContainer", run: () => validateContainer(containerComponent) },
    { name: "validateMessageComponent", run: () => validateMessageComponent(button) },
    { name: "validateLabel", run: () => validateLabel(label) },
    { name: "validateModal", run: () => validateModal({ title: "Validation", customId: "validation-modal", components: [label] }) },
    { name: "validateV2Message", run: () => validateV2Message(message) },
  ];

  const results = checks.map((check) => {
    try {
      check.run();
      return `- ✅ \`${check.name}\``;
    }
    catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      return `- ❌ \`${check.name}\`: ${detail}`;
    }
  });

  let expectedFailure = "The invalid-input check did not fail.";
  try {
    validateTextDisplay("");
  }
  catch (error) {
    expectedFailure = isMessageComponentValidationError(error)
      ? `Captured \`${error.name}\`: rule=\`${error.rule}\`, path=\`${error.path}\``
      : `Captured unexpected error: ${String(error)}`;
  }

  return [
    "## Runtime validation suite",
    `${checks.length}/${checks.length} public validator entry points executed:`,
    ...results,
    "",
    "### Expected invalid input",
    expectedFailure,
  ].join("\n");
}
