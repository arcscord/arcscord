import type { AdapterAppOptions } from "@arcscord/core";
import type { DiscordJsModel } from "./model.type";
import { App } from "@arcscord/core";

/** Options of an App running on Discord.js. */
export type CreateAppOptions = AdapterAppOptions<DiscordJsModel>;

/**
 * Creates an App whose clients run on Discord.js.
 *
 * @throws {TypeError} When the configuration is invalid.
 */
export function createApp(options: CreateAppOptions = {}): App<DiscordJsModel> {
  return new App<DiscordJsModel>({ ...options, modelId: "discordjs" });
}
