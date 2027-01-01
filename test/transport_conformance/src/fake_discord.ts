import type { AddressInfo } from "node:net";
import type { WebSocket } from "ws";
import { once } from "node:events";
import { GatewayDispatchEvents, GatewayOpcodes } from "discord-api-types/v10";
import { WebSocketServer } from "ws";

/** Smallest guild ID which Discord routes to the given shard. */
export function shardGuildId(shardId: number, shardCount: number): string {
  return String(BigInt(shardId + shardCount) << 22n);
}

/** Token of every interaction, which must stay out of the logs. */
export const INTERACTION_TOKEN = "private-interaction-token";

export type FakeRequest = {
  authorization: string | null;
  method: string;
  /** Without the API version, and decoded. */
  path: string;
  body?: any;
  files?: { name: string; content: string }[];
};

/** Command as saved by Discord. */
type SavedCommand = { id: string; name: string; type?: number; [key: string]: unknown };

type Session = { applicationId: string; shardId: number; socket: WebSocket };

/**
 * Local Gateway and REST API speaking enough of the Discord protocol to run
 * the real libraries without a bot.
 */
export class FakeDiscord {
  readonly sessions: Session[] = [];
  readonly requests: FakeRequest[] = [];
  /** Published commands, indexed by the path which lists them. */
  readonly commands: Record<string, SavedCommand[]> = {};
  readonly payloads: { op: number; d: unknown }[] = [];
  /** Answers a request instead of the default behaviour, for example with an error. */
  respond: ((request: FakeRequest) => Response | undefined) | undefined;
  /** IDs of the interactions which received their first answer. */
  private readonly answered = new Set<string>();
  private lastCommandId = 1000;
  /** Close code sent instead of READY. */
  refuseWith: number | undefined;
  /** Never answers identify when enabled. */
  silent = false;
  /** Called while the bot fetches the Gateway information. */
  onGatewayRequest: (() => void) | undefined;
  /** Shard count recommended by Discord. */
  recommendedShards = 1;
  /** Overrides `recommendedShards` for some application IDs. */
  readonly shardsByApplication: Record<string, number> = {};
  /** Shard N answers READY after N times this delay. */
  readyDelayPerShard = 0;
  /** Total of Gateway connections ever opened. */
  connections = 0;

  private constructor(
    private readonly server: WebSocketServer,
    /** Application IDs indexed by bot token. */
    private readonly applications: Record<string, string>,
  ) {
    server.on("connection", socket => this.accept(socket));
  }

  static async create(applications: Record<string, string>): Promise<FakeDiscord> {
    const server = new WebSocketServer({ host: "127.0.0.1", port: 0 });
    await once(server, "listening");
    return new FakeDiscord(server, applications);
  }

  get openConnections(): number {
    return this.server.clients.size;
  }

  /** Replacement for the `makeRequest` option of `@discordjs/rest`. */
  readonly makeRequest = async (
    url: string,
    init: { body?: unknown; headers?: unknown; method?: string },
  ): Promise<never> => {
    const path = decodeURIComponent(new URL(url).pathname.replace(/^\/api\/v10/, ""));
    const authorization = new Headers(init.headers as Record<string, string>).get("authorization");
    const applicationId = this.applications[authorization?.replace("Bot ", "") ?? ""];
    const request = { authorization, method: init.method ?? "GET", path, ...await readBody(init.body) };
    this.requests.push(request);
    if (path === "/gateway/bot") {
      this.onGatewayRequest?.();
    }
    const response = this.respond?.(request) ?? this.answerInteraction(request) ?? this.answerApplication(request, applicationId);
    if (response) {
      return response as never;
    }
    const body = path === "/gateway/bot"
      ? {
          url: `ws://127.0.0.1:${(this.server.address() as AddressInfo).port}`,
          shards: this.shardsByApplication[applicationId] ?? this.recommendedShards,
          session_start_limit: { total: 1000, remaining: 1000, reset_after: 0, max_concurrency: 16 },
        }
      : { path };
    return Response.json(body) as never;
  };

  /** Applies the rules of Discord: a single first answer, then messages through the webhook. */
  private answerInteraction({ body, path }: FakeRequest): Response | undefined {
    const [, type, id, token] = path.split("/");
    if (token !== INTERACTION_TOKEN) {
      return undefined;
    }
    if (type === "interactions") {
      if (this.answered.has(id)) {
        return Response.json({ code: 40060, message: "Interaction has already been acknowledged." }, { status: 400 });
      }
      this.answered.add(id);
      return new Response(null, { status: 204 });
    }
    return this.answered.size === 0
      ? Response.json({ code: 10015, message: "Unknown Webhook" }, { status: 404 })
      : Response.json({
          id: "900",
          channel_id: "5",
          type: 0,
          content: body?.content ?? "",
          author: { id, username: "bot", discriminator: "0", avatar: null },
          attachments: [],
          components: [],
          embeds: [],
          mentions: [],
          mention_roles: [],
        });
  }

