import type { MessageV2Payload } from "@arcscord/components";
import type { APIContainerComponent } from "discord-api-types/v10";
import type { InteractionReplyOptions, MessageEditOptions } from "discord.js";
import { Buffer } from "node:buffer";
import { fileURLToPath } from "node:url";
import {
  accessory,
  actionRow,
  button,
  channelSelectMenu,
  collapsible,
  container,
  file,
  linkButton,
  mediaGallery,
  mentionableSelectMenu,
  menuActionItem,
  overflowMenu,
  roleSelectMenu,
  section,
  separator,
  stringSelectMenu,
  text,
  thumbnail,
  userSelectMenu,
  v2Message,
} from "@arcscord/components";
import { ButtonStyle, ComponentType } from "discord-api-types/v10";
import {
  AttachmentBuilder,
  ButtonBuilder,
  StringSelectMenuOptionBuilder,
  TextDisplayBuilder,
} from "discord.js";
import { componentIds } from "./ids";
import { runValidationSuite } from "./validation-suite";

const logoPath = fileURLToPath(new URL("../../../website/assets/brand/icon.png", import.meta.url));

function testButton(label: string, customId: string, style: ButtonStyle): ButtonBuilder {
  return new ButtonBuilder().setCustomId(customId).setLabel(label).setStyle(style);
}

export function layoutScenario(): MessageV2Payload {
  return v2Message(
    container(
      { accentColor: 0x5865F2 },
      text("# Components V2 layout\nA standalone `@arcscord/components` composition."),
      separator({ divider: true, spacing: "large" }),
      section(
        "## Section with an accessory",
        "The button is placed directly in the section accessory slot.",
        accessory(testButton("Inspect", componentIds.buttons.primary, ButtonStyle.Primary)),
      ),
      separator({ divider: false, spacing: "small" }),
      "Strings are automatically normalized into text display components.",
      actionRow(
        testButton("Success", componentIds.buttons.success, ButtonStyle.Success),
        testButton("Danger", componentIds.buttons.danger, ButtonStyle.Danger),
      ),
    ),
  );
}

export function mediaScenario(): InteractionReplyOptions {
  const image = new AttachmentBuilder(logoPath, {
    name: "icon.png",
    description: "Arcscord logo used by the Components V2 media test",
  });
  const report = new AttachmentBuilder(Buffer.from("@arcscord/components standalone file test\n", "utf8"), {
    name: "components-report.txt",
    description: "Components V2 file test",
  });

  return v2Message(
    { files: [image, report] },
    container(
      { accentColor: 0x57F287, spoiler: false },
      "# Media and attachments",
      section(
        "The thumbnail and gallery resolve an uploaded `attachment://` URL.",
        accessory(thumbnail({
          media: { url: "attachment://icon.png" },
          description: "Test thumbnail",
        })),
      ),
      mediaGallery({
        items: [{
          media: { url: "attachment://icon.png" },
          description: "Attachment-backed gallery item",
          spoiler: true,
        }],
      }),
      separator({ divider: true }),
      file({
        file: { url: "attachment://components-report.txt" },
        spoiler: false,
      }),
    ),
  );
}

export function interactionsScenario(): MessageV2Payload {
  return v2Message(
    container(
      { accentColor: 0xFEE75C },
      "# Interactive components\nEvery interaction is routed by this plain Discord.js bot.",
      actionRow(
        button({ label: "Primary", customId: componentIds.buttons.primary, style: "primary", emoji: "✨" }),
        button({ label: "Secondary", customId: componentIds.buttons.secondary, style: "secondary" }),
        button({ label: "Success", customId: componentIds.buttons.success, style: "success" }),
        button({ label: "Danger", customId: componentIds.buttons.danger, style: "danger" }),
        linkButton({ label: "Link", url: "https://arcscord.dev" }),
      ),
      actionRow(stringSelectMenu({
        customId: componentIds.selects.string,
        placeholder: "Choose test values",
        minValues: 1,
        maxValues: 2,
        options: [
          "alpha",
          { label: "Beta", value: "beta", description: "An option with a description", emoji: "🧪" },
          new StringSelectMenuOptionBuilder().setLabel("Gamma").setValue("gamma"),
        ],
      })),
      actionRow(userSelectMenu({ customId: componentIds.selects.user, placeholder: "Select users" })),
      actionRow(roleSelectMenu({ customId: componentIds.selects.role, placeholder: "Select roles" })),
      actionRow(mentionableSelectMenu({ customId: componentIds.selects.mentionable, placeholder: "Select mentionables" })),
      actionRow(channelSelectMenu({
        customId: componentIds.selects.channel,
        placeholder: "Select a text channel",
        channelTypes: ["guildText"],
      })),
    ),
  );
}

