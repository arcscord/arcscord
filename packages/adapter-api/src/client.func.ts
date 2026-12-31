import type { ClientData, EventIngress, GatewayControl, RestClient } from "@arcscord/core";
import type { RESTOptions } from "@discordjs/rest";
import type { ApiModel } from "./model.type";
import type { GatewayOptions } from "./transport.class";
import { assertSharding, Client } from "@arcscord/core";
import { ApiTransport } from "./transport.class";

type BaseClientOptions = {
  /**
   * Local name, unique within an App.
   * @default "main"
   */
  name?: string;
  /**
   * Free labels, read by the filters of `app.loadCommands()`. Not meant for
   * secrets.
   */
  data?: ClientData;
  /** External Gateway commands, such as those of a Gateway service. */
  gateway?: GatewayControl;
};

/** Connects directly to the Discord Gateway. */
export type DirectClientOptions = BaseClientOptions & GatewayOptions & {
  token: string;
  /** Discord application ID. Discovered when the client is ready if omitted. */
  applicationId?: string;
  /** Replaces the direct REST client for the requests of the application. */
  rest?: RestClient;
  /** Options of the REST client created by the adapter. */
  restOptions?: Partial<RESTOptions>;
  ingress?: undefined;
};

type RemoteClientOptions = BaseClientOptions & {
  applicationId: string;
  /** Event source of this client only. Defaults to the App ingress. */
  ingress?: EventIngress<ApiModel>;
  intents?: undefined;
  shardCount?: undefined;
  shardIds?: undefined;
};

/** Receives events from elsewhere, but sends REST requests directly. */
export type RemoteGatewayClientOptions = RemoteClientOptions & {
  token: string;
  restOptions?: Partial<RESTOptions>;
  rest?: undefined;
};

/** Never contacts Discord: events and REST both go through external services. */
export type ExternalClientOptions = RemoteClientOptions & {
  rest: RestClient;
  token?: undefined;
  restOptions?: undefined;
};

export type CreateClientOptions
  = | DirectClientOptions
    | ExternalClientOptions
    | RemoteGatewayClientOptions;

/**
 * Creates a client using Discord API data, connected directly or through
 * external services.
 *
 * @example
 * ```ts
 * createClient({ token: process.env.TOKEN!, intents: GatewayIntentBits.Guilds });
 *
 * // Behind a Gateway service and a REST proxy, without a token.
 * createClient({ applicationId: "123", rest });
 * ```
 */
export function createClient(options: CreateClientOptions): Client<ApiModel> {
  const { applicationId, data, gateway, ingress, name, rest, restOptions, token } = options;

  if (!token && options.intents !== undefined) {
    throw new TypeError("createClient requires a token to connect to the Gateway");
  }
  if (!token && !rest) {
    throw new TypeError("createClient requires a token or an external rest client");
  }

  assertSharding(options.shardCount, options.shardIds);

  return new Client({
    applicationId,
    data,
    name,
    transport: new ApiTransport({
      gateway,
      gatewayOptions: options.intents === undefined
        ? undefined
        : {
            intents: options.intents,
            presence: options.presence,
            ...(options.shardIds === undefined
              ? { shardCount: options.shardCount }
              : { shardCount: options.shardCount, shardIds: options.shardIds }),
          },
      ingress,
      rest,
      restOptions,
      token,
    }),
  });
}