  /** Saves the commands of the bot which sends the request. */
  private answerApplication({ body, method, path }: FakeRequest, applicationId: string | undefined): Response | undefined {
    if (path === "/applications/@me") {
      return Response.json({ id: applicationId });
    }
    const [, owner] = path.match(/^\/applications\/(\d+)\/(?:guilds\/\d+\/)?commands$/) ?? [];
    if (!owner) {
      return undefined;
    }
    if (owner !== applicationId) {
      return Response.json({ code: 20012, message: "Not authorized for this application" }, { status: 403 });
    }

    const current = this.commands[path] ?? [];
    const isSame = (a: Omit<SavedCommand, "id">, b: Omit<SavedCommand, "id">): boolean =>
      a.name === b.name && (a.type ?? 1) === (b.type ?? 1);
    // A command keeps its ID when it is published again.
    const save = (command: Omit<SavedCommand, "id">): SavedCommand =>
      ({ ...command, id: current.find(saved => isSame(saved, command))?.id ?? String(++this.lastCommandId) }) as SavedCommand;
    if (method === "PUT") {
      this.commands[path] = body.map(save);
    }
    if (method === "POST") {
      const saved = save(body);
      this.commands[path] = [...current.filter(command => !isSame(command, body)), saved];
      return Response.json(saved);
    }
    return Response.json(this.commands[path] ?? []);
  }

  /** Sends a DM interaction, or a guild one when `guildId` is set, to one shard. */
  sendInteraction(applicationId: string, { data, guildId, id = "100", shardId = 0, type = 2 }: {
    /** Overrides the command data. */
    data?: object;
    guildId?: string;
    id?: string;
    shardId?: number;
    /** 2 for a command, 4 for an autocomplete. */
    type?: 2 | 4;
  } = {}): void {
    const user = { id: "7", username: "user", discriminator: "0", avatar: null, global_name: null };
    const session = this.sessions.findLast(candidate =>
      candidate.applicationId === applicationId && candidate.shardId === shardId);
    if (!session) {
      throw new Error(`No session for ${applicationId}`);
    }
    session.socket.send(JSON.stringify({
      op: GatewayOpcodes.Dispatch,
      s: 3,
      t: GatewayDispatchEvents.InteractionCreate,
      d: {
        id,
        application_id: applicationId,
        type,
        token: INTERACTION_TOKEN,
        version: 1,
        locale: "fr",
        app_permissions: "0",
        entitlements: [],
        authorizing_integration_owners: {},
        attachment_size_limit: 1,
        channel_id: "5",
        channel: { id: "5", type: guildId ? 0 : 1 },
        ...(guildId
          ? { guild_id: guildId, member: { user, roles: [], permissions: "0", joined_at: "2026-01-01T00:00:00Z" } }
          : { user }),
        data: { id: "8", name: "ping", type: 1, ...data },
      },
    }));
  }

  /** Closes the sessions of one bot, for example with 4004 after a token reset. */
  disconnect(applicationId: string, code: number): void {
    for (const session of this.sessions) {
      if (session.applicationId === applicationId) {
        session.socket.close(code);
      }
    }
  }

  async close(): Promise<void> {
    for (const client of this.server.clients) {
      client.terminate();
    }
    this.server.close();
    await once(this.server, "close");
  }

  private accept(socket: WebSocket): void {
    this.connections++;
    socket.on("message", raw => this.receive(socket, JSON.parse(String(raw))));
    socket.send(JSON.stringify({ op: GatewayOpcodes.Hello, d: { heartbeat_interval: 45_000 }, s: null, t: null }));
  }

  private receive(socket: WebSocket, payload: { op: number; d: { shard?: [number, number]; token?: string } }): void {
    this.payloads.push(payload);
    if (payload.op === GatewayOpcodes.Heartbeat) {
      socket.send(JSON.stringify({ op: GatewayOpcodes.HeartbeatAck }));
    }
    if (payload.op !== GatewayOpcodes.Identify || this.silent) {
      return;
    }

    const applicationId = this.applications[payload.d.token ?? ""];
    if (this.refuseWith || !applicationId) {
      socket.close(this.refuseWith ?? 4004);
      return;
    }

    const shard = payload.d.shard ?? [0, 1];
    this.sessions.push({ applicationId, shardId: shard[0], socket });
    const guildId = shardGuildId(shard[0], shard[1]);
    const ready = JSON.stringify({
      op: GatewayOpcodes.Dispatch,
      s: 1,
      t: GatewayDispatchEvents.Ready,
      d: {
        v: 10,
        user: { id: applicationId, username: "bot", discriminator: "0", avatar: null, bot: true },
        guilds: [{ id: guildId, unavailable: true }],
        session_id: `session-${applicationId}-${this.sessions.length}`,
        resume_gateway_url: `ws://127.0.0.1:${(this.server.address() as AddressInfo).port}`,
        shard,
        application: { id: applicationId, flags: 0 },
      },
    });
    const guild = JSON.stringify({
      op: GatewayOpcodes.Dispatch,
      s: 2,
      t: GatewayDispatchEvents.GuildCreate,
      d: { id: guildId, name: "guild", owner_id: "7", roles: [], emojis: [], stickers: [], features: [], channels: [], threads: [], members: [], presences: [], voice_states: [], stage_instances: [], guild_scheduled_events: [], soundboard_sounds: [], member_count: 1, joined_at: "2026-01-01T00:00:00Z" },
    });
    setTimeout(() => {
      socket.send(ready);
      socket.send(guild);
    }, shard[0] * this.readyDelayPerShard);
  }
}

async function readBody(body: unknown): Promise<Pick<FakeRequest, "body" | "files">> {
  if (typeof body === "string") {
    return { body: JSON.parse(body) };
  }
  if (!(body instanceof FormData)) {
    return {};
  }
  const files = [...body.values()].filter(value => typeof value !== "string");
  return {
    body: JSON.parse(String(body.get("payload_json"))),
    files: await Promise.all(files.map(async file => ({ name: file.name, content: await file.text() }))),
  };
}
