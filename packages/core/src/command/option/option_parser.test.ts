import type { OptionReading } from "../../interaction";
import type { Option } from "./option.type";
import { describe, expect, it } from "vitest";
import { parseOptions } from "./option_parser";

function parse(option: Record<string, unknown>, reading: OptionReading) {
  const [err, values] = parseOptions(
    "test",
    { readOption: () => reading },
    { value: { description: "d", ...option } as Option },
  );
  return err ? err.metadata.reason : values;
}

const found = (value: unknown, channelType?: number): OptionReading => ({ status: "found", value, channelType });
const entity = { id: "1" };

describe("parseOptions", () => {
  it.each<[Record<string, unknown>, OptionReading]>([
    [{ type: "string", min_length: 1, max_length: 3 }, found("abc")],
    [{ type: "string", choices: ["a", { name: "B", value: "b" }] }, found("b")],
    [{ type: "integer", min_value: 0, max_value: 3 }, found(0)],
    [{ type: "integer", choices: { one: 1 } }, found(1)],
    [{ type: "number" }, found(0.5)],
    [{ type: "boolean", required: true }, found(false)],
    [{ type: "user" }, found(entity)],
    [{ type: "role" }, found(entity)],
    [{ type: "mentionable" }, found(entity)],
    [{ type: "attachment" }, found(entity)],
    [{ type: "channel" }, found(entity, 2)],
    [{ type: "channel", channel_types: ["guildText", "guildVoice"] }, found(entity, 2)],
  ])("accepts %j", (option, reading) => {
    expect(parse(option, reading)).toEqual({ value: (reading as { value: unknown }).value });
  });

  it.each<[string, Record<string, unknown>, OptionReading]>([
    ["required", { type: "user", required: true }, { status: "missing" }],
    ["unresolved-entity", { type: "role" }, { status: "unresolved" }],
    ["type-mismatch", { type: "user" }, { status: "type-mismatch" }],
    ["type-mismatch", { type: "string" }, found(1)],
    ["type-mismatch", { type: "integer" }, found(0.5)],
    ["type-mismatch", { type: "number" }, found(Number.NaN)],
    ["type-mismatch", { type: "boolean" }, found("true")],
    ["out-of-range", { type: "string", min_length: 2 }, found("a")],
    ["out-of-range", { type: "number", max_value: 1 }, found(1.1)],
    ["invalid-choice", { type: "string", choices: { Label: "value" } }, found("Label")],
    ["invalid-choice", { type: "integer", choices: [1, 2] }, found(3)],
    ["channel-type", { type: "channel", channel_types: ["guildText"] }, found(entity, 2)],
  ])("fails with %s for %j", (reason, option, reading) => {
    expect(parse(option, reading)).toBe(reason);
  });

  it("leaves a missing optional option undefined", () => {
    expect(parse({ type: "user" }, { status: "missing" })).toEqual({ value: undefined });
  });
});
