# Migrating from version 1 to version 2

Version 2 does not need Discord.js anymore, and returns Discord API data. Code that only passes the result to Discord.js usually needs no change. Discord.js builders and data are still accepted.

## Dependencies

`discord.js` is not a peer dependency anymore. Keep it only if your project uses it.

## Results use the API format

Helpers and `validate…` functions return snake_case fields. This matters if you read or test a result:

| Version 1 | Version 2 |
| --- | --- |
| `result.customId` | `result.custom_id` |
| `result.accentColor` | `result.accent_color` |
| `result.minValues` | `result.min_values` |

You can still write camelCase fields in the options. The `path` of an error is still camelCase.

## Message options

`v2Message` used the option types of Discord.js. It now accepts any option, and returns it with its type. To keep the check, create the function once:

```ts
import type { InteractionReplyOptions } from "discord.js";
import { createV2Message } from "@arcscord/components";

export const v2Message = createV2Message<InteractionReplyOptions>();
```

Use `MessageEditOptions` for the options that only exist when editing, such as `attachments`.

`validateV2Message` now requires `flags` in its type. It already failed without this field.

## Types

| Version 1 | Version 2 |
| --- | --- |
| `CanonicalContainerComponentData` and other `Canonical…` types | `APIContainerComponent` and others, from `discord-api-types/v10` |
| `SelectMenuComponentData` | `APISelectMenuComponent` |
| `PremiumButtonComponentData` | `APIButtonComponentWithSKUId` |
| `MessageV2Component` | `APIMessageTopLevelComponent` |
| `MessageV2ReplyOptions`, `MessageV2EditReplyOptions`, `MessageV2MigrationReplyOptions` | `MessageV2Payload` |
| `MessageV2EditOptions`, `MessageV2MigrationOptions` | `MessageV2OptionsOf<MessageEditOptions>` |
| `MessageV2…ValidationInput` variants | `MessageV2ValidationInput` |

`MessageV2Options` still exists, but only has the fields that `v2Message` checks.

TypeScript now refuses a button or a select menu placed directly in a container. Put it in an `actionRow(...)`. Validation already refused it.

## Helpers that were in Arcscord

`button`, `linkButton`, `premiumButton`, the select menus, and the modal helpers were only in `arcscord`. They are now in this package, with these changes:

- **Select menus** return the menu alone. Put it in a row: `actionRow(stringSelectMenu({ ... }))`.
- **Select menu options** are a list. The `{ value: option }` form is not accepted anymore.
- **Modal fields** are plain data. They do not have `parse` or `withCustomId` anymore: name them with `createModalFields`, then call `label()`.
