import type { BaseContext, IncomingEvent } from "@arcscord/core";
import type { Client as DiscordClient, Interaction, User } from "discord.js";
import type { DiscordJsModel } from ".";
import { expectTypeOf, it } from "vitest";
import { createApp, createClient } from ".";

it("exposes native Discord.js types without generics", () => {
  const client = createClient({ token: "", intents: ["Guilds"] });
  const app = createApp({ clients: [client] });
  expectTypeOf(client.native).toEqualTypeOf<DiscordClient>();
  expectTypeOf(app.clients.get("main")!.native).toEqualTypeOf<DiscordClient>();
  expectTypeOf<BaseContext<DiscordJsModel>["client"]["native"]>().toEqualTypeOf<DiscordClient>();
  expectTypeOf<IncomingEvent<DiscordJsModel>["event"]["data"]>().toEqualTypeOf<Interaction>();
  expectTypeOf<DiscordJsModel["entities"]["user"]>().toEqualTypeOf<User>();
});

it("requires either a token or a native client", () => {
  // @ts-expect-error the token is missing.
  createClient({ intents: [] });
  // @ts-expect-error the intents are missing.
  createClient({ token: "" });
});
