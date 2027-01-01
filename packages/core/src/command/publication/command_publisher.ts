import type { Result } from "@arcscord/error";
import type { APIApplicationCommand, RESTPostAPIApplicationCommandsJSONBody } from "discord-api-types/v10";
import type { Client } from "../../client";
import type { ArcscordErrorMetadata } from "../../errors";
import type { ArcModel } from "../../model";
import type { RestRequest } from "../../transport";
import type { CommandSurface } from "../context/command_context.type";
import type { AnyCommand } from "../definition/command.type";
import { anyToError, error, ok } from "@arcscord/error";
import { ApplicationCommandType } from "discord-api-types/v10";
import { startDiagnostic } from "../../diagnostics/diagnostic_operation";
import { ArcscordError } from "../../errors";
import { createValidationError, validateCommand } from "../definition/command_validation";
import { commandDiagnostics } from "../diagnostics/command_diagnostics";
import { isSameDefinition } from "./command_comparison";
import { commandsToJSON } from "./command_transformer";

export type PublishCommandsOptions<Model extends ArcModel = ArcModel> = {
  /** Every command of the client, such as those of `app.commandsFor(client)`. */
  commands: readonly AnyCommand<Model>[];
  /** Publishes the commands in one server instead of globally. */
  guildId?: string;
  /**
   * - `replace`: publish the whole list, and delete the other commands.
   * - `upsert`: create or update these commands, and keep the others.
   *
   * @default "replace"
   */
  mode?: "replace" | "upsert";
  /** Only reports the differences, without changing anything. */
  dryRun?: boolean;
  /** Lets `replace` delete every command when the list is empty. */
  allowEmpty?: boolean;
};

export type PublishedCommand = {
  type: CommandSurface;
  name: string;
  /** Unknown for a command which a dry run would create. */
  id?: string;
};

/** What changed on Discord, or would change with `dryRun`. */
export type PublishReport = {
  created: PublishedCommand[];
  updated: PublishedCommand[];
  unchanged: PublishedCommand[];
  deleted: PublishedCommand[];
};

type PublishError = ArcscordError<"COMMAND_PUBLISH_FAILED" | "COMMAND_VALIDATION_FAILED">;
type PublishStep = ArcscordErrorMetadata["COMMAND_PUBLISH_FAILED"]["step"];
type LocalCommand = RESTPostAPIApplicationCommandsJSONBody;

/** Commands which Arcscord can define. */
const surfaces: { readonly [type: number]: CommandSurface | undefined } = {
  [ApplicationCommandType.ChatInput]: "slash",
  [ApplicationCommandType.User]: "user",
  [ApplicationCommandType.Message]: "message",
};

/**
 * Publishes commands on Discord, for one client. Nothing else in Arcscord does
 * it: run it once for each deployment, not in each worker or shard.
 *
 * The client does not have to be started, nor to belong to an App.
 *
 * @example
 * ```ts
 * const [err, report] = await publishCommands(client, { commands: app.commandsFor(client) });
 * ```
 */
export async function publishCommands<Model extends ArcModel>(
  client: Client<Model>,
  options: PublishCommandsOptions<Model>,
): Promise<Result<PublishReport, PublishError>> {
  const { commands, dryRun = false, guildId, mode = "replace" } = options;
  const diagnostic = startDiagnostic(commandDiagnostics.publish, () =>
    ({ commands, clientName: client.name, guildId, mode, dryRun }));
  const result = await publish(client, options);
  if (result[0] === null) {
    diagnostic?.end({ report: result[1] });
  }
  else {
    diagnostic?.fail({ error: result[0] });
  }
  return result;
}

async function publish<Model extends ArcModel>(
  client: Client<Model>,
  options: PublishCommandsOptions<Model>,
): Promise<Result<PublishReport, PublishError>> {
  const { dryRun = false, guildId, mode = "replace" } = options;
  const invalid = findIssue(client, options);
  if (invalid) {
    return error(invalid);
  }

  const locals = commandsToJSON(options.commands);
  const published: PublishedCommand[] = [];
  let step: PublishStep = "read-application";
  try {
    const applicationId = client.applicationId ?? await readApplicationId(client);
    const path: RestRequest["path"] = guildId === undefined
      ? `/applications/${applicationId}/commands`
      : `/applications/${applicationId}/guilds/${guildId}/commands`;

    step = "read-commands";
    const existing = readList(await client.rest.request({
      method: "GET",
      path,
      query: new URLSearchParams({ with_localizations: "true" }),
    }));
    const report = compare(locals, existing, mode);
    if (dryRun) {
      return ok(report);
    }

    step = "publish";
    const ids = new Map<string, string>();
    if (mode === "replace") {
      // An Activity needs its Entry Point command, which Arcscord cannot define.
      const kept = existing.filter(({ type }) => !surfaces[type]).map(toBody);
      const saved = readList(await client.rest.request({ method: "PUT", path, body: [...locals, ...kept] }));
      saved.forEach(command => ids.set(getKey(command), command.id));
    }
    else {
      for (const command of locals) {
        // Discord overwrites the command which has the same name and type.
        const { id } = await client.rest.request({ method: "POST", path, body: command }) as APIApplicationCommand;
        ids.set(getKey(command), id);
        published.push(describe(command, id));
      }
    }

    const withIds = (commands: PublishedCommand[]): PublishedCommand[] => commands.map(command =>
      ({ ...command, id: ids.get(`${command.type}:${command.name}`) ?? command.id }));
    return ok({
      created: withIds(report.created),
      updated: withIds(report.updated),
      unchanged: withIds(report.unchanged),
      deleted: report.deleted,
    });
  }
  catch (cause) {
    return error(new ArcscordError({
      code: "COMMAND_PUBLISH_FAILED",
      message: `Could not publish the commands of "${client.name}" ${guildId === undefined ? "globally" : `in the server ${guildId}`}: ${anyToError(cause).message}`,
      metadata: { clientName: client.name, guildId, step, published },
      cause,
    }));
  }
}

