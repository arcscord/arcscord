export { ArcClient } from "./base/client/client.class";
export type {
  ArcClientLoggerOptions,
  ArcClientOptions,
  HandlersList,
  HandlersLoadReport,
  HandlersState,
  ManagersOptions,
  MessageOptions,
  WaitReadyOptions,
} from "./base/client/client.type";

export {
  AutocompleteContext,
} from "./base/command/autocomplete_context";
export type {
  AutocompleteHandler,
  AutocompleteHandlers,
  AutocompleteOptionName,
} from "./base/command/autocomplete_context";
export {
  commandContextsEnum,
  commandIntegrationTypesEnum,
  commandOptionTypesEnum,
} from "./base/command/command.enum";
export type {
  CommandExtras,
  CommandHandler,
  CommandRunResult,
  CommandRunReturn,
} from "./base/command/command.type";
export {
  BaseCommandContext,
  MessageCommandContext,
  SlashCommandContext,
  UserCommandContext,
} from "./base/command/command_context";
export type {
  CommandContext,
} from "./base/command/command_context";
export type {
  BaseCommandDefinition,
  Command,
  CommandContexts,
  CommandIntegrationType,
  FullCommandDefinition,
  PartialCommandDefinitionForMessage,
  PartialCommandDefinitionForSlash,
  PartialCommandDefinitionForUser,
  SlashCommandDefinition,
  SlashWithSubsCommandDefinition,
  SubCommandDefinition,
  SubCommandGroupDefinition,
} from "./base/command/command_definition.type";
export { createCommand, createCommandWithSubs, createSubCommand } from "./base/command/command_func";
export {
  CommandMiddleware,
} from "./base/command/command_middleware";
export type {
  CancelCommandMiddleware,
  CommandMiddlewareRun,
  FailedCommandMiddleware,
  NextCommandMiddleware,
} from "./base/command/command_middleware";
export type {
  AttachmentOption,
  Autocomplete,
  BaseIntegerOption,
  BaseNumberOption,
  BaseSlashOption,
  BaseStringOption,
  BooleanOption,
  ChannelOption,
  ChoiceNumber,
  ChoiceOptionNumber,
  ChoiceOptionString,
  ChoiceString,
  CommandOptionType,
  MentionableOption,
  NumberChoices,
  Option,
  OptionsList,
  RoleOption,
  StringChoices,
  UserOption,
} from "./base/command/option.type";

