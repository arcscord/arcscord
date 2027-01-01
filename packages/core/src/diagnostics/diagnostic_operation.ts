import type { Channel } from "node:diagnostics_channel";
import type { DiagnosticChannel, DiagnosticMessage } from "./diagnostic.type";
import { channel } from "node:diagnostics_channel";

export function createDiagnosticChannel<Message>(name: string): DiagnosticChannel<Message> {
  return channel(name) as unknown as DiagnosticChannel<Message>;
}

type OperationEnd<End, Failure> = {
  end: (result: End) => void;
  fail: (result: Failure) => void;
};

/**
 * Publishes the start of an operation, and returns how to publish its end.
 * Without a subscriber it returns `undefined`, and `getInfos` is not called.
 */
export function startDiagnostic<Infos extends object, End extends object, Failure extends object>(
  target: DiagnosticChannel<DiagnosticMessage<Infos, End, Failure>>,
  getInfos: () => Infos,
): OperationEnd<End, Failure> | undefined {
  if (!target.hasSubscribers) {
    return undefined;
  }

  // Only the core publishes, so this method is left out of the public type.
  const publisher = target as unknown as Channel;
  const startedAt = Date.now();
  const common = { ...getInfos(), operationId: Symbol("operation"), startedAt };
  publisher.publish({ ...common, phase: "start" });

  const finish = (phase: "end" | "error", result: object): void => {
    const endedAt = Date.now();
    publisher.publish({ ...common, ...result, phase, endedAt, durationMs: endedAt - startedAt });
  };
  return {
    end: result => finish("end", result),
    fail: result => finish("error", result),
  };
}
