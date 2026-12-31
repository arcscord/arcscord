import type {
  ClientTransport,
  EventIngress,
  EventSink,
  GatewayControl,
  RestClient,
  RestRequest,
} from "@arcscord/core";
import type { RequestMethod, RESTOptions } from "@discordjs/rest";
import type { SessionInfo, ShardRange } from "@discordjs/ws";
import type { GatewayIntentBits, GatewayPresenceUpdateData } from "discord-api-types/v10";
import type { ApiModel, ApiNative } from "./model.type";
import { Buffer } from "node:buffer";
import { REST } from "@discordjs/rest";
import { WebSocketManager, WebSocketShardEvents } from "@discordjs/ws";
import { GatewayCloseCodes, GatewayDispatchEvents, GatewayOpcodes } from "discord-api-types/v10";

const FATAL_CLOSE_CODES: ReadonlySet<number> = new Set([
  GatewayCloseCodes.AuthenticationFailed,
  GatewayCloseCodes.InvalidShard,
  GatewayCloseCodes.ShardingRequired,
  GatewayCloseCodes.InvalidAPIVersion,
  GatewayCloseCodes.InvalidIntents,
  GatewayCloseCodes.DisallowedIntents,
]);

/**
 * Shards of a direct connection. A process which only runs some of them must
 * know the total, otherwise it would be guessed from its highest shard ID.
 */
export type ShardingOptions
  = | {
    /** Total number of shards. Defaults to the recommendation of Discord. */
    shardCount?: number;
    shardIds?: undefined;
  }
  | {
    /** Total number of shards, across every process. */
    shardCount: number;
    /** Shards managed by this process. */
    shardIds: ShardRange | number[];
  };

/** Direct Gateway connection settings. */
export type GatewayOptions = {
  /** Combined `GatewayIntentBits`. */
  intents: GatewayIntentBits | number;
  presence?: GatewayPresenceUpdateData;
} & ShardingOptions;

/** @internal */
export type ApiTransportOptions = {
  token?: string;
  restOptions?: Partial<RESTOptions>;
  gatewayOptions?: GatewayOptions;
  rest?: RestClient;
  gateway?: GatewayControl;
  ingress?: EventIngress<ApiModel>;
};

type OwnedGateway = {
  ws: WebSocketManager;
  /** Whether a connection was ever attempted. */
  connecting: boolean;
  /** Set before closing, to prevent any new connection. */
  closing: boolean;
  /** Resolves when a connection was prevented while closing. */
  connectionBlocked: PromiseWithResolvers<void>;
  /** Resolves when every shard reached the Gateway, or will not. */
  settled: PromiseWithResolvers<void>;
};

type OwnedNative = { rest: REST; gateway?: OwnedGateway };

/** How long a stop waits for sockets which are still being opened. */
const PENDING_CONNECTION_GRACE_MS = 5_000;

/** Runs a core client on `@discordjs/rest` and `@discordjs/ws`, or on external services. */
export class ApiTransport implements ClientTransport<ApiModel> {
  readonly modelId = "api";
  readonly rest: RestClient;
  readonly gateway: GatewayControl | undefined;
  readonly ingress: EventIngress<ApiModel> | undefined;

  // Runtime private, so that logging a client never reveals its token.
  readonly #options: ApiTransportOptions;
  #owned: OwnedNative | undefined;
  private closed = false;

  constructor(options: ApiTransportOptions) {
    this.#options = options;
    this.#owned = this.createNative();
    this.rest = options.rest ?? { request: request => this.request(request) };

    if (options.gatewayOptions) {
      this.ingress = {
        start: sink => this.connect(sink),
        stop: () => this.disconnect(),
      };
      this.gateway = options.gateway ?? {
        updatePresence: (presence, shardId) => this.updatePresence(presence, shardId),
      };
    }
    else {
      this.ingress = options.ingress;
      this.gateway = options.gateway;
    }
  }

