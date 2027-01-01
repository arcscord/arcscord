/** Installations which make a command available. */
export const commandIntegrationTypes = {
  guildInstall: 0,
  userInstall: 1,
} as const;

/** Places where a command can be used. */
export const commandContexts = {
  guild: 0,
  botDm: 1,
  privateChannel: 2,
} as const;

export const commandOptionTypes = {
  string: 3,
  integer: 4,
  boolean: 5,
  user: 6,
  channel: 7,
  role: 8,
  mentionable: 9,
  number: 10,
  attachment: 11,
} as const;

/** Channel types accepted by a channel option. */
export const guildChannelTypes = {
  guildText: 0,
  guildVoice: 2,
  guildCategory: 4,
  guildAnnouncement: 5,
  announcementThread: 10,
  publicThread: 11,
  privateThread: 12,
  guildStageVoice: 13,
  guildDirectory: 14,
  guildForum: 15,
  guildMedia: 16,
} as const;
