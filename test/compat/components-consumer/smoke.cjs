"use strict";

const assert = require("node:assert/strict");
const process = require("node:process");
const {
  actionRow,
  buildModal,
  button,
  container,
  createModalFields,
  isMessageComponentValidationError,
  modalTextInput,
  stringSelectMenu,
  v2Message,
} = require("@arcscord/components");

const message = v2Message(
  { flags: "Ephemeral" },
  container(
    "## Support",
    actionRow(button({ customId: "open", label: "Open", style: "primary", emoji: "💡" })),
    actionRow(stringSelectMenu({ customId: "kind", options: ["bug", "idea"] })),
  ),
);
assert.equal(message.flags, 32_768 + 64);
assert.deepEqual(message.components, [{
  type: 17,
  components: [
    { type: 10, content: "## Support" },
    { type: 1, components: [{ type: 2, style: 1, custom_id: "open", label: "Open", emoji: { name: "💡", animated: false } }] },
    {
      type: 1,
      components: [{
        type: 3,
        custom_id: "kind",
        options: [{ label: "bug", value: "bug" }, { label: "idea", value: "idea" }],
      }],
    },
  ],
}]);

const fields = createModalFields({ reason: modalTextInput({ label: "Reason", required: false }) });
assert.deepEqual(buildModal({ title: "Report", customId: "report", components: [fields.reason.label()] }), {
  title: "Report",
  custom_id: "report",
  components: [{ type: 18, label: "Reason", component: { type: 4, custom_id: "reason", style: 1, required: false } }],
});

assert.throws(
  () => button({ customId: "", label: "Open", style: "primary" }),
  error => isMessageComponentValidationError(error) && error.path === "button.customId",
);
process.stdout.write("standalone components cjs ok\n");
