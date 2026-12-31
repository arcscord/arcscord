import type { ArcModel } from "../model";
import type { ClientTransport, EventDelivery, EventIngress, EventSink, IncomingEvent, RestClient, RestRequest, ShardUpdate } from "../transport";

/** Behaviour of the next {@link FakeIngress.start} calls. */
export type FakeIngressBehavior
  = | { type: "ready" }
    | { type: "hang" }
    | { type: "fail"; error: unknown };

/** In-memory ingress controlled by a test. */
export class FakeIngress<Model extends ArcModel = ArcModel> implements EventIngress<Model> {
  behavior: FakeIngressBehavior = { type: "ready" };
  /** Rejects `stop()` when set. */
  stopError: unknown;
  /** Applied once connected, like the ready information of a Gateway. */
  readyShards: ShardUpdate[] = [];
  starts = 0;
  stops = 0;

  private sink: EventSink<Model> | undefined;

  /** Whether the App still listens to this ingress. */
  get connected(): boolean {
    return this.sink !== undefined;
  }

  async start(sink: EventSink<Model>, signal: AbortSignal): Promise<void> {
    this.starts++;
    this.sink = sink;
    const { behavior } = this;
    if (behavior.type === "fail") {
      throw behavior.error;
    }
    if (behavior.type === "hang") {
      await new Promise<never>((_resolve, reject) => {
        signal.addEventListener("abort", () => reject(signal.reason), { once: true });
      });
    }
    for (const shard of this.readyShards) {
      sink.updateShard(shard);
    }
  }

  async stop(): Promise<void> {
    this.stops++;
    if (this.stopError !== undefined) {
      throw this.stopError;
    }
    this.sink = undefined;
  }

  /** Delivers an event as Discord or a relay would. */
  emit(event: IncomingEvent<Model>): Promise<EventDelivery> {
    return this.requireSink().deliver(event);
  }

  updateShard(update: ShardUpdate): void {
    this.requireSink().updateShard(update);
  }

  private requireSink(): EventSink<Model> {
    if (!this.sink) {
      throw new Error("The fake ingress is not started");
    }
    return this.sink;
  }
}

/** REST client recording requests instead of sending them. */
export class FakeRest implements RestClient {
  readonly requests: RestRequest[] = [];

  constructor(private readonly respond: (request: RestRequest) => unknown = () => undefined) {}

  async request(request: RestRequest): Promise<unknown> {
    this.requests.push(request);
    return this.respond(request);
  }
}

/** Creates an in-memory client transport. */
export function createFakeTransport<Model extends ArcModel>(
  options: Pick<ClientTransport<Model>, "ingress" | "modelId" | "native"> & { rest?: RestClient },
): ClientTransport<Model> {
  return { ...options, rest: options.rest ?? new FakeRest() };
}
