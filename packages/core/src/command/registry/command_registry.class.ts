import type { Result } from "@arcscord/error";
import type { Client } from "../../client";
import type { ArcscordErrorMetadata } from "../../errors";
import type { LoggerInterface } from "../../logger";
import type { ArcModel } from "../../model";
import type { CommandSurface } from "../context/command_context.type";
import type { AnyCommand } from "../definition/command.type";
import type { ClientFilter, CommandBatch, CommandScope } from "./command_scope.type";
import { error, ok } from "@arcscord/error";
import { ArcscordError } from "../../errors";
import { createValidationError, validateCommand } from "../definition/command_validation";

type ValidationError = ArcscordError<"COMMAND_VALIDATION_FAILED">;

/** One surface of a loaded command. */
type Entry<Model extends ArcModel> = {
  readonly command: AnyCommand<Model>;
  readonly name: string;
  readonly surface: CommandSurface;
  readonly batch: CommandBatch<Model>;
  readonly guilds: ReadonlySet<string> | undefined;
  readonly clients: ClientFilter<Model> | ReadonlySet<string> | undefined;
  /** Set once the conflict is logged, so that it is not repeated for each interaction. */
  conflictReported: boolean;
};

const surfaces = ["slash", "user", "message"] as const satisfies CommandSurface[];

/** Stores the commands of an App with their scope, and picks the one to use. */
export class CommandRegistry<Model extends ArcModel = ArcModel> {
  /** Indexed by surface and name, since each surface has its own names. In loading order. */
  private readonly entries = new Map<string, Entry<Model>[]>();

  constructor(
    private readonly modelId: Model["id"],
    private readonly logger: LoggerInterface,
  ) {}

  /** Adds every command, or none of them when one is invalid. */
  load(commands: readonly AnyCommand<Model>[], scope: CommandScope<Model> = {}): Result<CommandBatch<Model>, ValidationError> {
    const invalidScope = findScopeIssue(scope);
    if (invalidScope) {
      return error(invalidScope);
    }

    const batch: CommandBatch<Model> = { commands: [...commands], unload: () => this.unload(batch) };
    const guilds = scope.guilds && new Set(scope.guilds);
    const clients = typeof scope.clients === "function" ? scope.clients : scope.clients && new Set(scope.clients);
    const added: Entry<Model>[] = [];

    for (const command of batch.commands) {
      const invalid = validateCommand(command, this.modelId);
      if (invalid) {
        return error(invalid);
      }
      for (const surface of surfaces) {
        const name = command[surface]?.name;
        if (name === undefined) {
          continue;
        }
        const entry: Entry<Model> = { command, name, surface, batch, guilds, clients, conflictReported: false };
        const others = [...this.entries.get(getKey(surface, name)) ?? [], ...added];
        if (others.some(other => isSameCommand(other, entry) && conflicts(other, entry))) {
          return error(createValidationError(name, {
            rule: "command-name-unique",
            message: `is already loaded as a ${surface} command, for the same servers and clients`,
          }));
        }
        added.push(entry);
      }
    }

    for (const entry of added) {
      const key = getKey(entry.surface, entry.name);
      const entries = this.entries.get(key);
      if (entries) {
        entries.push(entry);
      }
      else {
        this.entries.set(key, [entry]);
      }
    }
    return ok(batch);
  }

  /**
   * Finds the command of a client. The most precise scope wins: a server before
   * global, then a list or filter of clients before every client.
   *
   * `guildId` is the server where the command is published, `null` when global.
   *
   * @throws {ArcscordError} When a filter fails.
   */
  find(client: Client<Model>, surface: CommandSurface, name: string, guildId: string | null): AnyCommand<Model> | undefined {
    const entries = this.entries.get(getKey(surface, name));
    if (!entries) {
      return undefined;
    }
    const inGuild = guildId === null ? undefined : this.pick(client, entries.filter(({ guilds }) => guilds?.has(guildId)));
    return (inGuild ?? this.pick(client, entries.filter(({ guilds }) => !guilds)))?.command;
  }

  /**
   * Lists the commands to publish for a client, globally or in one server.
   *
   * @throws {ArcscordError} When a filter fails, as an incomplete list could
   * unpublish commands.
   */
  list(client: Client<Model>, guildId?: string): AnyCommand<Model>[] {
    const picked = new Map<AnyCommand<Model>, Set<CommandSurface>>();
    for (const entries of this.entries.values()) {
      const entry = this.pick(client, entries.filter(({ guilds }) => guildId === undefined ? !guilds : guilds?.has(guildId)));
      if (entry) {
        picked.set(entry.command, (picked.get(entry.command) ?? new Set()).add(entry.surface));
      }
    }
    return [...picked].map(([command, kept]) => keepSurfaces(command, kept));
  }

