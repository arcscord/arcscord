import type { MessageV2Payload } from "@arcscord/components";
import {
  actionRow,
  buildModal,
  button,
  container,
  createModalFields,
  createV2Message,
  modalUserSelect,
  stringSelectMenu,
  v2Message,
} from "@arcscord/components";

// Options of a Discord library which this package does not know.
type LibraryMessage = { content?: string; components?: unknown[]; flags?: number; tts?: boolean };
const typedMessage = createV2Message<LibraryMessage>();

const menu = stringSelectMenu({ customId: "kind", options: ["bug", "idea"] });
const payload: MessageV2Payload & { tts: boolean } = typedMessage(
  { tts: true },
  container("Hello", actionRow(menu), actionRow(button({ customId: "open", label: "Open", style: "primary" }))),
);
const customId: string = menu.custom_id;

const fields = createModalFields({ member: modalUserSelect({ label: "Member", required: false }) });
const required: false = fields.member.definition.required;
const title: string = buildModal({ title: "Report", customId: "report", components: [fields.member.label()] }).title;

// @ts-expect-error This option is misspelled.
typedMessage({ ttts: true }, "Hello");
// @ts-expect-error A select menu needs an action row.
v2Message(menu);
// @ts-expect-error This option does not exist in the field.
fields.member.label({ value: "text" });

void [payload, customId, required, title];
