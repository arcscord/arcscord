import type {
  ClientTransport,
  EventIngress,
  EventSink,
  GatewayControl,
  RestClient,
  RestRequest,
  ShardStatus,
} from "@arcscord/core";
import type { GatewaySendPayload } from "discord-api-types/v10";
import type { ClientEvents, ClientOptions, Interaction, RequestMethod } from "discord.js";
import type { DiscordJsModel } from "./model.type";
import { Buffer } from "node:buffer";
import { GatewayOpcodes } from "discord-api-types/v10";
import { Client as DiscordClient, Status } from "discord.js";

/** How long a stop waits for a login which cannot be interrupted. */
const PENDING_LOGIN_GRACE_MS = 5_000;

type NativeSource
  = | { client: DiscordClient }
    | { options: ClientOptions; token: string };

/** Internal `@discordjs/ws` manager of Discord.js, created by `login()`. */
type NativeConnection = {
  _ws: { send: (shardId: number, payload: GatewaySendPayload) => Promise<void> } | null;
};

/** Runs a core client on a Discord.js client, created here or provided. */
export class DiscordJsTransport implements ClientTransport<DiscordJsModel>, EventIngress<DiscordJsModel> {
  readonly modelId = "discordjs";
  readonly ingress: EventIngress<DiscordJsModel> = this;
  readonly rest: RestClient = { request: request => this.request(request) };
  readonly gateway: GatewayControl = {
    updatePresence: async (presence, shardId) => {
      const { ws } = this.#client;
      if (shardId !== undefined && !ws.shards.has(shardId)) {
        throw new RangeError(`Unknown shard ${shardId}`);
      }
      // Discord.js drops the promise of its own send(), and so its failures.
      const connection = (ws as unknown as NativeConnection)._ws;
      if (!connection) {
        throw new Error("The Discord.js client is not connected to the Gateway");
      }
      const targets = shardId === undefined ? [...ws.shards.keys()] : [shardId];
      await Promise.all(targets.map(id =>
        connection.send(id, { op: GatewayOpcodes.PresenceUpdate, d: presence })));
    },
  };

  // Runtime private, so that logging a client never reveals its token.
  readonly #source: NativeSource;
  #client: DiscordClient;
  private closed = false;
  private pendingLogin: Promise<unknown> | undefined;
  private listeners: (() => void)[] = [];

  constructor(source: NativeSource) {
    this.#source = source;
    this.#client = "client" in source ? source.client : this.createNative(source);
  }

  get native(): DiscordClient {
    return this.#client;
  }

