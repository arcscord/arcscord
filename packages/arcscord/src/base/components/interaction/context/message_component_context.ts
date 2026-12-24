import type { APIActionRowComponent, APIComponentInMessageActionRow } from "discord-api-types/v10";
import type {
  Message,
  MessageActionRowComponent,
  MessageComponentInteraction,
  MessageEditOptions,
  ModalComponentData,
} from "discord.js";
import type { ArcClient, BaseComponentContextOptions } from "#/base";
import type { ComponentRunResult } from "#/base/components";
import type { ComponentMiddleware } from "#/base/components/interaction/component_middleware";
import type { ArcscordError } from "#/utils";
import { error, ok } from "@arcscord/error";
import { ComponentType } from "discord-api-types/v10";
import { BaseComponentContext } from "#/base/components/interaction/context/base_context";
import { InteractionOperationError } from "#/utils";

/**
 * MessageComponentContext class.
 * Extends ComponentContext and provides context for message component interactions.
 */
export class MessageComponentContext<
  M extends ComponentMiddleware[] = ComponentMiddleware[],
  Route extends string = string,
> extends BaseComponentContext<M, Route> {
  interaction: MessageComponentInteraction;

  message: Message;

  /**
   * Creates an instance of MessageComponentContext.
   * @param client - The ArcClient instance.
   * @param interaction - The MessageComponentInteraction instance.
   * @param options
   */
  constructor(client: ArcClient, interaction: MessageComponentInteraction, options: BaseComponentContextOptions<M, Route>) {
    super(client, interaction, options);

    this.interaction = interaction;

    this.message = interaction.message;
  }

  /**
   * Shows a modal.
   * @param modal - The ModalComponentData instance.
   * @returns A Promise that resolves to a ComponentRunResult.
   */
  async showModal(modal: ModalComponentData): Promise<ComponentRunResult<ArcscordError<"INTERACTION_OPERATION_FAILED">>> {
    try {
      await this.interaction.showModal(modal);
      this.hasReply = true;
      return ok(true);
    }
    catch (e) {
      return error(new InteractionOperationError("showModal", e));
    }
  }

  /**
   * Defers the update message.
   * @returns A Promise that resolves to a ComponentRunResult.
   */
  async deferUpdateMessage(): Promise<ComponentRunResult<ArcscordError<"INTERACTION_OPERATION_FAILED">>> {
    try {
      await this.interaction.deferUpdate();
      this.defer = true;
      return ok(true);
    }
    catch (e) {
      return error(new InteractionOperationError("deferUpdate", e));
    }
  }

  /**
   * Updates the message.
   * @param options - The MessageEditOptions instance.
   * @param withoutInteraction - If the interaction should be updated without the interaction
   * @returns A Promise that resolves to a ComponentRunResult.
   */
  async updateMessage(
    options: MessageEditOptions,
    withoutInteraction: boolean = false,
  ): Promise<ComponentRunResult<ArcscordError<"INTERACTION_OPERATION_FAILED">>> {
    try {
      if (this.hasReply || this.defer || withoutInteraction) {
        this.interaction.message.edit(options);
      }
      else {
        await this.interaction.update(options);
        this.hasReply = true;
      }
      return ok(true);
    }
    catch (e) {
      return error(new InteractionOperationError("updateMessage", e));
    }
  }

  /**
   * Disables a component.
   * @param selection - The selection criteria ("component" | "actionRow" | "all").
   * @param withoutInteraction - If the interaction should be updated without the interaction
   * @returns A Promise that resolves to a ComponentRunResult.
   *
   * @remarks
   *  component : disable only used component
   *
   *  actionRow : disable all actionRow components
   *
   *  all : disable all message components
   *
   */
  disableComponent(
    selection: "component" | "actionRow" | "all" = "all",
    withoutInteraction: boolean = false,
  ): Promise<ComponentRunResult<ArcscordError<"INTERACTION_OPERATION_FAILED">>> {
    const components = this.interaction.message.components;
    let newComponents: Array<NonNullable<MessageEditOptions["components"]>[number]> = [];

    switch (selection) {
      case "all":
        newComponents = components.map((row) => {
          if (row.type !== ComponentType.ActionRow) {
            return row;
          }

          return {
            ...row.data,
            components: row.components.map((component) => {
              return this.toDisabledComponent(component);
            }),
          } satisfies APIActionRowComponent<APIComponentInMessageActionRow>;
        });
        break;
      case "actionRow":
        for (const row of components) {
          if (row.type !== ComponentType.ActionRow) {
            newComponents.push(row);
            continue;
          }

          if (
            row.components.some(component => this.componentMatch(component))
          ) {
            newComponents.push({
              ...row.data,
              components: row.components.map((component) => {
                return this.toDisabledComponent(component);
              }),
            } satisfies APIActionRowComponent<APIComponentInMessageActionRow>);
          }
          else {
            newComponents.push(row);
          }
        }
        break;
      case "component":
        for (const row of components) {
          if (row.type !== ComponentType.ActionRow) {
            newComponents.push(row);
            continue;
          }

          if (
            row.components.some(component => this.componentMatch(component))
          ) {
            newComponents.push({
              ...row.data,
              components: row.components.map((component) => {
                return this.componentMatch(component)
                  ? this.toDisabledComponent(component)
                  : component.toJSON();
              }),
            } satisfies APIActionRowComponent<APIComponentInMessageActionRow>);
          }
          else {
            newComponents.push(row);
          }
        }
    }

    return this.updateMessage({ components: newComponents }, withoutInteraction);
  }

  private toDisabledComponent(component: MessageActionRowComponent): APIComponentInMessageActionRow {
    if (component.type !== ComponentType.OverflowMenu) {
      return { ...component.data, disabled: true };
    }

    // Overflow menus have no `disabled` field: their items are disabled instead.
    const menu = component.toJSON();
    return {
      ...menu,
      groups: menu.groups.map(group => ({
        ...group,
        components: group.components.map(item => ({ ...item, disabled: true })),
      })),
    };
  }

  private componentMatch(component: MessageActionRowComponent): boolean {
    return (
      "customId" in component
      && component.customId === this.interaction.customId
      && component.type === this.interaction.componentType
    );
  }

  isMessageComponentContext(): this is MessageComponentContext<M, Route> {
    return true;
  }
}
