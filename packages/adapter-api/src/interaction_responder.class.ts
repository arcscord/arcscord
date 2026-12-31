import type { DeferReplyOptions, InteractionResponder, NamedChoice, RestClient, RestFile, RestRequest } from "@arcscord/core";
import type { APIInteraction, APIMessage } from "discord-api-types/v10";
import type { ApiEditReply, ApiModel, ApiReply } from "./model.type";
import { InteractionResponseType } from "discord-api-types/v10";

/**
 * Answers an interaction with its own token, so without the authentication of
 * the bot, and tracks its state since Discord accepts a single first answer.
 */
export class ApiResponder implements InteractionResponder<ApiModel> {
  deferred = false;
  replied = false;

  // Runtime private, so that logging a context never reveals the token.
  readonly #callbackPath: RestRequest["path"];
  readonly #webhookPath: RestRequest["path"];
  private readonly rest: RestClient;
  /** Whether the first answer is being sent. */
  private answering = false;

  constructor(interaction: Pick<APIInteraction, "application_id" | "id" | "token">, rest: RestClient) {
    this.rest = rest;
    this.#callbackPath = `/interactions/${interaction.id}/${interaction.token}/callback`;
    this.#webhookPath = `/webhooks/${interaction.application_id}/${interaction.token}`;
  }

  async reply(message: ApiReply): Promise<void> {
    const { body: data, files } = splitFiles(message);
    await this.answer({ type: InteractionResponseType.ChannelMessageWithSource, data }, files);
    this.replied = true;
  }

  async deferReply(options: DeferReplyOptions): Promise<void> {
    await this.answer({ type: InteractionResponseType.DeferredChannelMessageWithSource, data: options });
    this.deferred = true;
  }

  async editReply(message: ApiEditReply): Promise<void> {
    this.assertAnswered();
    await this.send({ method: "PATCH", path: `${this.#webhookPath}/messages/@original`, ...splitFiles(message) });
    this.replied = true;
  }

  async followUp(message: ApiReply): Promise<void> {
    this.assertAnswered();
    await this.send({ method: "POST", path: this.#webhookPath, ...splitFiles(message) });
    this.replied = true;
  }

  async fetchReply(): Promise<APIMessage> {
    return await this.send({ method: "GET", path: `${this.#webhookPath}/messages/@original` }) as APIMessage;
  }

  /** Only for an autocomplete, which accepts a single answer too. */
  async sendChoices(choices: readonly NamedChoice<number | string>[]): Promise<void> {
    await this.answer({
      type: InteractionResponseType.ApplicationCommandAutocompleteResult,
      data: {
        choices: choices.map(({ name, nameLocalizations, value }) => ({ name, name_localizations: nameLocalizations, value })),
      },
    });
    this.replied = true;
  }

  private async answer(body: object, files?: readonly RestFile[]): Promise<void> {
    if (this.answering || this.deferred || this.replied) {
      throw new Error("The interaction already has a reply, or was deferred");
    }
    this.answering = true;
    try {
      await this.send({ method: "POST", path: this.#callbackPath, body, files });
    }
    finally {
      this.answering = false;
    }
  }

  private assertAnswered(): void {
    if (!this.deferred && !this.replied) {
      throw new Error("The interaction has no reply yet, and was not deferred");
    }
  }

  private send(request: RestRequest): Promise<unknown> {
    return this.rest.request({ ...request, auth: false });
  }
}

/** Separates the files from the JSON body, and converts the builders. */
function splitFiles({ files, ...message }: ApiEditReply | ApiReply): Pick<RestRequest, "body" | "files"> {
  return {
    body: {
      ...message,
      ...(message.embeds && { embeds: message.embeds.map(buildItem) }),
      ...(message.components && { components: message.components.map(buildItem) }),
    },
    files,
  };
}

function buildItem(item: object): unknown {
  return "toJSON" in item && typeof item.toJSON === "function" ? item.toJSON() : item;
}
