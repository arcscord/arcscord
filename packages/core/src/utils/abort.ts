/** Settles with `promise`, or rejects with the signal reason once aborted. */
export async function raceAbort<T>(promise: Promise<T>, signal: AbortSignal): Promise<T> {
  let onAbort: (() => void) | undefined;
  const aborted = new Promise<never>((_resolve, reject) => {
    onAbort = () => reject(signal.reason);
    if (signal.aborted) {
      onAbort();
    }
    else {
      signal.addEventListener("abort", onAbort, { once: true });
    }
  });

  try {
    return await Promise.race([promise, aborted]);
  }
  finally {
    signal.removeEventListener("abort", onAbort!);
  }
}

/** Aborts on `signal` or after `timeoutMs`, and tells which one happened. */
export function createDeadline(signal: AbortSignal, timeoutMs: number): {
  clear: () => void;
  /** Gives the full delay again after some progress. */
  restart: () => void;
  signal: AbortSignal;
  timedOut: () => boolean;
} {
  const timeout = new AbortController();
  const schedule = (): ReturnType<typeof setTimeout> => setTimeout(
    () => timeout.abort(new Error(`Timed out after ${timeoutMs}ms`)),
    timeoutMs,
  );
  let timer = schedule();

  return {
    clear: () => clearTimeout(timer),
    restart: () => {
      clearTimeout(timer);
      timer = schedule();
    },
    signal: AbortSignal.any([signal, timeout.signal]),
    timedOut: () => timeout.signal.aborted && !signal.aborted,
  };
}
