/**
 * Live video channels for the experimental OSINT tray.
 */
export const LIVE_CHANNELS = [
  { id: 'bloomberg', name: 'Bloomberg TV', type: 'youtube', channelId: 'UCIALMKvObZNtJ6AmdCLP7Lg', region: 'global' },
  { id: 'bbcnews', name: 'BBC News', type: 'youtube', channelId: 'UC16niRr50-MSBwiO3YDb3RA', region: 'europe', noEmbed: true },
  { id: 'skynews', name: 'Sky News', type: 'youtube', channelId: 'UCoMdktPbSTixAyNGwb-UYkQ', region: 'europe', noEmbed: true },
  { id: 'aljazeera', name: 'Al Jazeera English', type: 'youtube', channelId: 'UCNye-wNBqNL5ZzHSJj3l8Bg', region: 'mena' },
  { id: 'dw', name: 'DW News', type: 'youtube', channelId: 'UCknLrEdhRCp1aegoMqRaCZg', region: 'europe' },
  { id: 'france24', name: 'France 24', type: 'youtube', channelId: 'UCQfwfsi5VrQ8yKZ-UWmAEFg', region: 'europe' },
  { id: 'euronews', name: 'Euronews', type: 'youtube', channelId: 'UCpwvZwUam-URKVB67vgqclg', liveVideoId: 'ntmPIzlkcJk', region: 'europe' },
  { id: 'nhk', name: 'NHK World Japan', type: 'youtube', channelId: 'UCSPEjw8F2nQDtmUKPFNF7_A', region: 'asia' },
  { id: 'wion', name: 'WION', type: 'youtube', channelId: 'UC_gUM8rL-Lrg6O3adPW9K1g', liveVideoId: 'fOAL9ndDAuk', region: 'asia' },
  { id: 'cgtn', name: 'CGTN', type: 'youtube', channelId: 'UCgrNz-aDmcr2uuto8_DL2jg', region: 'asia' },
  { id: 'trtworld', name: 'TRT World', type: 'youtube', channelId: 'UC7fWeaHhqgM4Ry-RMpM2YYw', region: 'mena' },
  { id: 'cnbc', name: 'CNBC', type: 'youtube', channelId: 'UCvJJ_dzjViJCoLf5uKUTwoA', region: 'americas' },
  { id: 'cspan', name: 'C-SPAN', type: 'youtube', channelId: 'UCb--64Gl51jIEVE-GLDAVTg', region: 'americas' },
];

/** Only channels that allow embedded playback (excludes noEmbed). */
export const PLAYABLE_LIVE_CHANNELS = LIVE_CHANNELS.filter(
  (ch) => !ch.noEmbed && (ch.liveVideoId || ch.channelId)
);

export function getYouTubeEmbedUrl(channel) {
  if (!channel || channel.noEmbed) return null;
  if (channel.liveVideoId) {
    return `https://www.youtube.com/embed/${channel.liveVideoId}?autoplay=1`;
  }
  if (channel.channelId) {
    return `https://www.youtube.com/embed/live_stream?channel=${channel.channelId}&autoplay=1`;
  }
  return null;
}

export function getChannelLivePageUrl(channel) {
  if (!channel?.channelId) return null;
  return `https://www.youtube.com/channel/${channel.channelId}/live`;
}
