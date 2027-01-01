import type { AnyCommand, App, PublishReport } from "@arcscord/core";
import type { APIMessage } from "discord-api-types/v10";
import process from "node:process";
import * as api from "@arcscord/adapter-api";
import * as discordjs from "@arcscord/adapter-discordjs";
import { MessageFlags } from "discord-api-types/v10";
import { afterEach, describe, expect, it, vi } from "vitest";
import { adapters, bots, deleteMessage, expectNoToken, GUILD_ID, logs, postMessage, startApp } from "./live";

/** Long enough to notice the message, then to use the three commands. */
const COMMAND_TIMEOUT = 300_000;
const CHOICES = ["alpha", "beta", "gamma"];

const cases = [
  { ...adapters[0], adapter: discordjs as any, bot: bots[0] },
  { ...adapters[1], adapter: api as any, bot: bots[1] },
];

describe.runIf(process.env.LIVE_INTERACTIVE === "1")("menus, subcommands and autocomplete, used by a person", () => {
  let cleanup: (() => Promise<unknown>)[] = [];

  afterEach(async () => {
    const results = await Promise.allSettled(cleanup.reverse().map(run => run()));
    cleanup = [];
    expect(results.filter(({ status }) => status === "rejected")).toEqual([]);
  });

  it.each(cases)("publishes then runs them with $modelId", async ({ adapter, bot, create, modelId }) => {
    /** What each command received, once used. */
    const received: Record<string, any> = {};
    const replyErrors: string[] = [];
    const tokens = new Set<string>();

    const answer = async (ctx: any, name: string, values: object): Promise<unknown> => {
      tokens.add(ctx.interaction.token);
      const result = await ctx.reply(`Arcscord live check: ${name} ok`, { flags: MessageFlags.Ephemeral });
      if (result[0]) {
        replyErrors.push(result[0].message);
      }
      received[name] = values;
      return result;
    };

    // Both bots are in the same server, so each one has its own names.
    const slashName = `arcscord-live-${modelId}`;
    const userName = `Live user (${modelId})`;
    const messageName = `Live message (${modelId})`;
    const contexts = { contexts: ["guild"], integrationTypes: ["guildInstall"] };
    const commands: AnyCommand<any>[] = [
      adapter.createCommand({
        name: slashName,
        description: "Arcscord live check",
        descriptionLocalizations: { fr: "Test réel Arcscord" },
        ...contexts,
        subCommands: [adapter.createSubCommand({
          name: "search",
          description: "Pick a suggestion",
          options: { query: { type: "string", description: "Query", required: true, autocomplete: true } },
          autocomplete: {
            query: async (ctx: any) => {
              tokens.add(ctx.interaction.token);
              const result = await ctx.sendChoices(CHOICES.map(value =>
                ({ name: `Choice ${value}`, value, nameLocalizations: { fr: `Choix ${value}` } })));
              received.autocomplete = { value: ctx.value };
              return result;
            },
          },
          run: (ctx: any) => answer(ctx, "subcommand", { query: ctx.options.query }),
        })],
        // Only published, to check its conversion to JSON.
        subCommandGroups: {
          config: {
            description: "Settings",
            subCommands: [adapter.createSubCommand({ name: "set", description: "Not used by the check", run: () => {} })],
          },
        },
      }),
      adapter.createCommand({
        user: { name: userName, ...contexts },
        run: (ctx: any) => answer(ctx, "user", { id: ctx.targetUser.id, isMember: ctx.targetMember !== null }),
      }),
      adapter.createCommand({
        message: { name: messageName, ...contexts },
        run: (ctx: any) => answer(ctx, "message", { id: ctx.targetMessage.id, author: ctx.targetMessage.author.id }),
      }),
    ];

    const client = create(bot);
    const app: App<any> = adapter.createApp({
      clients: [client],
      commands,
      logger: { loggerFunc: (...data: unknown[]) => void logs.push(data.map(String).join(" ")), format: "json", level: "trace" },
    });

    // First here, so last to run: the commands are deleted with a client which still works.
    cleanup.push(() => app.stop());

    // `upsert` keeps the other commands of the bot, and a dry run tells whether it would overwrite one.
    const publish = async (dryRun: boolean): Promise<PublishReport> => {
      const [err, report] = await adapter.publishCommands(client, {
        commands: app.commandsFor(client),
        guildId: GUILD_ID,
        mode: "upsert",
        dryRun,
      });
      const ids = (report?.created ?? err?.metadata.published ?? []).flatMap(({ id }: { id?: string }) => id ?? []);
      for (const id of ids) {
        cleanup.push(() => client.rest.request({ method: "DELETE", path: `/applications/${bot.id}/guilds/${GUILD_ID}/commands/${id}` }));
      }
      expect(err).toBeNull();
      return report;
    };
    const preview = await publish(true);
    if (preview.created.length !== commands.length) {
      throw new Error(`${bot.name} already has a command of this check in the test server: delete it first`);
    }
    const { created } = await publish(false);
    expect(created.map(({ name }) => name)).toEqual([slashName, userName, messageName]);
    // Discord gives back what was sent, so nothing is seen as changed.
    expect(await publish(true)).toMatchObject({ created: [], updated: [], unchanged: created });

    await startApp(app, [bot]);

    const request: APIMessage = await postMessage(client.rest, {
      content: [
        `[arcscord live] ${modelId}, 3 commands to use:`,
        `1. </${slashName} search:${created[0].id}>, with one of the suggestions`,
        `2. right click on a member > Apps > ${userName}`,
        `3. right click on this message > Apps > ${messageName}`,
      ].join("\n"),
    });
    cleanup.push(() => deleteMessage(client.rest, request.id));

    await vi.waitFor(() => expect(Object.keys(received).sort()).toEqual(["autocomplete", "message", "subcommand", "user"]), {
      timeout: COMMAND_TIMEOUT,
      interval: 200,
    });
    expect(replyErrors).toEqual([]);
    expect(received.autocomplete.value).toBeTypeOf("string");
    expect(CHOICES).toContain(received.subcommand.query);
    expect(received.user).toEqual({ id: expect.stringMatching(/^\d+$/), isMember: true });
    expect(received.message).toEqual({ id: request.id, author: bot.id });

    await vi.waitFor(() => expect(logs.join("\n")).toContain("autocomplete success"));
    // Not printed, since the assertion would reveal the token.
    expect([...tokens].some(token => logs.join("\n").includes(token)), "an interaction token is in the logs").toBe(false);
    expectNoToken(logs.join("\n"));
  }, COMMAND_TIMEOUT + 60_000);
});
