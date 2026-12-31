import type { NonNullish, Result } from "@arcscord/error";
import { isResult } from "@arcscord/error";

/** Normalized outcome of a handler or of a middleware. */
export type ExecutionExit<Value, Failure = unknown>
  = | { status: "success"; value: Value }
  /** Expected failure, returned by the handler. */
    | { status: "failure"; failure: Failure }
  /** Unexpected value, thrown by the handler. */
    | { status: "defect"; defect: unknown };

/** Normalizes the value returned by a handler. Returning nothing is a success. */
export function normalizeHandlerReturn<Value, Failure extends NonNullish>(
  returned: void | Value | Result<Value, Failure>,
): ExecutionExit<Value | true, Failure> {
  if (returned === undefined || returned === null) {
    return { status: "success", value: true };
  }
  if (isResult(returned)) {
    const [failure, value] = returned as Result<Value, Failure>;
    return failure === null
      ? { status: "success", value: value as Value }
      : { status: "failure", failure };
  }
  return { status: "success", value: returned as Value };
}
