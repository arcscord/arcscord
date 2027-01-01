import type {
  ActionRowBuilder,
  ActionRowData,
  ButtonBuilder,
  ButtonComponentData,
  ChannelSelectMenuBuilder,
  ChannelSelectMenuComponentData,
  CollapsibleBuilder,
  CollapsibleComponentData,
  CollapsibleItemBuilder,
  CollapsibleItemData,
  ContainerBuilder,
  ContainerComponentData,
  FileBuilder,
  FileComponentData,
  MediaGalleryBuilder,
  MediaGalleryComponentData,
  MediaGalleryItemBuilder,
  MediaGalleryItemData,
  MentionableSelectMenuBuilder,
  MentionableSelectMenuComponentData,
  MenuActionItemBuilder,
  MenuActionItemComponentData,
  MessageActionRowComponentBuilder,
  MessageActionRowComponentData,
  OverflowMenuBuilder,
  OverflowMenuComponentData,
  OverflowMenuGroupBuilder,
  OverflowMenuGroupData,
  RoleSelectMenuBuilder,
  RoleSelectMenuComponentData,
  SectionBuilder,
  SectionComponentData,
  SeparatorBuilder,
  SeparatorComponentData,
  StringSelectMenuBuilder,
  StringSelectMenuComponentData,
  TextDisplayBuilder,
  TextDisplayComponentData,
  ThumbnailBuilder,
  ThumbnailComponentData,
  TopLevelComponentData,
  UserSelectMenuBuilder,
  UserSelectMenuComponentData,
} from "discord.js";
import type { FileComponentInput } from "../display/file";
import type { MediaGalleryComponentInput, MediaGalleryItemInput } from "../display/media-gallery";
import type { SeparatorComponentInput } from "../display/separator";
import type { TextDisplayInput } from "../display/text";
import type { ThumbnailInput } from "../display/thumbnail";
import type { ButtonOrOverflowMenu, DisplayButton, MessageActionRowInput, SelectMenuInput } from "../interactive/action-row";
import type { MenuActionItemInput, OverflowMenuGroupInput, OverflowMenuInput } from "../interactive/overflow-menu";
import type { CollapsibleComponentInput, CollapsibleItemInput } from "../layout/collapsible";
import type { ContainerChild, ContainerComponentInput } from "../layout/container";
import type { SectionAccessoryValue, SectionComponentInput } from "../layout/section";
import type { MessageV2Child } from "../message/message";
import { describe, expectTypeOf, it } from "vitest";

// The package does not depend on Discord.js, so only these tests keep its
// input types compatible with it.
describe("discord.js inputs", () => {
  it("accepts component data", () => {
    expectTypeOf<ButtonComponentData>().toExtend<DisplayButton>();
    expectTypeOf<OverflowMenuComponentData>().toExtend<OverflowMenuInput>();
    expectTypeOf<OverflowMenuGroupData>().toExtend<OverflowMenuGroupInput>();
    expectTypeOf<MenuActionItemComponentData>().toExtend<MenuActionItemInput>();
    expectTypeOf<StringSelectMenuComponentData>().toExtend<SelectMenuInput>();
    expectTypeOf<UserSelectMenuComponentData>().toExtend<SelectMenuInput>();
    expectTypeOf<RoleSelectMenuComponentData>().toExtend<SelectMenuInput>();
    expectTypeOf<MentionableSelectMenuComponentData>().toExtend<SelectMenuInput>();
    expectTypeOf<ChannelSelectMenuComponentData>().toExtend<SelectMenuInput>();
    expectTypeOf<ActionRowData<MessageActionRowComponentData>>().toExtend<MessageActionRowInput>();
    expectTypeOf<ActionRowData<MessageActionRowComponentBuilder>>().toExtend<MessageActionRowInput>();
    expectTypeOf<TextDisplayComponentData>().toExtend<TextDisplayInput>();
    expectTypeOf<ThumbnailComponentData>().toExtend<ThumbnailInput>();
    expectTypeOf<MediaGalleryComponentData>().toExtend<MediaGalleryComponentInput>();
    expectTypeOf<MediaGalleryItemData>().toExtend<MediaGalleryItemInput>();
    expectTypeOf<FileComponentData>().toExtend<FileComponentInput>();
    expectTypeOf<SeparatorComponentData>().toExtend<SeparatorComponentInput>();
    expectTypeOf<SectionComponentData>().toExtend<SectionComponentInput>();
    expectTypeOf<SectionComponentData["accessory"]>().toExtend<SectionAccessoryValue>();
    expectTypeOf<CollapsibleComponentData>().toExtend<CollapsibleComponentInput>();
    expectTypeOf<CollapsibleItemData>().toExtend<CollapsibleItemInput>();
    expectTypeOf<ContainerComponentData>().toExtend<ContainerComponentInput>();
  });

  it("accepts builders", () => {
    expectTypeOf<ButtonBuilder>().toExtend<DisplayButton>();
    expectTypeOf<OverflowMenuBuilder>().toExtend<ButtonOrOverflowMenu>();
    expectTypeOf<OverflowMenuGroupBuilder>().toExtend<OverflowMenuGroupInput>();
    expectTypeOf<MenuActionItemBuilder>().toExtend<MenuActionItemInput>();
    expectTypeOf<StringSelectMenuBuilder>().toExtend<SelectMenuInput>();
    expectTypeOf<UserSelectMenuBuilder>().toExtend<SelectMenuInput>();
    expectTypeOf<RoleSelectMenuBuilder>().toExtend<SelectMenuInput>();
    expectTypeOf<MentionableSelectMenuBuilder>().toExtend<SelectMenuInput>();
    expectTypeOf<ChannelSelectMenuBuilder>().toExtend<SelectMenuInput>();
    expectTypeOf<ActionRowBuilder<MessageActionRowComponentBuilder>>().toExtend<MessageActionRowInput>();
    expectTypeOf<TextDisplayBuilder>().toExtend<TextDisplayInput>();
    expectTypeOf<ThumbnailBuilder>().toExtend<ThumbnailInput>();
    expectTypeOf<MediaGalleryBuilder>().toExtend<MediaGalleryComponentInput>();
    expectTypeOf<MediaGalleryItemBuilder>().toExtend<MediaGalleryItemInput>();
    expectTypeOf<FileBuilder>().toExtend<FileComponentInput>();
    expectTypeOf<SeparatorBuilder>().toExtend<SeparatorComponentInput>();
    expectTypeOf<SectionBuilder>().toExtend<SectionComponentInput>();
    expectTypeOf<CollapsibleBuilder>().toExtend<CollapsibleComponentInput>();
    expectTypeOf<CollapsibleItemBuilder>().toExtend<CollapsibleItemInput>();
    expectTypeOf<ContainerBuilder>().toExtend<ContainerComponentInput>();
  });

  it("accepts every top-level component of Discord.js in a message", () => {
    expectTypeOf<TopLevelComponentData>().toExtend<MessageV2Child>();
  });

  it("still refuses components in the wrong place", () => {
    expectTypeOf<ContainerBuilder>().not.toExtend<ContainerChild>();
    expectTypeOf<ButtonBuilder>().not.toExtend<ContainerChild>();
    expectTypeOf<ButtonBuilder>().not.toExtend<SelectMenuInput>();
  });
});