export {
  accessory,
  actionRow,
  collapsible,
  container,
  file,
  isMessageComponentValidationError,
  mediaGallery,
  menuActionItem,
  MessageComponentValidationError,
  overflowMenu,
  section,
  separator,
  text,
  thumbnail,
  v2Message,
  validateActionRow,
  validateButton,
  validateCollapsible,
  validateContainer,
  validateFile,
  validateMediaGallery,
  validateMediaGalleryItem,
  validateMenuActionItem,
  validateMessageComponent,
  validateOverflowMenu,
  validateSection,
  validateSelectMenu,
  validateSeparator,
  validateTextDisplay,
  validateThumbnail,
  validateV2Message,
} from "./base/components/display";
export type {
  ButtonActionRow,
  ButtonOrOverflowMenu,
  ButtonOrOverflowMenuList,
  CanonicalButtonComponentData,
  CanonicalCollapsibleChild,
  CanonicalCollapsibleComponentData,
  CanonicalCollapsibleItemData,
  CanonicalComponentData,
  CanonicalContainerChild,
  CanonicalContainerComponentData,
  CanonicalMessageComponent,
  CanonicalOverflowMenuComponentData,
  CanonicalSectionAccessory,
  CanonicalSectionComponentData,
  CollapsibleChild,
  CollapsibleComponentInput,
  CollapsibleItemInput,
  CollapsibleItemList,
  CollapsibleOptions,
  ContainerChild,
  ContainerComponentInput,
  ContainerOptions,
  DisplayButton,
  FileComponentInput,
  FileOptions,
  FlexibleMenuActionItemData,
  MediaGalleryComponentInput,
  MediaGalleryOptions,
  MenuActionItemInput,
  MenuActionItemOptions,
  MessageActionRow,
  MessageActionRowInput,
  MessageComponentInput,
  MessageComponentValidationDetails,
  MessageComponentValidationErrorOptions,
  MessageV2Child,
  MessageV2Component,
  MessageV2EditOptions,
  MessageV2EditReplyOptions,
  MessageV2EditValidationInput,
  MessageV2MigrationOptions,
  MessageV2MigrationReplyOptions,
  MessageV2MigrationValidationInput,
  MessageV2Options,
  MessageV2ReplyOptions,
  MessageV2ReplyValidationInput,
  MessageV2ResetFields,
  MessageV2ValidationInput,
  OverflowMenuActionRow,
  OverflowMenuGroupInput,
  OverflowMenuGroupList,
  OverflowMenuInput,
  OverflowMenuOptions,
  PremiumButtonComponentData,
  SectionAccessory,
  SectionAccessoryValue,
  SectionComponentInput,
  SectionInput,
  SectionOptions,
  SectionTextInput,
  SelectMenuActionRow,
  SelectMenuComponentData,
  SelectMenuInput,
  SeparatorComponentInput,
  SeparatorOptions,
  StringMenuActionItemStyle,
  StringThumbnailSize,
  TextDisplayInput,
  TextDisplayOptions,
  ThumbnailInput,
  ThumbnailOptions,
  TypedMenuActionItemInput,
} from "./base/components/display";
export type { ComponentRunResult, ComponentRunReturn } from "./base/components/interaction/component.type";
export {
  createButton,
  createModal,
  createSelectMenu,
  createTypedStringMenu,
} from "./base/components/interaction/component_handler.func";
export type {
  BaseComponentHandler,
  BaseMessageComponentHandler,
  BaseModalSubmitHandler,
  ButtonComponentHandler,
  ChannelSelectMenuComponentHandler,
  ComponentBuilderOptions,
  ComponentHandler,
  MentionableSelectMenuComponentHandler,
  ModalComponentBuilderOptions,
  ModalComponentHandler,
  RoleSelectMenuComponentHandler,
  RouteComponentHandle,
  SelectMenuComponentHandler,
  StringSelectMenuComponentHandler,
  UserSelectMenuComponentHandler,
} from "./base/components/interaction/component_handlers.type";
export {
  ComponentMiddleware,
} from "./base/components/interaction/component_middleware";
export type {
  CancelComponentMiddleware,
  ComponentMiddlewareRun,
  FailedComponentMiddleware,
  NextComponentMiddleware,
} from "./base/components/interaction/component_middleware";
export {
  BaseComponentContext,
  ButtonContext,
  ChannelSelectMenuContext,
  MentionableSelectMenuContext,
  MessageComponentContext,
  ModalContext,
  RoleSelectMenuContext,
  SelectMenuContext,
  StringSelectMenuContext,
  UserSelectMenuContext,
} from "./base/components/interaction/context";
export type {
  ComponentContext,
  MessageModalContext,
} from "./base/components/interaction/context";
export type {
  ComponentBuildArgs,
  ComponentRoute,
  ComponentRouteBuild,
  ComponentRouteParams,
  IdInitialiseFunction,
  RouteVariables,
  RouteVariablesObject,
} from "./base/components/interaction/route";
export { createComponentRoute } from "./base/components/interaction/route";
export {
  buildModal,
  modalChannelSelect,
  modalCheckbox,
  modalCheckboxGroup,
  modalFileUpload,
  modalLabel,
  modalMentionableSelect,
  modalRadioGroup,
  modalRoleSelect,
  modalStringSelect,
  modalTextInput,
  modalUserSelect,
} from "./base/components/modal";
export type {
  BuildModalOptions,
  DiscordModalTopLevelBuilder,
  LabeledFieldOptions,
  ModalGroupOverrides,
  ModalNativeSelectOverrides,
  ModalOptionOverride,
  ModalStringSelectOverrides,
  ModalTextInputOverrides,
  ModalTopLevelComponentInput,
} from "./base/components/modal/types";
export {
  button,
  channelSelectMenu,
  linkButton,
  mentionableSelectMenu,
  premiumButton,
  roleSelectMenu,
  stringSelectMenu,
  userSelectMenu,
} from "./base/components/shared/builders";
export {
  buttonColorEnum,
  buttonStyleEnum,
  buttonTypeEnum,
  componentHandlerTypeEnum,
  componentTypesEnum,
  separatorSpacingSizeEnum,
  textInputStyleEnum,
} from "./base/components/shared/component.enum";
export type {
  AnyMessageTopLevelComponentData,
  AnyModalComponentData,
  AnySelectMenuComponentData,
  BaseButton,
  BaseComponent,
  BaseSelectMenu,
  Button,
  ChannelSelectMenu,
  Checkbox,
  CheckboxGroup,
  ClickableButton,
  ComponentHandlerType,
  ComponentInContainer,
  ComponentInLabel,
  ComponentUsage,
  Container,
  File,
  FileUpload,
  Label,
  LabeledTextInput,
  LinkButton,
  MediaGallery,
  MentionableSelectMenu,
  MessageComponentType,
  MessageSelectMenu,
  MessageTopLevelComponent,
  ModalChannelSelectValue,
  ModalCheckboxGroupValue,
  ModalComponentType,
  ModalFieldDefinition,
  ModalFieldParseInput,
  ModalFields,
  ModalFieldValues,
  ModalFileUploadValue,
  ModalLabelOverrides,
  ModalMentionableSelectValue,
  ModalRadioGroupValue,
  ModalRoleSelectValue,
  ModalSelectableValue,
  ModalSelectMenu,
  ModalStringSelectValue,
  ModalTopLevelComponent,
  ModalUserSelectValue,
  PremiumButton,
  RadioGroup,
  RoleSelectMenu,
  Section,
  SelectMenu,
  SelectMenuComponentType,
  SelectMenuDefaultValue,
  SelectMenuDefaultValueType,
  SelectOptions,
  Separator,
  StringButtonColor,
  StringButtonStyle,
  StringComponentType,
  StringSelectMenu,
  StringSeparatorSpacingSize,
  TextDisplay,
  TextInput,
  TextInputStyle,
  Thumbnail,
  TypedSelectMenuOptionOverride,
  TypedSelectMenuOptionOverrides,
  TypedSelectMenuOptions,
  TypedTextInput,
  UserSelectMenu,
} from "./base/components/shared/component_definer.type";

