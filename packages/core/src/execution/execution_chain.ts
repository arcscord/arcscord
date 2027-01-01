import type { ExecutionControls, ExecutionHandler, ExecutionOutcome, ExecutionTiming } from "./execution.type";
import { randomUUID } from "node:crypto";

export function createExecutionControls<Value>(startedAt: number): ExecutionControls<Value> {
  // Kept when a handler replaces a failure by another one, since it may have been reported already.
  let incidentId: string | undefined;
  const getTiming = (): ExecutionTiming => {
    const endedAt = Date.now();
    return { startedAt, endedAt, durationMs: endedAt - startedAt };
  };

  return {
    startedAt,
    complete: (exit) => {
      if (exit.status === "success") {
        return { kind: "completed", exit, ...getTiming() };
      }
      incidentId ??= randomUUID();
      return { kind: "completed", exit, incidentId, ...getTiming() };
    },
    cancel: () => ({ kind: "cancelled", ...getTiming() }),
  };
}

/**
 * Runs handlers around `terminal`, which must not reject. A handler which
 * throws gives a defect to the previous one, so `next()` never rejects.
 * `onDiscarded` then receives the outcome which this handler hides.
 */
export function runExecutionChain<Execution extends ExecutionControls<Value>, Value>(
  handlers: readonly ExecutionHandler<Execution, Value>[],
  execution: Execution,
  terminal: () => Promise<ExecutionOutcome<Value>>,
  onDiscarded: (outcome: ExecutionOutcome<Value>) => void,
): Promise<ExecutionOutcome<Value>> {
  const runFrom = async (index: number): Promise<ExecutionOutcome<Value>> => {
    const handler = handlers[index];
    if (!handler) {
      return terminal();
    }

    let inner: Promise<ExecutionOutcome<Value>> | undefined;
    const next = (): Promise<ExecutionOutcome<Value>> => {
      if (inner) {
        throw new Error("An execution handler called next() more than once");
      }
      inner = runFrom(index + 1);
      return inner;
    };

    try {
      const outcome: ExecutionOutcome<Value> | undefined = await handler(execution, next);
      if (outcome?.kind !== "completed" && outcome?.kind !== "cancelled") {
        throw new TypeError("An execution handler must return an outcome, usually the one of next()");
      }
      return outcome;
    }
    catch (defect) {
      // Not awaited: the handler may have stopped waiting for it, for example after a delay.
      void inner?.then(onDiscarded);
      return execution.complete({ status: "defect", defect });
    }
  };
  return runFrom(0);
}
