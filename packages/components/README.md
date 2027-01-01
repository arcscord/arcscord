<p align="center">
  <a href="https://arcscord.dev/">
    <img src="https://arcscord.dev/img/brand-wordmark.webp" alt="Arcscord" width="380" />
  </a>
</p>

# @arcscord/components

[![npm version](https://badge.fury.io/js/@arcscord%2Fcomponents.svg)](https://www.npmjs.com/package/@arcscord/components)
[![Discord](https://discord.com/api/guilds/1012097557532528791/widget.png?style=shield)](https://discord.gg/4geBanVWGR)

Typed helpers that build Discord messages and modals, and check them before they are sent. They return plain Discord API data, so they work with Discord.js, with another library, or with direct HTTP requests. The package only depends on `discord-api-types`.

Coming from version 1? Read the [migration guide](https://github.com/arcscord/arcscord/blob/main/packages/components/MIGRATION.md).

## Installation

```sh
pnpm add @arcscord/components
```

The Arcscord 2 adapters, `@arcscord/adapter-discordjs` and `@arcscord/adapter-api`, already export every helper, with a `v2Message` that knows their message options. Arcscord 1 exports version 1 of this package.

## Messages

```ts
import type { InteractionReplyOptions } from "discord.js";
import {
  accessory,
  actionRow,
  button,
  container,
  createV2Message,
  linkButton,
  section,
  separator,
  stringSelectMenu,
} from "@arcscord/components";

const v2Message = createV2Message<InteractionReplyOptions>();

await interaction.reply(v2Message(
  { allowedMentions: { parse: [] } },
  container(
    { accentColor: 0x5865F2 },
    "## Support",
    section(
      "Read the documentation first.",
      accessory(linkButton({ url: "https://example.com", label: "Documentation" })),
    ),
    separator({ divider: true, spacing: "large" }),
    actionRow(button({ customId: "open", label: "Open a request", style: "primary" })),
    actionRow(stringSelectMenu({ customId: "kind", options: ["Bug", { label: "New idea", value: "idea" }] })),
  ),
));
```

The options are optional, and the `IsComponentsV2` flag is added for you.

`createV2Message<Options>()` checks the options of one message type of your library. The `v2Message` exported by this package does not know that library: it returns the options unchanged, so it cannot report a misspelled one.

To edit a message that used the old fields, clear them in the options:

```ts
await message.edit(v2Message({ content: null, embeds: [] }, "New content"));
```

Discord.js sends this data as it is. This is not guaranteed for a client with a custom `jsonTransformer`.

## Modals

```ts
import { buildModal, createModalFields, modalTextInput, modalUserSelect } from "@arcscord/components";

const fields = createModalFields({
  reason: modalTextInput({ label: "Reason", style: "paragraph" }),
  member: modalUserSelect({ label: "Member", required: false }),
});

await interaction.showModal(buildModal({
  title: "Report",
  customId: "report",
  components: [
    "Tell us what happened.",
    fields.reason.label(),
    fields.member.label({ label: "Who was it?" }),
  ],
}));
```

- The name of a field is its `custom_id`. Fields are checked when they are created.
- A field is required unless it has `required: false`. A single checkbox is never required.
- `label()` creates the component and its label. Its argument replaces texts for one display, for example to translate them.
- To read the answers, use your library. With Discord.js: `interaction.fields.getTextInputValue("reason")`.

There is a helper for each modal component: `modalTextInput`, `modalStringSelect`, `modalUserSelect`, `modalRoleSelect`, `modalMentionableSelect`, `modalChannelSelect`, `modalFileUpload`, `modalRadioGroup`, `modalCheckboxGroup`, `modalCheckbox`, and `modalColorPicker`. Use `modalLabel({ label, component })` for a component that you already have as data or as a builder.

## Accepted inputs

Nested components accept:

- the objects returned by the helpers;
- raw API objects, such as `APIContainerComponent`;
- camelCase data, such as the `*ComponentData` objects of Discord.js;
- builders, or any object whose `toJSON()` returns API data;
- strings wherever a text display is allowed.

The result is always new API data, with snake_case fields such as `custom_id`.

`container()` only creates a container from options and children. Pass a complete container, such as a `ContainerBuilder`, directly to `v2Message()`.

## Overflow menus and collapsibles

```ts
import { actionRow, collapsible, menuActionItem, overflowMenu, v2Message } from "@arcscord/components";

const payload = v2Message(
  collapsible(
    { label: "New content", expanded: true, components: ["Two new heroes."] },
    { label: "Fixes", description: "3 changes", components: ["- Fixed the speed bug"] },
  ),
  actionRow(
    overflowMenu(
      {
        label: "Moderation",
        components: [
          menuActionItem({ customId: "kick", label: "Kick" }),
          menuActionItem({ customId: "ban", label: "Ban", style: "danger" }),
        ],
      },
      { components: [menuActionItem({ style: "link", url: "https://example.com", label: "History" })] },
    ),
  ),
);
```

Both helpers also accept options first, as in `collapsible({ id: 1 }, ...)`, or a single object with `groups` or `items`, which suits lists built dynamically.

An overflow menu holds one to eight groups and at most eight items in total. A collapsible holds one to ten items, each with at least one child. With Discord.js, 14.29 or newer, clicking a menu item emits a `MenuActionItemInteraction`. Thumbnails also accept a `size`: `"largeResponsive"` (default), `"large"`, `"mediumResponsive"`, `"medium"`, or `"small"`.

## Validation

Every helper checks its result: fields and their limits, nesting, duplicate IDs, the 40 components and 4,000 characters allowed in a message, and the 5 components allowed in a modal. An invalid component throws a `MessageComponentValidationError` instead of being refused by Discord.

The same checks exist as functions: `validateButton`, `validateContainer`, `validateV2Message`, `validateModal`, and so on. They return new API data.

```ts
import { isMessageComponentValidationError, validateContainer } from "@arcscord/components";

try {
  validateContainer({ type: 17, components: [] });
}
catch (error) {
  if (isMessageComponentValidationError(error)) {
    console.error(error.rule, error.path, error.details);
  }
}
```

`path` uses camelCase names, such as `message.components[0].customId`. Two rules are about component types: `unexpected-component-type` for a type that does not exist, and `component-placement` for a component which is not allowed there.

## Nesting

| Parent | Allowed children |
| --- | --- |
| `v2Message` | text, action row, collapsible, container, file, media gallery, section, separator |
| `container` | text, action row, collapsible, file, media gallery, section, separator |
| `section` | one or more text displays followed by one `accessory(...)` |
| `accessory` | one button, overflow menu, or thumbnail |
| `actionRow` | one to five buttons and overflow menus combined, or exactly one select menu |
| `overflowMenu` | one to eight groups of menu action items |
| `collapsible` item | text, action row, file, media gallery, section, separator |
| `buildModal` | one to five labels and text displays |
| `modalLabel` | one text input, select menu, file upload, radio group, checkbox group, checkbox, or color picker |