export { createEvent } from "./base/event/event.func";
export type {
  AnyEventHandler,
  AnyLoadableEventHandler,
  AnySourceEventHandler,
  EventBeforeReadyMode,
  EventHandler,
  EventHandleResult,
  EventHandleReturn,
  EventHandlerOptions,
  SourceEventHandler,
} from "./base/event/event.type";
export { EventContext } from "./base/event/event_context";
export type { EventContextHandler } from "./base/event/event_context";
export { createEventSource, gatewayEvents } from "./base/event/event_source";
export type {
  EventMap,
  EventSource,
  EventSourceArgs,
  EventSourceEvent,
  EventSourceMap,
  GatewayEventSource,
} from "./base/event/event_source";

export { createExecutionControls } from "./base/manager/execution_handler";
export type {
  CancelledExecutionOutcome,
  CompletedExecutionOutcome,
  ExecutionControls,
  ExecutionHandler,
  ExecutionNext,
  ExecutionOutcome,
  ExecutionTiming,
} from "./base/manager/execution_handler";
export { BaseManager } from "./base/manager/manager.class";
export type {
  ContextInDm,
  ContextInGuild,
  ContextInGuildOrDm,
} from "./base/utils/context.type";
export {
  InteractionContext,
} from "./base/utils/interaction_context.class";
export {
  createLocalizationAdapter,
  createLocalizationDefinition,
  defaultLanguageMap,
  defaultLocaleDetector,
  defaultLocalizationReadyTimeout,
  isLocalizationDefinition,
  LocalizationService,
} from "./localization";
export type {
  CreateLocalizationAdapterOptions,
  LocaleDetectionContext,
  LocaleDetector,
  Localizable,
  LocalizationAdapter,
  LocalizationDefinition,
  LocalizationOptions,
  Localizations,
} from "./localization";
export {
  CommandManager,
  ComponentManager,
  defaultCommandExecutionHandler,
  defaultComponentExecutionHandler,
  defaultEventExecutionHandler,
  defaultSourceEventExecutionHandler,
  EventManager,
  LocaleManager,
  managerDiagnosticChannels,
} from "./manager";
export type {
  ApplicationCommandRegistration,
  CommandRegistrationCommandMode,
  CommandRegistrationConfig,
  CommandRegistrationScope,
  CommandRegistrationScopeConfig,
  CommandRegistrationUnusedMode,
  RequiredCommandRegistrationConfig,
  RequiredCommandRegistrationScopeConfig,
} from "./manager";
export type {
  BaseCommandExecutionInfos,
  CommandExecutionContext,
  CommandExecutionHandler,
  CommandExecutionOutcome,
  CommandManagerOptions,
  CommandResultHandler,
  CommandResultHandlerInfos,
} from "./manager/command/command_manager.type";
export type {
  BaseComponentExecutionInfos,
  ComponentExecutionContext,
  ComponentExecutionHandler,
  ComponentExecutionOutcome,
  ComponentList,
  ComponentManagerOptions,
  ComponentResultHandler,
  ComponentResultHandlerInfos,
} from "./manager/component/component_manager.type";
export type {
  CommandAutocompleteDiagnosticMessage,
  CommandDispatchDiagnosticMessage,
  CommandDispatchStage,
  CommandExecuteDiagnosticMessage,
  CommandLoadDiagnosticMessage,
  CommandRegisterDiagnosticMessage,
  CommandResolveDiagnosticMessage,
  ComponentDispatchDiagnosticMessage,
  ComponentDispatchStage,
  ComponentExecuteDiagnosticMessage,
  ComponentLoadDiagnosticMessage,
  ComponentUnloadDiagnosticMessage,
  DiagnosticBase,
  DiagnosticChannel,
  DiagnosticListener,
  DiagnosticOperationId,
  Ended,
  EventDispatchDiagnosticMessage,
  EventExecuteDiagnosticMessage,
  EventIntentDiagnosticMessage,
  EventLoadDiagnosticMessage,
  EventUnloadDiagnosticMessage,
  Failed,
  ManagerDiagnosticChannels,
  Started,
} from "./manager/diagnostics";

