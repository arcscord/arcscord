import type { MaybePromise } from "../utils/util.type";
import type { ExecutionExit } from "./execution_exit";

/** When an execution ran. */
export type ExecutionTiming = {
  /** Unix timestamp, in milliseconds. */
  readonly startedAt: number;
  /** Unix timestamp, in milliseconds. */
  readonly endedAt: number;
  readonly durationMs: number;
};

/** The handler ended, or something failed before it. */
export type CompletedExecution<Value> = ExecutionTiming & {
  readonly kind: "completed";
  readonly exit: ExecutionExit<Value>;
  /** Identifies a failure or a defect in the logs and in the error message. */
  readonly incidentId?: string;
};

/** A middleware stopped the execution normally. */
export type CancelledExecution = ExecutionTiming & { readonly kind: "cancelled" };

/** Outcome of an execution, as returned by `next()`. */
export type ExecutionOutcome<Value> = CancelledExecution | CompletedExecution<Value>;

/** Creates outcomes, to replace the one of `next()` or to skip it. */
export type ExecutionControls<Value> = {
  /** Unix timestamp, in milliseconds. */
  readonly startedAt: number;
  complete: (exit: ExecutionExit<Value>) => CompletedExecution<Value>;
  cancel: () => CancelledExecution;
};

/**
 * Runs around an execution. It must return an outcome, usually the one of
 * `next()`, which runs the next handler and can be called once.
 */
export type ExecutionHandler<Execution, Value> = (
  execution: Execution,
  next: () => Promise<ExecutionOutcome<Value>>,
) => MaybePromise<ExecutionOutcome<Value>>;
