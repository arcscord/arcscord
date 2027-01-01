import type { Client } from "@arcscord/core";
import { Buffer } from "node:buffer";
import * as api from "@arcscord/adapter-api";
import * as discordjs from "@arcscord/adapter-discordjs";
import * as components from "@arcscord/components";
import { MessageFlags } from "discord-api-types/v10";
import { ButtonBuilder, ButtonStyle, TextDisplayBuilder } from "discord.js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FakeDiscord, INTERACTION_TOKEN } from "./fake_discord";

const CALLBACK = `/interactions/100/${INTERACTION_TOKEN}/callback`;
const WEBHOOK = `/webhooks/111/${INTERACTION_TOKEN}`;

let discord: FakeDiscord;
let logs: string[];

beforeEach(async () => {
  discord = await FakeDiscord.create({ "token-a": "111" });
  logs = [];
});

afterEach(() => discord.close());

// The scenarios are the same for both models, which their types cannot express.
const adapters = [
  {
    modelId: "discordjs",
    adapter: discordjs as any,
    createClient: (): Client<any> => discordjs.createClient({
      token: "token-a",
      intents: [],
      rest: { makeRequest: discord.makeRequest, retries: 0 },
    }),
    emptyContent: "",
    mentions: { allowedMentions: { parse: ["users"] } },
    file: { name: "a.txt", attachment: Buffer.from("content") },
  },
  {
    modelId: "api",
    adapter: api as any,
    createClient: (): Client<any> => api.createClient({
      token: "token-a",
      intents: 0,
      restOptions: { makeRequest: discord.makeRequest, retries: 0 },
    }),
    emptyContent: null,
    mentions: { allowed_mentions: { parse: ["users"] } },
    file: { name: "a.txt", data: "content" },
  },
];

describe.each(adapters)("$modelId components", ({ adapter, createClient, emptyContent, file, mentions }) => {
  /** Runs a command, and returns what Discord received. */
  async function use(run: (ctx: any) => unknown): Promise<FakeDiscord["requests"]> {
    const app = adapter.createApp({
      clients: [createClient()],
      commands: [adapter.createCommand({ name: "ping", description: "Ping", run })],
      logger: { level: "trace", loggerFunc: (...args: unknown[]) => void logs.push(args.join(" ")) },
    });
    try {
      expect((await app.start())[0]).toBeNull();
      discord.requests.length = 0;
      discord.sendInteraction("111");
      await vi.waitFor(() => expect(logs.join("\n")).toMatch(/command success|incidentId/));
      expect(logs.join("\n")).toContain("command success");
      return [...discord.requests];
    }
    finally {
      await app.stop();
    }
  }

  it("exports the helpers of the components package", () => {
    const { v2Message, ...helpers } = components;
    expect(adapter).toMatchObject(helpers);
    expect(adapter.v2Message).toBeTypeOf("function");
  });

  it("sends the same API data in a reply, an edit and a follow-up", async () => {
    const message = (): object => adapter.v2Message(
      mentions,
      adapter.container(
        { accentColor: 0x5865F2 },
        "## Support",
        adapter.section("Read this first", adapter.accessory(adapter.linkButton({ url: "https://discord.com", label: "Docs" }))),
        adapter.actionRow(
          adapter.button({ customId: "open", label: "Open", style: "primary", emoji: "<:name:123456789012345678>" }),
          new ButtonBuilder().setCustomId("close").setLabel("Close").setStyle(ButtonStyle.Danger),
        ),
        adapter.actionRow(adapter.stringSelectMenu({ customId: "kind", options: ["bug", "idea"], maxValues: 2 })),
      ),
      adapter.collapsible({ label: "More", components: ["Hidden"] }),
      new TextDisplayBuilder().setContent("Builder"),
    );
    const requests = await use(async (ctx) => {
      await ctx.reply(message());
      await ctx.editReply(message());
      return ctx.followUp(message());
    });

    const body = {
      flags: MessageFlags.IsComponentsV2,
      allowed_mentions: { parse: ["users"] },
      components: [
        {
          type: 17,
          accent_color: 0x5865F2,
          components: [
            { type: 10, content: "## Support" },
            {
              type: 9,
              components: [{ type: 10, content: "Read this first" }],
              accessory: { type: 2, style: 5, url: "https://discord.com", label: "Docs" },
            },
            {
              type: 1,
              components: [
                { type: 2, style: 1, custom_id: "open", label: "Open", emoji: { id: "123456789012345678", name: "name", animated: false } },
                { type: 2, style: 4, custom_id: "close", label: "Close" },
              ],
            },
            {
              type: 1,
              components: [{
                type: 3,
                custom_id: "kind",
                max_values: 2,
                options: [{ label: "bug", value: "bug" }, { label: "idea", value: "idea" }],
              }],
            },
          ],
        },
        { type: 24, items: [{ label: "More", components: [{ type: 10, content: "Hidden" }] }] },
        { type: 10, content: "Builder" },
      ],
    };
    expect(requests).toMatchObject([
      { method: "POST", path: CALLBACK, body: { type: 4, data: { flags: body.flags, allowed_mentions: body.allowed_mentions } } },
      { method: "PATCH", path: `${WEBHOOK}/messages/@original`, body: { flags: body.flags, allowed_mentions: body.allowed_mentions } },
      { method: "POST", path: WEBHOOK, body: { flags: body.flags, allowed_mentions: body.allowed_mentions } },
    ]);
    // Exactly the same components, without any other field.
    expect([requests[0].body.data, requests[1].body, requests[2].body].map(data => data.components)).toEqual([
      body.components,
      body.components,
      body.components,
    ]);
  });

  it("keeps the files and flags of a message", async () => {
    const [request] = await use(ctx => ctx.reply(adapter.v2Message(
      { files: [file], flags: MessageFlags.Ephemeral },
      adapter.file({ file: { url: "attachment://a.txt" } }),
    )));
    expect(request.body.data).toMatchObject({
      flags: MessageFlags.Ephemeral | MessageFlags.IsComponentsV2,
      components: [{ type: 13, file: { url: "attachment://a.txt" } }],
    });
    expect(request.files).toEqual([{ name: "a.txt", content: "content" }]);
  });

  it("removes the old content when an edit moves to Components V2", async () => {
    const requests = await use(async (ctx) => {
      await ctx.reply("Loading");
      return ctx.editReply(adapter.v2Message({ content: null, embeds: [], attachments: [] }, "Done"));
    });
    // Discord.js replaces `null` with an empty text, which removes the content too.
    expect(requests[1].body.content).toBe(emptyContent);
    expect(requests[1].body).toMatchObject({
      embeds: [],
      attachments: [],
      flags: MessageFlags.IsComponentsV2,
      components: [{ type: 10, content: "Done" }],
    });
  });
});