  get native(): ApiNative {
    return { rest: this.#owned?.rest, ws: this.#owned?.gateway?.ws };
  }

  open(): void {
    if (this.closed) {
      this.#owned = this.createNative();
      this.closed = false;
    }
  }

  close(): void {
    // These timers would keep a removed client in memory.
    this.#owned?.rest.clearHashSweeper();
    this.#owned?.rest.clearHandlerSweeper();
    this.closed = true;
  }

  private createNative(): OwnedNative | undefined {
    const { gatewayOptions, restOptions, token } = this.#options;
    if (!token) {
      return undefined;
    }

    const rest = new REST({ version: "10", ...restOptions }).setToken(token);
    if (!gatewayOptions) {
      return { rest };
    }

    // The default store of @discordjs/ws is global and indexed by shard ID only,
    // so two bots with a shard 0 would share their sessions.
    const sessions = new Map<number, SessionInfo>();
    const lifecycle = {
      connecting: false,
      closing: false,
      connectionBlocked: Promise.withResolvers<void>(),
      settled: Promise.withResolvers<void>(),
    };
    const ws = new WebSocketManager({
      rest,
      intents: gatewayOptions.intents,
      initialPresence: gatewayOptions.presence ?? null,
      shardCount: gatewayOptions.shardCount ?? null,
      shardIds: gatewayOptions.shardIds ?? null,
      retrieveSessionInfo: (shardId) => {
        if (lifecycle.closing) {
          lifecycle.connectionBlocked.resolve();
          return new Promise<never>(() => {});
        }
        return sessions.get(shardId) ?? null;
      },
      updateSessionInfo: (shardId, session) => {
        if (session) {
          sessions.set(shardId, session);
        }
        else {
          sessions.delete(shardId);
        }
      },
    });
    // Given apart from the options, which are public. The strategy copies it to its shards.
    ws.setToken(token);
    Object.defineProperty(ws, "strategy", { enumerable: false });
    return { rest, gateway: Object.assign(lifecycle, { ws }) };
  }

  private requireGateway(): OwnedGateway {
    const gateway = this.#owned?.gateway;
    if (!gateway) {
      throw new Error("This client has no Gateway connection");
    }
    return gateway;
  }

  private async connect(sink: EventSink<ApiModel>): Promise<void> {
    const gateway = this.requireGateway();
    const { settled, ws } = gateway;
    gateway.connecting = true;
    const reached = new Set<number>();
    const count = (): number | undefined => ws.options.shardCount ?? undefined;
    const { promise: refused, reject: refuse } = Promise.withResolvers<never>();

    ws.on(WebSocketShardEvents.Dispatch, (payload, id) => {
      if (payload.t === GatewayDispatchEvents.InteractionCreate) {
        void sink.deliver({
          applicationId: payload.d.application_id,
          shard: { id, count: count() },
          event: { name: payload.t, data: payload.d },
        });
      }
    });
    ws.on(WebSocketShardEvents.Hello, async (id) => {
      reached.add(id);
      if (reached.size >= (await ws.getShardIds()).length) {
        settled.resolve();
      }
    });
    ws.on(WebSocketShardEvents.Ready, (data, id) => {
      sink.updateShard({ applicationId: data.application.id, id, count: count(), status: "ready" });
    });
    ws.on(WebSocketShardEvents.Resumed, id => sink.updateShard({ id, count: count(), status: "ready" }));
    ws.on(WebSocketShardEvents.Closed, (code, id) => {
      const fatal = FATAL_CLOSE_CODES.has(code);
      sink.updateShard({ id, count: count(), status: fatal ? "disconnected" : "reconnecting" });
      if (fatal) {
        // connect() never settles after a fatal close.
        settled.resolve();
        refuse(new Error(`The Gateway closed the connection with code ${code}`));
      }
    });
    ws.on(WebSocketShardEvents.Error, error => sink.reportError(error));
    ws.on(WebSocketShardEvents.SocketError, error => sink.reportError(error));

    const connection = ws.connect();
    connection.then(() => settled.resolve(), () => settled.resolve());
    // Handles a refusal which happens after the start.
    refused.catch(() => {});
    await Promise.race([connection, refused]);
  }

  private async disconnect(): Promise<void> {
    const gateway = this.#owned?.gateway;
    if (!gateway || gateway.closing) {
      return;
    }
    const { connectionBlocked, settled, ws } = gateway;
    gateway.closing = true;
    if (!gateway.connecting) {
      return;
    }

    // A socket still being opened is not closed by destroy().
    let timer: ReturnType<typeof setTimeout> | undefined;
    const grace = new Promise<void>((resolve) => {
      timer = setTimeout(resolve, PENDING_CONNECTION_GRACE_MS);
    });
    await Promise.race([settled.promise, connectionBlocked.promise, grace]);
    clearTimeout(timer);

    // When a shard is destroyed while it waits for READY, destroy() never
    // settles and the shard reconnects 500ms later. That attempt is blocked.
    await Promise.race([ws.destroy(), connectionBlocked.promise]);
    ws.removeAllListeners();
    // An error without listener would throw.
    ws.on(WebSocketShardEvents.Error, () => {});
  }

  private async updatePresence(presence: GatewayPresenceUpdateData, shardId?: number): Promise<void> {
    const { ws } = this.requireGateway();
    const targets = shardId === undefined ? await ws.getShardIds() : [shardId];
    await Promise.all(targets.map(id => ws.send(id, { op: GatewayOpcodes.PresenceUpdate, d: presence })));
  }

  private async request({ method, path, files, ...request }: RestRequest): Promise<unknown> {
    if (!this.#owned) {
      throw new Error("This client has no REST connection");
    }
    return this.#owned.rest.request({
      ...request,
      method: method as RequestMethod,
      fullRoute: path,
      files: files?.map(file => ({
        ...file,
        data: typeof file.data === "string" ? file.data : Buffer.from(file.data),
      })),
    });
  }
}