export function modalsScenario(): MessageV2Payload {
  return v2Message(
    "# Modals\nEach button opens a modal. Together, they have every modal component.",
    actionRow(
      button({ label: "Text and menus", customId: componentIds.modals.inputs, style: "primary" }),
      button({ label: "Choices", customId: componentIds.modals.choices, style: "primary" }),
      button({ label: "Files and colors", customId: componentIds.modals.extras, style: "primary" }),
    ),
  );
}

export function menusScenario(): MessageV2Payload {
  return v2Message(
    "# Overflow menus, collapsibles, and thumbnail sizes",
    actionRow(
      testButton("Primary", componentIds.buttons.primary, ButtonStyle.Primary),
      overflowMenu(
        {
          label: "Actions",
          components: [
            menuActionItem({ customId: componentIds.menuItems.default, label: "Default", description: "A standard action", emoji: "✨" }),
            menuActionItem({ customId: componentIds.menuItems.danger, label: "Danger", style: "danger" }),
          ],
        },
        { components: [menuActionItem({ style: "link", url: "https://arcscord.dev", label: "Link" })] },
      ),
    ),
    section(
      "An overflow menu can also be a section accessory.",
      accessory(overflowMenu({ components: [{ customId: componentIds.menuItems.section, label: "From a section" }] })),
    ),
    container(
      collapsible({
        items: (["large", "medium", "small"] as const).map((size, index) => ({
          label: `Thumbnail: ${size}`,
          description: "Expand to see the thumbnail",
          expanded: index === 0,
          components: [section(
            `Thumbnail with the \`${size}\` size.`,
            accessory(thumbnail({ media: { url: "https://cdn.discordapp.com/embed/avatars/0.png" }, size })),
          )],
        })),
      }),
    ),
  );
}

export function inputsScenario(): MessageV2Payload {
  const rawContainer: APIContainerComponent = {
    type: ComponentType.Container,
    accent_color: 0xEB459E,
    components: [
      { type: ComponentType.TextDisplay, content: "## Raw Discord API object\nSnake-case fields are normalized." },
      {
        type: ComponentType.ActionRow,
        components: [{
          type: ComponentType.Button,
          style: ButtonStyle.Secondary,
          custom_id: componentIds.buttons.secondary,
          label: "Raw API button",
        }],
      },
    ],
  };

  return v2Message(
    new TextDisplayBuilder().setContent("# Accepted input formats\nThis title is a Discord.js `TextDisplayBuilder`."),
    rawContainer,
    container(
      "## Helper and compatibility data",
      actionRow({
        style: "green",
        customId: componentIds.buttons.success,
        label: "String-style compatibility button",
      }),
    ),
  );
}

export function validationScenario(): MessageV2Payload {
  return v2Message(
    container(
      { accentColor: 0x57F287 },
      runValidationSuite(),
    ),
  );
}

export function migratedScenario(): MessageEditOptions {
  return v2Message(
    { content: null },
    container(
      { accentColor: 0x57F287 },
      "# Migration successful",
      "The legacy `content` field was explicitly reset to `null` and the Components V2 flag was added.",
    ),
  );
}

export function migrationStarter(): InteractionReplyOptions {
  return {
    content: "Legacy Discord message. Click the button to migrate it to Components V2.",
    components: [
      {
        type: ComponentType.ActionRow,
        components: [testButton("Migrate now", componentIds.migration, ButtonStyle.Primary)],
      },
    ],
  };
}
