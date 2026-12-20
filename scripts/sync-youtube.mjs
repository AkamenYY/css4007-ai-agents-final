// Pull real public stats of my channel from the YouTube Data API into data/videos.json.
// The agent and its tools do not change: they keep reading data/videos.json.
// Usage: node scripts/sync-youtube.mjs
// Needs in .env: YOUTUBE_API_KEY=...  YOUTUBE_CHANNEL_ID=UC...
import fs from 'node:fs';

const API = 'https://www.googleapis.com/youtube/v3/';

async function youtube(path, params, apiKey, fetchImpl) {
  const url = API + path + '?' + new URLSearchParams({...params, key: apiKey});
  const res = await fetchImpl(url);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`YouTube API error ${res.status}: ${data?.error?.message ?? res.statusText}`);
  return data;
}

// Returns [{title, date, views, likes}] for the newest videos of the channel (max 50).
export async function fetchChannelVideos(apiKey, channelId, fetchImpl = fetch) {
  // 1. Every channel has an "uploads" playlist with all its videos.
  const channel = await youtube('channels', {part: 'contentDetails', id: channelId}, apiKey, fetchImpl);
  const uploads = channel.items?.[0]?.contentDetails?.relatedPlaylists?.uploads;
  if (!uploads) throw new Error('Channel not found: ' + channelId);

  // 2. The newest 50 video ids from that playlist.
  const list = await youtube('playlistItems', {part: 'contentDetails', playlistId: uploads, maxResults: '50'}, apiKey, fetchImpl);
  const ids = (list.items ?? []).map(i => i.contentDetails.videoId);
  if (ids.length === 0) return [];

  // 3. Title, date and statistics for those videos (one request for up to 50 ids).
  const videos = await youtube('videos', {part: 'snippet,statistics', id: ids.join(',')}, apiKey, fetchImpl);
  return (videos.items ?? []).map(v => ({
    title: v.snippet.title,
    date: v.snippet.publishedAt.slice(0, 10),
    views: Number(v.statistics.viewCount ?? 0),
    likes: Number(v.statistics.likeCount ?? 0), // 0 if likes are hidden
  }));
}

if (process.argv[1]?.endsWith('sync-youtube.mjs')) {
  try {
    process.loadEnvFile('.env');
  } catch (err) {
    if (err.code !== 'ENOENT') throw err;
  }
  const {YOUTUBE_API_KEY, YOUTUBE_CHANNEL_ID} = process.env;
  try {
    if (!YOUTUBE_API_KEY || !YOUTUBE_CHANNEL_ID) throw new Error('Set YOUTUBE_API_KEY and YOUTUBE_CHANNEL_ID in .env');
    const videos = await fetchChannelVideos(YOUTUBE_API_KEY, YOUTUBE_CHANNEL_ID);
    if (videos.length === 0) throw new Error('No videos found; data/videos.json was not changed');
    fs.writeFileSync('data/videos.json', '[\n' + videos.map(v => '  ' + JSON.stringify(v)).join(',\n') + '\n]\n');
    console.log(`Saved ${videos.length} real videos to data/videos.json`);
    const top = [...videos].sort((a, b) => b.views - a.views)[0];
    console.log(`Most viewed: "${top.title}" — ${top.views} views`);
  } catch (err) {
    console.error('Error: ' + err.message);
    process.exitCode = 1;
  }
}