  /** A destroyed Discord.js client cannot reconnect reliably, so a restart needs a new one. */
  open(): void {
    if (this.closed && !("client" in this.#source)) {
      this.#client = this.createNative(this.#source);
    }
    this.closed = false;
  }

  async start(sink: EventSink<DiscordJsModel>, signal: AbortSignal): Promise<void> {
    const client = this.#client;
    const source = this.#source;
    this.subscribe(sink);

    const ready = this.waitForReady(signal);
    if ("client" in source) {
      await ready;
    }
    else {
      // login() never settles when Discord refuses the intents or the token over the Gateway.
      const login = client.login(source.token);
      this.pendingLogin = login;
      const settled = (): void => {
        if (this.pendingLogin === login) {
          this.pendingLogin = undefined;
        }
      };
      login.then(settled, settled);
      await Promise.all([login, ready]);
    }

    const applicationId = client.application?.id ?? client.user?.id;
    for (const id of client.ws.shards.keys()) {
      sink.updateShard({ applicationId, id, count: this.shardCount(), status: "ready" });
    }
  }

  async stop(): Promise<void> {
    if (this.closed) {
      return;
    }

    if (!("client" in this.#source)) {
      if (this.pendingLogin) {
        await this.waitForPendingLogin(this.pendingLogin);
      }
      await this.destroyNative(this.#client);
    }
    this.unsubscribe();
    this.closed = true;
  }

  private createNative({ options, token }: Extract<NativeSource, { token: string }>): DiscordClient {
    const client = new DiscordClient(options);
    // Lets REST requests work before the Gateway connection.
    client.rest.setToken(token.replace(/^Bot\s*/i, ""));
    // login() stores the token in the options of this internal manager.
    Object.defineProperty(client.ws, "_ws", { enumerable: false });
    return client;
  }

  /**
   * When a shard is destroyed while it waits for the Gateway, `@discordjs/ws`
   * never settles `destroy()` and reconnects 500ms later. It reads the session
   * first, so an unresolved session blocks that reconnection and reveals it.
   */
  private async destroyNative(client: DiscordClient): Promise<void> {
    const { promise: reconnectionBlocked, resolve } = Promise.withResolvers<void>();
    for (const [id, shard] of client.ws.shards) {
      // The property cannot be redefined on the shard itself.
      client.ws.shards.set(id, Object.create(shard, {
        sessionInfo: {
          get: () => {
            resolve();
            return new Promise<never>(() => {});
          },
          set: () => {},
        },
      }));
    }
    await Promise.race([client.destroy(), reconnectionBlocked]);
  }

  private shardCount(): number | undefined {
    return this.#client.options.shardCount;
  }

  /** Discord.js does not expose the shard of an interaction from an uncached guild. */
  private resolveShardId({ guild, guildId }: Interaction): number | undefined {
    if (guild) {
      return guild.shardId;
    }
    if (!guildId) {
      return 0;
    }
    const { shards } = this.#client.ws;
    return shards.size === 1 ? shards.firstKey() : undefined;
  }

  private on<Event extends keyof ClientEvents>(event: Event, listener: (...args: ClientEvents[Event]) => void): void {
    const client = this.#client;
    client.on(event, listener);
    this.listeners.push(() => client.off(event, listener));
  }

  private subscribe(sink: EventSink<DiscordJsModel>): void {
    const update = (id: number, status: ShardStatus): void =>
      sink.updateShard({ id, count: this.shardCount(), status });

    this.on("interactionCreate", (interaction) => {
      const id = this.resolveShardId(interaction);
      void sink.deliver({
        applicationId: interaction.applicationId,
        shard: id === undefined ? undefined : { id, count: this.shardCount() },
        event: { name: "interactionCreate", data: interaction },
      });
    });
    this.on("shardReady", id => update(id, "ready"));
    this.on("shardResume", id => update(id, "ready"));
    this.on("shardReconnecting", id => update(id, "reconnecting"));
    this.on("shardDisconnect", (_event, id) => update(id, "disconnected"));
    this.on("shardError", error => sink.reportError(error));
    if (!("client" in this.#source)) {
      this.on("error", error => sink.reportError(error));
    }
  }

  private unsubscribe(): void {
    for (const remove of this.listeners) {
      remove();
    }
    this.listeners = [];
  }

  private waitForReady(signal: AbortSignal): Promise<void> {
    const client = this.#client;
    if (client.isReady()) {
      return Promise.resolve();
    }

    return new Promise<void>((resolve, reject) => {
      const onReady = (): void => settle(resolve);
      const onDisconnect = ({ code }: { code: number }): void =>
        settle(() => reject(new Error(`The Gateway closed the connection with code ${code}`)));
      const onAbort = (): void => settle(() => reject(signal.reason));
      function settle(done: () => void): void {
        client.off("clientReady", onReady);
        client.off("shardDisconnect", onDisconnect);
        signal.removeEventListener("abort", onAbort);
        done();
      }

      client.on("clientReady", onReady);
      client.on("shardDisconnect", onDisconnect);
      signal.addEventListener("abort", onAbort, { once: true });
    });
  }

  /**
   * Destroying a client before its shards reached the Gateway does not prevent
   * it from connecting afterwards, so the login is given time to settle.
   */
  private async waitForPendingLogin(login: Promise<unknown>): Promise<void> {
    const shards = [...this.#client.ws.shards.values()];
    const interruptible = shards.length > 0
      && shards.every(({ status }) => status !== Status.Idle && status !== Status.Connecting);
    if (interruptible) {
      return;
    }

    const { promise: finished, resolve } = Promise.withResolvers<void>();
    const finish = (): void => resolve();
    const timer = setTimeout(finish, PENDING_LOGIN_GRACE_MS);
    this.#client.on("shardDisconnect", finish);
    try {
      await Promise.race([login.catch(() => {}), finished]);
    }
    finally {
      clearTimeout(timer);
      this.#client.off("shardDisconnect", finish);
    }
  }

  private request({ method, path, files, ...request }: RestRequest): Promise<unknown> {
    return this.#client.rest.request({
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