  /** Picks among commands which have the same name and the same kind of server scope. */
  private pick(client: Client<Model>, entries: Entry<Model>[]): Entry<Model> | undefined {
    const [first, ...others] = entries.filter(entry => entry.clients && matchesClient(entry, client));
    if (!first) {
      return entries.find(({ clients }) => !clients);
    }
    // Lists are compared when they are loaded, but nobody knows what a filter accepts.
    if (others.length > 0 && !first.conflictReported) {
      first.conflictReported = true;
      this.logger.warn(`several commands named "${first.name}" match the same client: the first one loaded is used`, {
        command: first.name,
        type: first.surface,
        client: client.name,
      });
    }
    return first;
  }

  private unload(batch: CommandBatch<Model>): void {
    for (const [key, entries] of this.entries) {
      const kept = entries.filter(entry => entry.batch !== batch);
      if (kept.length === 0) {
        this.entries.delete(key);
      }
      else if (kept.length < entries.length) {
        this.entries.set(key, kept);
      }
    }
  }
}

function getKey(surface: CommandSurface, name: string): string {
  return `${surface}:${name}`;
}

function findScopeIssue({ clients, guilds }: CommandScope<any>): ValidationError | undefined {
  const invalid = (rule: string, message: string, metadata: Partial<ArcscordErrorMetadata["COMMAND_VALIDATION_FAILED"]> = {}): ValidationError =>
    new ArcscordError({ code: "COMMAND_VALIDATION_FAILED", message, metadata: { ...metadata, rule } });

  // An empty list is more likely a missing setting than commands for nobody.
  if (guilds?.length === 0 || (Array.isArray(clients) && clients.length === 0)) {
    return invalid("scope-empty", "The scope of the commands has an empty list: omit it to match everything");
  }
  const guildId = guilds?.findIndex(id => typeof id !== "string" || !/^\d+$/.test(id)) ?? -1;
  return guildId === -1
    ? undefined
    : invalid("scope-guild-invalid", `The scope of the commands has an invalid server ID at position ${guildId}`);
}

function isSameCommand(first: Entry<any>, second: Entry<any>): boolean {
  return first.name === second.name && first.surface === second.surface;
}

/** Whether two scopes of the same precision certainly overlap. */
function conflicts<Model extends ArcModel>(first: Entry<Model>, second: Entry<Model>): boolean {
  if (first.batch === second.batch) {
    return true;
  }
  return overlaps(first.guilds, second.guilds)
    && (first.clients === second.clients
      || (typeof first.clients !== "function" && typeof second.clients !== "function" && overlaps(first.clients, second.clients)));
}

function overlaps(first: ReadonlySet<string> | undefined, second: ReadonlySet<string> | undefined): boolean {
  return first && second ? [...first].some(value => second.has(value)) : first === second;
}

function matchesClient<Model extends ArcModel>({ clients, name }: Entry<Model>, client: Client<Model>): boolean {
  if (typeof clients !== "function") {
    return clients?.has(client.name) ?? true;
  }
  try {
    const matches: unknown = clients(client);
    // A promise would match every client.
    if (typeof matches !== "boolean") {
      throw new TypeError("A client filter must return a boolean");
    }
    return matches;
  }
  catch (cause) {
    throw new ArcscordError({
      code: "COMMAND_FILTER_FAILED",
      message: `The client filter of the command "${name}" failed for "${client.name}"`,
      metadata: { commandName: name, clientName: client.name },
      cause,
    });
  }
}

/** Leaves out the surfaces for which another command was picked. */
function keepSurfaces<Model extends ArcModel>(command: AnyCommand<Model>, kept: ReadonlySet<CommandSurface>): AnyCommand<Model> {
  const removed = surfaces.filter(surface => command[surface] && !kept.has(surface));
  return removed.length === 0
    ? command
    : {
        ...command,
        // Its handlers belong to the options of the slash command.
        ...(removed.includes("slash") && { autocomplete: undefined }),
        ...Object.fromEntries(removed.map(surface => [surface, undefined])),
      } as AnyCommand<Model>;
}
