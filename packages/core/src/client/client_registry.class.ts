import type { Result } from "@arcscord/error";
import type { ArcscordError } from "../errors";
import type { ArcModel } from "../model";
import type { Client } from "./client.class";

/** @internal */
export type ClientRegistryController<Model extends ArcModel> = {
  add: (client: Client<Model>) => Promise<Result<Client<Model>, ArcscordError>>;
  remove: (name: string) => Promise<Result<Client<Model>, ArcscordError>>;
};

/** Clients of an App, indexed by local name. */
export class ClientRegistry<Model extends ArcModel = ArcModel> implements Iterable<Client<Model>> {
  /** @internal */
  constructor(
    private readonly clients: ReadonlyMap<string, Client<Model>>,
    private readonly controller: ClientRegistryController<Model>,
  ) {}

  get size(): number {
    return this.clients.size;
  }

  get(name: string): Client<Model> | undefined {
    return this.clients.get(name);
  }

  has(name: string): boolean {
    return this.clients.has(name);
  }

  [Symbol.iterator](): Iterator<Client<Model>> {
    return this.clients.values();
  }

  /**
   * Registers a client, and starts it when the App is running.
   * A client which fails to start is not registered.
   */
  add(client: Client<Model>): Promise<Result<Client<Model>, ArcscordError>> {
    return this.controller.add(client);
  }

  /**
   * Stops a client, then releases its name. Its commands in progress have up to
   * `stopTimeout` to finish, without any effect on the other clients. A client which is still being
   * added is aborted. A client which fails to stop stays registered.
   */
  remove(name: string): Promise<Result<Client<Model>, ArcscordError>> {
    return this.controller.remove(name);
  }
}
