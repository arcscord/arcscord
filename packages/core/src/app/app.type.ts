import type { Client } from "../client";
import type { AnyCommand, CommandErrorMessage, CommandExecutionHandler } from "../command";
import type { ArcscordError } from "../errors";
import type { InteractionAdapter } from "../interaction";
import type { LogFunc, LoggerConstructor, LoggerOptions } from "../logger";
import type { ArcModel } from "../model";
import type { EventIngress } from "../transport";

/** Logger configuration of an App. */
export type AppLoggerOptions = LoggerOptions & {
  /** Logger implementation. Defaults to `ArcLogger`. */
  customLogger?: LoggerConstructor;
  /** Primary output function. Defaults to the console. */
  loggerFunc?: LogFunc;
};

/** Options of a transport-neutral App. */
export type AppOptions<Model extends ArcModel = ArcModel> = {
  modelId: Model["id"];
  clients?: readonly Client<Model>[];
  /** Commands run for every client. More can be added with `app.loadCommands()`. */
  commands?: readonly AnyCommand<Model>[];
  /**
   * Handlers run around every command, the first one being the outermost.
   * Failures are still logged and answered by the App, from the final outcome.
   */
  executionHandlers?: readonly CommandExecutionHandler<Model>[];
  /** Replaces the message sent when a command fails, or disables it with `false`. */
  errorMessage?: CommandErrorMessage<Model> | false;
  /** Reads and answers interactions. Required to run commands. */
  interactions?: InteractionAdapter<Model>;
  /**
   * Event source shared by every client without its own connection, such as a
   * queue fed by a Gateway service. Events are routed by application ID.
   */
  ingress?: EventIngress<Model>;
  logger?: AppLoggerOptions;
  /**
   * What `start()` does when a client fails.
   *
   * - `abort`: stop every client and return the error.
   * - `continue`: keep the other clients. Starting still fails when no client
   *   could start or when the shared ingress fails.
   *
   * @default "abort"
   */
  onClientFailure?: "abort" | "continue";
  /**
   * Maximum time for each client, then for the shared ingress, to be ready.
   * It restarts for a client whenever one of its shards becomes ready, since
   * Discord limits how fast shards can connect.
   * @default 30000
   */
  startTimeout?: number;
  /**
   * Maximum time given to the commands in progress when the App stops or when
   * a client is removed. Zero does not wait for them.
   * @default 10000
   */
  stopTimeout?: number;
};

/** Options accepted by the `createApp` function of an adapter. */
export type AdapterAppOptions<Model extends ArcModel> = Omit<AppOptions<Model>, "interactions" | "modelId">;

/** Outcome of a successful `start()`. */
export type AppStartReport<Model extends ArcModel = ArcModel> = {
  started: Client<Model>[];
  /** Always empty unless `onClientFailure` is `continue`. */
  failed: { client: Client<Model>; error: ArcscordError }[];
};
