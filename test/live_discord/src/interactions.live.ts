import type { Client } from "@arcscord/core";
import type { LiveApp } from "./live";
import process from "node:process";
import { createClient as createApiClient } from "@arcscord/adapter-api";
import { ButtonStyle, ComponentType, InteractionResponseType, MessageFlags } from "discord-api-types/v10";
import { afterAll, describe, expect, it, vi } from "vitest";
import { adapters, bots, connect, createApp, deleteMessage, postMessage, startApp, stopApps } from "./live";
import { Relay } from "./relay";

const CLICK_TIMEOUT = 60_000;
const [first, second, third] = bots;

/** Posts a button, waits for a click and answers it from the context. */
async function checkClick(app: LiveApp, client: Client<any>, label: string): Promise<void> {
  const customId = `live-${Date.now()}`;
  let answered = false;
  app.onEvent = async (context, data) => {
    if ((data.customId ?? data.data?.custom_id) !== customId) {
      return;
    }
    await context.client.rest.request({
      method: "POST",
      path: `/interactions/${data.id}/${data.token}/callback`,
      auth: false,
      body: {
        type: InteractionResponseType.ChannelMessageWithSource,
        data: { content: `${label}: ok`, flags: MessageFlags.Ephemeral },
      },
    });
    answered = true;
  };

  const message = await postMessage(client.rest, {
    content: `[arcscord live] ${label}`,
    components: [{
      type: ComponentType.ActionRow,
      components: [{ type: ComponentType.Button, style: ButtonStyle.Primary, label: "Click me", custom_id: customId }],
    }],
  });
  try {
    await vi.waitFor(() => expect(answered, "nobody clicked the button, or its answer failed").toBe(true), {
      timeout: CLICK_TIMEOUT,
      interval: 200,
    });
    expect(app.received.at(-1)).toMatchObject({ client: client.name, shard: 0 });
  }
  finally {
    await deleteMessage(client.rest, message.id);
  }
}

describe.runIf(process.env.LIVE_INTERACTIVE === "1")("interactions, clicked by a person", () => {
  afterAll(stopApps);

  it.each([[adapters[0], first], [adapters[1], second]] as const)("answers a direct click (%#)", async ({ create, modelId }, bot) => {
    const client = create(bot);
    const app = createApp({ modelId, clients: [client] });
    await startApp(app, [bot]);
    await checkClick(app, client, `direct, ${modelId}`);
  });

  it("answers a click received by a custom Gateway", async () => {
    const relay = new Relay();
    try {
      await connect([third], () => relay.connect(third));
      const client = createApiClient({ name: third.name, applicationId: third.id, rest: relay.createRest(third.id) });
      const app = createApp({ clients: [client], ingress: relay.createIngress() });
      await startApp(app, []);
      await checkClick(app, client, "custom Gateway");
    }
    finally {
      await relay.close();
    }
  });
});
