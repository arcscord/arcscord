import type { BaseContext, RestClient } from "@arcscord/core";
import type { APIInteraction, APIUser } from "discord-api-types/v10";
import type { ApiModel, ApiNative } from ".";
import { expectTypeOf, it } from "vitest";
import { createApp, createClient } from ".";

declare const rest: RestClient;

it("exposes API data without generics", () => {
  const app = createApp({ clients: [createClient({ token: "", intents: 0 })] });
  expectTypeOf(app.clients.get("main")!.native).toEqualTypeOf<ApiNative>();
  expectTypeOf<BaseContext<ApiModel>["app"]>().toEqualTypeOf(app);
  expectTypeOf<ApiModel["event"]["data"]>().toEqualTypeOf<APIInteraction>();
  expectTypeOf<ApiModel["entities"]["user"]>().toEqualTypeOf<APIUser>();
});

it("requires an application ID and a REST access without a direct Gateway", () => {
  createClient({ applicationId: "1", rest });
  createClient({ applicationId: "1", token: "" });
  // @ts-expect-error the application ID is missing.
  createClient({ rest });
  // @ts-expect-error neither a token nor a REST client.
  createClient({ applicationId: "1" });
});
