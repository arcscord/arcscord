import { describe, expect, it } from "vitest";
import { assertSharding } from "./shard.util";

describe("assertSharding", () => {
  it.each([
    [undefined, undefined],
    [1, undefined],
    [4, [0, 3]],
    [4, { start: 2, end: 3 }],
    [4, { start: 0, end: 0 }],
  ])("accepts a total of %j with shards %j", (count, ids) => {
    expect(() => assertSharding(count, ids)).not.toThrow();
  });

  it.each([
    [undefined, [0], "is required"],
    [0, [0, 1], "positive integer"],
    [Number.NaN, [0, 1], "positive integer"],
    [-1, undefined, "positive integer"],
    [1.5, undefined, "positive integer"],
    [Infinity, undefined, "positive integer"],
    [4, [], "at least one"],
    [4, [1, 1], "unique"],
    [4, [4], "between 0 and 3"],
    [4, [-1], "between 0 and 3"],
    [4, [0.5], "between 0 and 3"],
    [4, { start: 2, end: 4 }, "between 0 and 3"],
    [4, { start: 3, end: 1 }, "reversed"],
  ])("refuses a total of %j with shards %j", (count, ids, message) => {
    expect(() => assertSharding(count, ids)).toThrow(message);
  });
});