function findIssue<Model extends ArcModel>(
  client: Client<Model>,
  { allowEmpty, commands, dryRun, guildId, mode }: PublishCommandsOptions<Model>,
): ArcscordError<"COMMAND_VALIDATION_FAILED"> | undefined {
  const refuse = (rule: string, message: string): ArcscordError<"COMMAND_VALIDATION_FAILED"> =>
    new ArcscordError({ code: "COMMAND_VALIDATION_FAILED", message, metadata: { rule } });

  if (guildId !== undefined && !/^\d+$/.test(guildId)) {
    return refuse("publish-guild-invalid", "The commands cannot be published: the server ID is invalid");
  }
  if (commands.length === 0 && mode !== "upsert" && !dryRun && !allowEmpty) {
    return refuse("publish-empty", "Publishing an empty list would delete every command: set allowEmpty to do it");
  }

  const names = new Set<string>();
  for (const command of commands) {
    const invalid = validateCommand(command, client.modelId);
    if (invalid) {
      return invalid;
    }
    for (const surface of Object.values(surfaces) as CommandSurface[]) {
      const name = command[surface]?.name;
      if (name === undefined) {
        continue;
      }
      if (names.has(`${surface}:${name}`)) {
        return createValidationError(name, { rule: "command-name-unique", message: `is several times in the list as a ${surface} command` });
      }
      names.add(`${surface}:${name}`);
    }
  }
  return undefined;
}

async function readApplicationId(client: Client<any>): Promise<string> {
  const application = await client.rest.request({ method: "GET", path: "/applications/@me" }) as { id?: unknown } | undefined;
  if (typeof application?.id !== "string") {
    throw new TypeError("Discord did not return the application of the client");
  }
  return application.id;
}

/** The answer can come from an external REST client. */
function readList(answer: unknown): APIApplicationCommand[] {
  if (!Array.isArray(answer)) {
    throw new TypeError("Discord did not return a list of commands");
  }
  return answer;
}

function compare(locals: LocalCommand[], existing: APIApplicationCommand[], mode: "replace" | "upsert"): PublishReport {
  const report: PublishReport = { created: [], updated: [], unchanged: [], deleted: [] };
  const remaining = new Map(existing.filter(({ type }) => surfaces[type]).map(command => [getKey(command), command]));

  for (const local of locals) {
    const key = getKey(local);
    const current = remaining.get(key);
    remaining.delete(key);
    if (!current) {
      report.created.push(describe(local));
    }
    else {
      report[isSameDefinition(local, current) ? "unchanged" : "updated"].push(describe(local, current.id));
    }
  }
  if (mode === "replace") {
    report.deleted.push(...[...remaining.values()].map(command => describe(command, command.id)));
  }
  return report;
}

function describe(command: APIApplicationCommand | LocalCommand, id?: string): PublishedCommand {
  return { type: getSurface(command), name: command.name, ...(id !== undefined && { id }) };
}

/** Names are unique for each type of command. */
function getKey(command: APIApplicationCommand | LocalCommand): string {
  return `${getSurface(command)}:${command.name}`;
}

function getSurface({ type = ApplicationCommandType.ChatInput }: { type?: number }): CommandSurface {
  return surfaces[type]!;
}

/** Keeps what Discord accepts, so that a command stays the same once sent back. */
function toBody(command: APIApplicationCommand): object {
  return {
    id: command.id,
    type: command.type,
    name: command.name,
    name_localizations: command.name_localizations,
    description: command.description,
    description_localizations: command.description_localizations,
    default_member_permissions: command.default_member_permissions,
    nsfw: command.nsfw,
    contexts: command.contexts,
    integration_types: command.integration_types,
    handler: command.handler,
  };
}
