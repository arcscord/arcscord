import { describe, it } from "vitest";
import { container } from "../layout/container";
import { actionRow } from "./action-row";
import { button, linkButton } from "./button";
import { stringSelectMenu } from "./select-menu";

describe("button and select helper types", () => {
  it("places helpers in rows only", () => {
    const menu = stringSelectMenu({ customId: "kind", options: ["bug"] });
    container(actionRow(menu), actionRow(button({ customId: "a", label: "A", style: "primary" }), linkButton({ url: "https://discord.com", label: "B" })));
    // @ts-expect-error A select menu needs an action row.
    container(menu);
    // @ts-expect-error A button needs an action row or a section.
    container(linkButton({ url: "https://discord.com", label: "B" }));
    // @ts-expect-error A select menu must be the only component in its row.
    actionRow(menu, menu);
  });

  it("refuses options that Discord refuses", () => {
    // @ts-expect-error A button needs a label or an emoji.
    button({ customId: "a", style: "primary" });
    // @ts-expect-error Use linkButton for links.
    button({ customId: "a", label: "A", style: "link" });
    // @ts-expect-error `required` only exists in modals.
    stringSelectMenu({ customId: "a", options: ["bug"], required: true });
  });
});
