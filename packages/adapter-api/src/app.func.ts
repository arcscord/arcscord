import type { AdapterAppOptions } from "@arcscord/core";
import type { ApiModel } from "./model.type";
import { App } from "@arcscord/core";
import { interactionAdapter } from "./interaction_adapter";

/** Options of an App running on Discord API data. */
export type CreateAppOptions = AdapterAppOptions<ApiModel>;

/**
 * Creates an App whose clients run on Discord API data.
 *
 * @throws {TypeError} When the configuration is invalid.
 */
export function createApp(options: CreateAppOptions = {}): App<ApiModel> {
  return new App<ApiModel>({ ...options, interactions: interactionAdapter, modelId: "api" });
}
