import type { Result } from "@arcscord/error";
import type { ArcscordError } from "../../errors";
import type { InteractionResponder } from "../../interaction";
import { MessageFlags } from "discord-api-types/v10";
import { runOperation } from "../../interaction/interaction_operation";

type Message = { flags?: unknown; [key: string]: unknown };

export function createDefaultErrorMessage(incidentId: string): string {
  return `An internal error occurred. Error ID: ${incidentId}. Please contact the bot owner if the error recurs.`;
}

/** Sends a message with the operation which suits the state of the interaction. */
export function sendErrorMessage(responder: InteractionResponder<any>, content: object | string): Promise<Result<unknown, ArcscordError>> {
  const message: Message = typeof content === "string" ? { content } : { ...content };
  if (responder.deferred && !responder.replied) {
    return runOperation<unknown>("editReply", () => responder.editReply(withoutEphemeral(message)));
  }
  const ephemeral = { ...message, flags: message.flags ?? MessageFlags.Ephemeral };
  return responder.replied
    ? runOperation<unknown>("followUp", () => responder.followUp(ephemeral))
    : runOperation<unknown>("reply", () => responder.reply(ephemeral));
}

/** A deferred reply is already ephemeral or not, and an edit cannot change it. */
function withoutEphemeral({ flags, ...message }: Message): Message {
  if (flags === undefined || flags === null) {
    return message;
  }
  if (typeof flags === "number") {
    return { ...message, flags: flags & ~MessageFlags.Ephemeral };
  }
  // Discord.js also accepts names and lists.
  const kept = [flags].flat().filter(flag => flag !== "Ephemeral" && flag !== MessageFlags.Ephemeral);
  return kept.length > 0 ? { ...message, flags: kept } : message;
}
