import { describe, expect, it } from "vitest";
import { ArcscordError } from "./arcscord_error";
import { arcscordErrorCodes } from "./codes";

describe("arcscordError", () => {
  it("stores a stable code, typed metadata and native cause", () => {
    const cause = new Error("gateway failed");
    const error = new ArcscordError({
      code: arcscordErrorCodes.ClientNotFound,
      message: "Unknown client",
      metadata: { clientName: "main" },
      cause,
    });

    expect(error).toBeInstanceOf(Error);
    expect(error.name).toBe("ArcscordError");
    expect(error.code).toBe("CLIENT_NOT_FOUND");
    expect(error.metadata).toEqual({ clientName: "main" });
    expect(error.cause).toBe(cause);
  });
});