export type {
  AnyEventExecutionContext,
  AnySourceEventExecutionContext,
  BaseEventExecutionInfos,
  EventDispatcher,
  EventDispatchExecution,
  EventDispatchResult,
  EventExecutionContext,
  EventExecutionHandler,
  EventExecutionOutcome,
  EventIntentCheckAction,
  EventIntentCheckCoverage,
  EventIntentCheckIssue,
  EventIntentCheckIssueType,
  EventIntentCheckOptions,
  EventManagerOptions,
  EventResultHandler,
  EventResultHandlerInfos,
  SourceEventExecutionContext,
  SourceEventExecutionHandler,
} from "./manager/event/event_manager.type";
export type {
  EventIntentAlternatives,
  EventIntentCoverageTarget,
  EventIntentRequirement,
} from "./manager/event/intents_map";
export type {
  BaseLocaleManagerOptions,
  LangDetector,
  LocaleCallback,
  LocaleManagerOptions,
} from "./manager/locale/locale_manager.type";

export { channelTypeEnum } from "./utils/discord/type/channel.enum";
export type { ChannelType } from "./utils/discord/type/channel.type";
export { isDiscordLocale, supportedDiscordLocales } from "./utils/discord/type/locale.type";
export type { Locale, LocaleMap } from "./utils/discord/type/locale.type";
export { isGuildTextChannel } from "./utils/discord/utils/util.func";
export type { GuildTextFirstBasedChannel } from "./utils/discord/utils/util.type";

export {
  ArcClientReadyTimeoutError,
  ArcscordError,
  arcscordErrorCodes,
  executionDefect,
  executionFailure,
  executionSuccess,
  isArcscordError,
  LocalizationReadyTimeoutError,
  normalizeArcscordError,
  normalizeHandlerReturn,
} from "./utils/error";
export type {
  ArcscordErrorCode,
  ArcscordErrorMetadata,
  ArcscordErrorOptions,
  ExecutionDefect,
  ExecutionExit,
  ExecutionFailure,
  ExecutionSuccess,
  MessageComponentArcscordError,
} from "./utils/error";
export type {
  CommandDispatchDiagnostics,
  ComponentDispatchDiagnostics,
  DiagnosticLevel,
  DispatchErrorConfig,
  DispatchMessageContext,
  DispatchReplyFn,
} from "./utils/error/dispatch.type";
export type {
  DebugValues,
  DebugValueString,
} from "./utils/error/error.type";

export {
  ArcLogger,
  createErrorReport,
  createLogger,
  defaultLogger,
  renderErrorReport,
  renderJsonErrorReport,
} from "./utils/logger";
export type {
  DiagnosticLoggerOptions,
  ErrorReport,
  ErrorReportRenderOptions,
  LogFunc,
  LoggerConstructor,
  LoggerInterface,
  LoggerOptions,
  LogLevel,
  LogSink,
  SerializedError,
  StructuredLogRecord,
} from "./utils/logger";
export { logLevels } from "./utils/logger/logger.enum";
export type {
  PreReplyMode,
} from "./utils/type/pre_reply.type";
export type {
  MaybePromise,
  OptionalProperties,
} from "./utils/type/util.type";

export {
  anyToError,
  error,
  forceSafe,
  isResult,
  multiple,
  multipleParallel,
  ok,
} from "@arcscord/error";
export type {
  NonNullish,
  Result,
  ResultErr,
  ResultOk,
} from "@arcscord/error";
