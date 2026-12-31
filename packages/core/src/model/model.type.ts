/** Discord entities as represented by one adapter, when Discord resolves them for a command. */
export type ArcModelEntities = {
  attachment: unknown;
  channel: unknown;
  member: unknown;
  message: unknown;
  role: unknown;
  user: unknown;
};

/** Command interactions as represented by one adapter. */
export type ArcModelCommand = {
  interactions: {
    autocomplete: unknown;
    message: unknown;
    slash: unknown;
    user: unknown;
  };
  /** Context members specific to the adapter. */
  context: object;
  /** Context members known once the command is used in a server. */
  guildContext: object;
  /** Message accepted by `reply` and `followUp`. */
  reply: { content?: unknown };
  /** Message accepted by `editReply`. */
  editReply: { content?: unknown };
};

/**
 * Describes the types an adapter really provides at runtime.
 *
 * Every client of an App shares the same model. Apps with different models can
 * live in the same program.
 */
export type ArcModel = {
  /** Stable identifier, also checked at runtime when a client joins an App. */
  id: string;
  /** Underlying library objects exposed by `client.native`. */
  native: unknown;
  entities: ArcModelEntities;
  command: ArcModelCommand;
  /** Events produced by the adapter, discriminated by `name`. */
  event: { readonly name: string };
};
