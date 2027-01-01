import type { EventDelivery } from "../transport";

/** Events processed by a client between a start and the next stop. */
export class ClientSession {
  private readonly controller = new AbortController();
  /** Ends each delivery in progress. */
  private readonly unfinished = new Set<(delivery: EventDelivery) => void>();
  private onIdle: (() => void) | undefined;

  /** Aborted once the client is stopping. */
  get signal(): AbortSignal {
    return this.controller.signal;
  }

  /** Follows a delivery, which must not reject. */
  track(delivery: Promise<EventDelivery>): Promise<EventDelivery> {
    return new Promise((resolve) => {
      const finish = (result: EventDelivery): void => {
        this.unfinished.delete(finish);
        resolve(result);
        if (this.unfinished.size === 0) {
          this.onIdle?.();
        }
      };
      this.unfinished.add(finish);
      void delivery.then(finish);
    });
  }

  /**
   * Waits for the deliveries in progress. No other one must be tracked from now on.
   *
   * @returns How many were given up after `timeoutMs`.
   */
  async drain(reason: Error, timeoutMs: number): Promise<number> {
    this.controller.abort(reason);
    if (this.unfinished.size === 0) {
      return 0;
    }

    await new Promise<void>((resolve) => {
      const timer = setTimeout(resolve, timeoutMs);
      this.onIdle = () => {
        clearTimeout(timer);
        resolve();
      };
    });
    const abandoned = [...this.unfinished];
    // They already started, so a queue must not deliver them again.
    abandoned.forEach(finish => finish({ status: "handled" }));
    return abandoned.length;
  }
}
