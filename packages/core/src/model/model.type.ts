/** Discord entities as represented by one adapter. */
export type ArcModelEntities = {
  attachment: unknown;
  channel: unknown;
  member: unknown;
  message: unknown;
  role: unknown;
  user: unknown;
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
  /** Events produced by the adapter, discriminated by `name`. */
  event: { readonly name: string };
};
