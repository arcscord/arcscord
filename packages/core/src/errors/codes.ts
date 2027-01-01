/** Stable public error codes emitted by the Arcscord core. */
export const arcscordErrorCodes = {
  AppStateInvalid: "APP_STATE_INVALID",
  AutocompleteHandlerNotFound: "AUTOCOMPLETE_HANDLER_NOT_FOUND",
  ClientAlreadyAttached: "CLIENT_ALREADY_ATTACHED",
  ClientConfigInvalid: "CLIENT_CONFIG_INVALID",
  ClientNameDuplicate: "CLIENT_NAME_DUPLICATE",
  ClientNotFound: "CLIENT_NOT_FOUND",
  ClientReadyTimeout: "CLIENT_READY_TIMEOUT",
  ClientStartFailed: "CLIENT_START_FAILED",
  ClientStopFailed: "CLIENT_STOP_FAILED",
  CommandFilterFailed: "COMMAND_FILTER_FAILED",
  CommandNotFound: "COMMAND_NOT_FOUND",
  CommandOptionParsingFailed: "COMMAND_OPTION_PARSING_FAILED",
  CommandPublishFailed: "COMMAND_PUBLISH_FAILED",
  CommandValidationFailed: "COMMAND_VALIDATION_FAILED",
  IngressStartFailed: "INGRESS_START_FAILED",
  IngressStopFailed: "INGRESS_STOP_FAILED",
  InteractionOperationFailed: "INTERACTION_OPERATION_FAILED",
} as const;

/** Union of every stable Arcscord core error code. */
export type ArcscordErrorCode = typeof arcscordErrorCodes[keyof typeof arcscordErrorCodes];

/** Code-specific structured metadata carried by an `ArcscordError`. */
export type ArcscordErrorMetadata = {
  APP_STATE_INVALID: { operation: "start"; reason: "stopped" };
  AUTOCOMPLETE_HANDLER_NOT_FOUND: { commandName: string; optionName: string };
  CLIENT_ALREADY_ATTACHED: { clientName: string };
  CLIENT_CONFIG_INVALID: {
    clientName: string;
    reason:
      | "application-id-duplicate"
      | "application-id-missing"
      | "ingress-missing"
      | "model-mismatch";
  };
  CLIENT_NAME_DUPLICATE: { clientName: string };
  CLIENT_NOT_FOUND: { clientName: string };
  CLIENT_READY_TIMEOUT: { clientName: string; timeoutMs: number };
  CLIENT_START_FAILED: {
    clientName: string;
    reason: "aborted" | "application-id-mismatch" | "transport";
  };
  CLIENT_STOP_FAILED: { clientName: string };
  COMMAND_FILTER_FAILED: { commandName: string; clientName: string };
  COMMAND_NOT_FOUND: { commandName: string };
  COMMAND_OPTION_PARSING_FAILED: {
    commandName: string;
    optionName: string;
    optionType: string;
    reason:
      | "channel-type"
      | "invalid-choice"
      | "out-of-range"
      | "required"
      | "type-mismatch"
      | "unresolved-entity";
  };
  COMMAND_PUBLISH_FAILED: {
    clientName: string;
    /** Absent for a global publication. */
    guildId?: string;
    step: "publish" | "read-application" | "read-commands";
    /** Commands already published one by one, with `upsert`. */
    published: { type: string; name: string; id?: string }[];
  };
  COMMAND_VALIDATION_FAILED: {
    rule: string;
    path?: string;
    group?: string;
    [key: string]: unknown;
  };
  INGRESS_START_FAILED: { reason: "timeout" | "transport"; timeoutMs?: number };
  INGRESS_STOP_FAILED: Record<string, never>;
  INTERACTION_OPERATION_FAILED: {
    operation: "deferReply" | "editReply" | "fetchReply" | "followUp" | "reply" | "sendChoices";
  };
};
