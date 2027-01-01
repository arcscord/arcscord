import type { DiagnosticChannel, DiagnosticMessage } from "../../diagnostics";
import type { ArcscordError } from "../../errors";
import type { CommandSurface } from "../context/command_context.type";
import type { AnyCommand } from "../definition/command.type";
import type { PublishReport } from "../publication/command_publisher";
import type { CommandScope } from "../registry/command_scope.type";
import { createDiagnosticChannel } from "../../diagnostics/diagnostic_operation";

/** Origin of an interaction. The interaction itself is left out, since it holds a token. */
type InteractionInfos = {
  /** Name as typed by the user, such as `mod config set`. */
  readonly commandName: string;
  readonly clientName: string;
  /** Absent when the event does not come from a Gateway shard. */
  readonly shardId: number | undefined;
  readonly interactionId: string;
  readonly userId: string;
  readonly guildId: string | null;
  readonly channelId: string;
};

type ExecutionFailure = {
  /** `failure` when it was returned, `defect` when it was thrown. */
  readonly status: "defect" | "failure";
  readonly error: unknown;
};

/** Commands added to an App by `createApp()` or `loadCommands()`. */
export type CommandLoadDiagnostic = DiagnosticMessage<
  { readonly commands: readonly AnyCommand<any>[]; readonly scope: CommandScope<any> },
  object,
  { readonly error: ArcscordError }
>;

/** Execution of a command, from its reception to its final outcome. */
export type CommandExecuteDiagnostic = DiagnosticMessage<
  InteractionInfos & { readonly type: CommandSurface },
  { readonly status: "cancelled" | "success" },
  ExecutionFailure & {
    /** ID of the failure in the logs and in the error message. */
    readonly incidentId: string;
  }
>;

/** Autocomplete of an option. The text typed by the user is left out. */
export type CommandAutocompleteDiagnostic = DiagnosticMessage<
  InteractionInfos & { readonly optionName: string },
  object,
  ExecutionFailure
>;

/** Call of `publishCommands()`. */
export type CommandPublishDiagnostic = DiagnosticMessage<
  {
    readonly commands: readonly AnyCommand<any>[];
    readonly clientName: string;
    /** Absent for a global publication. */
    readonly guildId: string | undefined;
    readonly mode: "replace" | "upsert";
    readonly dryRun: boolean;
  },
  { readonly report: PublishReport },
  { readonly error: ArcscordError }
>;

/**
 * Diagnostics channels of the commands, shared by every App of the process.
 * They cost nothing until something subscribes.
 *
 * @example
 * ```ts
 * commandDiagnostics.execute.subscribe((message) => {
 *   if (message.phase !== "start") {
 *     histogram.record(message.durationMs, { command: message.commandName });
 *   }
 * });
 * ```
 */
export const commandDiagnostics: {
  readonly load: DiagnosticChannel<CommandLoadDiagnostic>;
  readonly execute: DiagnosticChannel<CommandExecuteDiagnostic>;
  readonly autocomplete: DiagnosticChannel<CommandAutocompleteDiagnostic>;
  readonly publish: DiagnosticChannel<CommandPublishDiagnostic>;
} = {
  load: createDiagnosticChannel("arcscord:command:load"),
  execute: createDiagnosticChannel("arcscord:command:execute"),
  autocomplete: createDiagnosticChannel("arcscord:command:autocomplete"),
  publish: createDiagnosticChannel("arcscord:command:publish"),
};
