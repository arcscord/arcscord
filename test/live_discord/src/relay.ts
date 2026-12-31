import type { ApiModel } from "@arcscord/adapter-api";
import type { EventDelivery, EventIngress, EventSink, IncomingEvent, RestClient, RestRequest } from "@arcscord/core";
import type { ChildProcess } from "node:child_process";
import type { Bot } from "./live.ts";
import { fork } from "node:child_process";
import { once } from "node:events";
import { fileURLToPath } from "node:url";

export type RelayInput
  = | { type: "connect"; applicationId: string; token: string; shardCount: number }
    | { type: "request"; applicationId: string; request: RestRequest }
    | { type: "close" };

export type RelayOutput
  = | { type: "event"; event: any }
    | { type: "result"; id: number; result?: unknown; error?: string };

/** Client of the relay process, giving each event to one worker in turn. */
export class Relay {
  readonly deliveries: EventDelivery[] = [];

  private readonly child: ChildProcess;
  private readonly calls = new Map<number, PromiseWithResolvers<unknown>>();
  private readonly sinks: EventSink<ApiModel>[] = [];
  private nextCall = 0;
  private nextSink = 0;

  constructor() {
    this.child = fork(fileURLToPath(new URL("./relay_process.ts", import.meta.url)), {
      execArgv: ["--no-warnings"],
      // The tokens are sent explicitly.
      env: {},
    });
    this.child.on("message", (output: RelayOutput) => {
      if (output.type === "event") {
        void this.deliver(output.event);
        return;
      }
      const call = this.calls.get(output.id);
      this.calls.delete(output.id);
      if (output.error === undefined) {
        call?.resolve(output.result);
      }
      else {
        call?.reject(new Error(output.error));
      }
    });
    this.child.on("exit", (code) => {
      for (const { reject } of this.calls.values()) {
        reject(new Error(`The relay process exited with code ${code}`));
      }
    });
  }

  async connect({ id, token }: Bot, shardCount = 1): Promise<void> {
    await this.call({ type: "connect", applicationId: id, token, shardCount });
  }

  createRest(applicationId: string): RestClient {
    return { request: request => this.call({ type: "request", applicationId, request }) };
  }

  createIngress(): EventIngress<ApiModel> {
    let own: EventSink<ApiModel> | undefined;
    return {
      start: async (sink) => {
        own = sink;
        this.sinks.push(sink);
      },
      stop: async () => {
        const index = own ? this.sinks.indexOf(own) : -1;
        if (index >= 0) {
          this.sinks.splice(index, 1);
        }
      },
    };
  }

  async close(): Promise<void> {
    await this.call({ type: "close" });
    const exited = once(this.child, "exit");
    this.child.disconnect();
    await exited;
  }

  private call(input: RelayInput): Promise<unknown> {
    const call = Promise.withResolvers<unknown>();
    const id = this.nextCall++;
    this.calls.set(id, call);
    this.child.send({ id, input });
    return call.promise;
  }

  private async deliver(event: IncomingEvent<ApiModel>): Promise<void> {
    const sink = this.sinks[this.nextSink++ % this.sinks.length];
    if (sink) {
      this.deliveries.push(await sink.deliver(event));
    }
  }
}
