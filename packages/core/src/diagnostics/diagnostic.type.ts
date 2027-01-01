/** Node.js diagnostics channel whose messages are typed. Listeners are called synchronously. */
export type DiagnosticChannel<Message> = {
  readonly name: string | symbol;
  readonly hasSubscribers: boolean;
  subscribe: (listener: DiagnosticListener<Message>) => void;
  /** Returns whether the listener was subscribed. */
  unsubscribe: (listener: DiagnosticListener<Message>) => boolean;
};

export type DiagnosticListener<Message> = (message: Message, name: string | symbol) => void;

type Operation = {
  /** Shared by the two messages of one operation. */
  readonly operationId: symbol;
  /** Unix timestamp, in milliseconds. */
  readonly startedAt: number;
};

type EndedOperation = Operation & {
  /** Unix timestamp, in milliseconds. */
  readonly endedAt: number;
  readonly durationMs: number;
};

/** An operation publishes `start`, then either `end` or `error`. */
export type DiagnosticMessage<Infos, End = object, Failure = { readonly error: unknown }> = Infos & (
  | (Operation & { readonly phase: "start" })
  | (EndedOperation & { readonly phase: "end" } & End)
  | (EndedOperation & { readonly phase: "error" } & Failure)
);
