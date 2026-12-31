/** File sent with a REST request. */
export type RestFile = {
  readonly name: string;
  readonly data: string | Uint8Array;
  readonly contentType?: string;
  /** Multipart field name. Defaults to `files[n]`. */
  readonly key?: string;
};

/** Transport-neutral Discord REST request. */
export type RestRequest = {
  readonly method: "DELETE" | "GET" | "PATCH" | "POST" | "PUT";
  /** Discord API path without the version, such as `/channels/123/messages`. */
  readonly path: `/${string}`;
  readonly query?: URLSearchParams;
  /** JSON body. */
  readonly body?: unknown;
  readonly files?: readonly RestFile[];
  /** Audit log reason. */
  readonly reason?: string;
  /** Set to `false` for routes authenticated by an interaction or webhook token. */
  readonly auth?: boolean;
  readonly signal?: AbortSignal;
};

/**
 * Sends Discord REST requests, directly or through a central service.
 * Bot authentication belongs to the implementation.
 */
export type RestClient = {
  request: (request: RestRequest) => Promise<unknown>;
};
