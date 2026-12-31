import type { App, SlashCommand } from "@arcscord/core";
import type { APIApplicationCommand, APIMessage } from "discord-api-types/v10";
import { Buffer } from "node:buffer";
import process from "node:process";
import * as api from "@arcscord/adapter-api";
import * as discordjs from "@arcscord/adapter-discordjs";
import { commandsToJSON } from "@arcscord/core";
import { MessageFlags } from "discord-api-types/v10";
import { EmbedBuilder } from "discord.js";
import { afterEach, describe, expect, it, vi } from "vitest";
import { adapters, bots, deleteMessage, expectNoToken, GUILD_ID, logs, postMessage, startApp } from "./live";

/** Long enough to notice the message, then to fill the option. */
const COMMAND_TIMEOUT = 300_000;
const FILE = Buffer.from("arcscord");

const cases = [
  { ...adapters[0], adapter: discordjs as any, bot: bots[0], file: { name: "live.txt", attachment: FILE } },
  { ...adapters[1], adapter: api as any, bot: bots[1], file: { name: "live.txt", data: FILE } },
];

type Outcome = { token: string; userId: string; targetId: string; message: any; errors: (string | undefined)[] };

/** Uses every option type, so that Discord checks the whole conversion to JSON. */
const definition = {
  name: "avatar",
  description: "Show an avatar (Arcscord live check)",
  descriptionLocalizations: { fr: "Affiche un avatar (test réel Arcscord)" },
  contexts: ["guild"],
  integrationTypes: ["guildInstall"],
  options: {
    user: { type: "user", description: "User", required: true },
    size: { type: "integer", description: "Size", choices: { Small: 128, Large: 1024 } },
    text: { type: "string", description: "Text", min_length: 1, max_length: 10 },
    ratio: { type: "number", description: "Ratio", min_value: 0, max_value: 1 },
    flag: { type: "boolean", description: "Flag" },
    channel: { type: "channel", description: "Channel", channel_types: ["guildText", "guildVoice"] },
    role: { type: "role", description: "Role" },
    mention: { type: "mentionable", description: "User or role" },
    file: { type: "attachment", description: "File" },
  },
};

describe.runIf(process.env.LIVE_INTERACTIVE === "1")("commands, used by a person", () => {
  let cleanup: (() => Promise<unknown>)[] = [];

  afterEach(async () => {
    const results = await Promise.allSettled(cleanup.reverse().map(run => run()));
    cleanup = [];
    expect(results.filter(({ status }) => status === "rejected")).toEqual([]);
  });

  it.each(cases)("runs /avatar with $modelId", async ({ adapter, bot, create, file, modelId }) => {
    let outcome: Outcome | undefined;
    const avatar: SlashCommand<any> = adapter.createCommand({
      ...definition,
      run: async (ctx: any) => {
        const { size = 256, user } = ctx.options;
        const url = user.avatar
          ? `https://cdn.discordapp.com/avatars/${user.id}/${user.avatar}.png?size=${size}`
          : "https://cdn.discordapp.com/embed/avatars/0.png";
        const [replyError] = await ctx.reply({
          embeds: [new EmbedBuilder().setTitle(modelId).setImage(url)],
          files: [file],
          flags: MessageFlags.Ephemeral,
        });
        const [secondError] = await ctx.reply("Second reply");
        const [editError] = await ctx.editReply({ content: "Edited" });
        const [fetchError, message] = await ctx.fetchReply();
        const followUp = await ctx.followUp("Arcscord live check: ok", { flags: MessageFlags.Ephemeral });
        outcome = {
          token: ctx.interaction.token,
          userId: ctx.user.id,
          targetId: user.id,
          message,
          errors: [replyError, secondError, editError, fetchError, followUp[0]].map(err => err?.message),
        };
        return followUp;
      },
    });

    const client = create(bot);
    const app: App<any> = adapter.createApp({
      clients: [client],
      commands: [avatar],
      logger: { loggerFunc: (...data: unknown[]) => void logs.push(data.map(String).join(" ")), format: "json", level: "trace" },
    });
    cleanup.push(() => app.stop());
    await startApp(app, [bot]);

    // One by one: replacing the list would delete the other commands of the bot.
    const path = `/applications/${bot.id}/guilds/${GUILD_ID}/commands` as const;
    const existing = await client.rest.request({ method: "GET", path }) as APIApplicationCommand[];
    if (existing.some(({ name }) => name === avatar.slash.name)) {
      throw new Error(`${bot.name} already has a command "${avatar.slash.name}" in the test server: delete it first`);
    }
    const created = await client.rest.request({ method: "POST", path, body: commandsToJSON([avatar])[0] }) as APIApplicationCommand;
    cleanup.push(() => client.rest.request({ method: "DELETE", path: `${path}/${created.id}` }));
    expect(created.options?.map(({ name }) => name)).toEqual(Object.keys(definition.options));

    const request: APIMessage = await postMessage(client.rest, {
      content: `[arcscord live] ${modelId}: use </${created.name}:${created.id}> with any user`,
    });
    cleanup.push(() => deleteMessage(client.rest, request.id));

    await vi.waitFor(() => expect(outcome, "nobody used the command, or it failed").toBeDefined(), {
      timeout: COMMAND_TIMEOUT,
      interval: 200,
    });
    const { errors, message, targetId, token, userId } = outcome!;
    expect(errors).toEqual([undefined, expect.stringContaining("\"reply\" failed"), undefined, undefined, undefined]);
    expect(message.content).toBe("Edited");
    expect(message.embeds).toHaveLength(1);
    expect(message.attachments.size ?? message.attachments.length).toBe(1);
    expect(userId).toMatch(/^\d+$/);
    expect(targetId).toMatch(/^\d+$/);

    await vi.waitFor(() => expect(logs.join("\n")).toContain("command success"));
    // Not printed, since the assertion would reveal the token.
    expect(logs.join("\n").includes(token), "the interaction token is in the logs").toBe(false);
    expectNoToken(logs.join("\n"));
  }, COMMAND_TIMEOUT + 60_000);
});
