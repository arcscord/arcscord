import type { NonNullish } from "@arcscord/error";
import type { ArcModel } from "../../model";
import type { MaybePromise } from "../../utils/util.type";
import type { CommandRunResult } from "../definition/command.type";
import type { CommandContextBase } from "./command_context.type";

/** Continues the chain with a value. */
export type NextCommandMiddleware<Value extends NonNullish> = {
  status: "next";
  value: Value;
};

/** Stops the chain normally. */
export type CancelCommandMiddleware = {
  status: "cancel";
  result?: MaybePromise<CommandRunResult>;
};

/** Stops the chain with an expected failure. */
export type FailedCommandMiddleware<Failure = unknown> = {
  status: "failure";
  failure: MaybePromise<Failure>;
};

export type CommandMiddlewareRun<Value extends NonNullish, Failure = unknown>
  = | NextCommandMiddleware<Value>
    | CancelCommandMiddleware
    | FailedCommandMiddleware<Failure>;

/** Base class of command middlewares. Extend the one exported by an adapter. */
export abstract class CommandMiddleware<Model extends ArcModel = ArcModel> {
  /** Key exposing the value of `next()` in `ctx.additional`. */
  abstract readonly name: string;

  abstract run(ctx: CommandContextBase<Model>): MaybePromise<CommandMiddlewareRun<NonNullish>>;

  /** Continues the chain and stores `value` in the command context. */
  next<Value extends NonNullish>(value: Value): NextCommandMiddleware<Value> {
    return { status: "next", value };
  }

  /** Stops the chain normally, optionally with the result of an operation such as a reply. */
  cancel(result?: MaybePromise<CommandRunResult>): CancelCommandMiddleware {
    return result === undefined ? { status: "cancel" } : { status: "cancel", result };
  }

  /** Stops the chain with an expected failure. */
  fail<Failure>(failure: MaybePromise<Failure>): FailedCommandMiddleware<Failure> {
    return { status: "failure", failure };
  }
}
