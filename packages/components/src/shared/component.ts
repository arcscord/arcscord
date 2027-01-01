import type {
  ComponentType,
} from "discord-api-types/v10";
/**
 * Fields common to the camelCase data of every component.
 *
 * The `*Data` types of this package accept the Discord.js types with the same
 * names, without depending on Discord.js. Some of these do not say which
 * component they describe, so `type` is only as precise as theirs: validation
 * checks it.
 */
export type BaseComponentData = {
  type: ComponentType;
  id?: number;
};

/** A builder, such as those of Discord.js, or another object that serializes to the requested Discord API shape. */
export type ComponentBuilderLike<ApiComponent> = {
  toJSON: () => ApiComponent;
};
