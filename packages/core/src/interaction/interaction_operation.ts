import type { Result } from "@arcscord/error";
import type { ArcscordErrorMetadata } from "../errors";
import { anyToError, error, ok } from "@arcscord/error";
import { ArcscordError } from "../errors";
import { sanitizeLogText } from "../logger/logger.report";

type Operation = ArcscordErrorMetadata["INTERACTION_OPERATION_FAILED"]["operation"];

/** Runs an operation of a responder and turns its errors into results. */
export async function runOperation<Value>(
  operation: Operation,
  run: () => Promise<Value>,
): Promise<Result<Value, ArcscordError<"INTERACTION_OPERATION_FAILED">>> {
  try {
    return ok(await run());
  }
  catch (cause) {
    redactUrl(cause);
    return error(new ArcscordError({
      code: "INTERACTION_OPERATION_FAILED",
      message: `Interaction operation "${operation}" failed: ${sanitizeLogText(anyToError(cause).message)}`,
      metadata: { operation },
      cause,
    }));
  }
}

/** REST errors carry the URL of the request, which contains the interaction token. */
function redactUrl(cause: unknown): void {
  if (cause instanceof Error && "url" in cause && typeof cause.url === "string") {
    Reflect.set(cause, "url", sanitizeLogText(cause.url));
  }
}
