import type { ArcModel } from "../model";
import { describe, expect, it } from "vitest";
import { createCommandFactory } from "./command.func";

const createCommand = createCommandFactory<ArcModel>("test");
function run(): void {}

describe("createCommand", () => {
  it("creates the same command from both forms", () => {
    const definition = {
      name: "avatar",
      description: "Show an avatar",
      options: { user: { type: "user", description: "User" } },
    } as const;
    const flat = createCommand({ ...definition, defer: "ephemeral", use: [], run });

    expect(flat).toEqual({ modelId: "test", slash: definition, defer: "ephemeral", use: [], run });
    expect(createCommand({ slash: definition, defer: "ephemeral", use: [], run })).toEqual(flat);
  });
});
