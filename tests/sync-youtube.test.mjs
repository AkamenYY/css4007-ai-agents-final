// Test for the YouTube sync script with a fake YouTube API (no Google key needed).
import test from 'node:test';
import assert from 'node:assert/strict';
import {fetchChannelVideos} from '../scripts/sync-youtube.mjs';

function fakeYouTube(responses) {
  const urls = [];
  const fetchImpl = async url => {
    urls.push(new URL(url));
    const r = responses[urls.length - 1];
    return {ok: r.status === undefined, status: r.status ?? 200, json: async () => r.body};
  };
  return {fetchImpl, urls};
}

test('fetchChannelVideos follows channel → uploads playlist → video stats', async () => {
  const {fetchImpl, urls} = fakeYouTube([
    {body: {items: [{contentDetails: {relatedPlaylists: {uploads: 'UU123'}}}]}},
    {body: {items: [{contentDetails: {videoId: 'a'}}, {contentDetails: {videoId: 'b'}}]}},
    {body: {items: [
      {snippet: {title: 'Baby Bosses', publishedAt: '2026-09-13T10:00:00Z'}, statistics: {viewCount: '13583977', likeCount: '200000'}},
      {snippet: {title: 'Hidden likes', publishedAt: '2026-09-18T10:00:00Z'}, statistics: {viewCount: '7713057'}},
    ]}},
  ]);
  const videos = await fetchChannelVideos('KEY', 'UCchannel', fetchImpl);

  assert.deepEqual(videos, [
    {title: 'Baby Bosses', date: '2026-09-13', views: 13583977, likes: 200000},
    {title: 'Hidden likes', date: '2026-09-18', views: 7713057, likes: 0},
  ]);
  assert.deepEqual(urls.map(u => u.pathname.split('/').pop()), ['channels', 'playlistItems', 'videos']);
  assert.equal(urls[1].searchParams.get('playlistId'), 'UU123');
  assert.equal(urls[2].searchParams.get('id'), 'a,b');
});

test('fetchChannelVideos gives clear errors for a bad key and an unknown channel', async () => {
  const bad = fakeYouTube([{status: 400, body: {error: {message: 'API key not valid.'}}}]);
  await assert.rejects(fetchChannelVideos('wrong', 'UCchannel', bad.fetchImpl), /YouTube API error 400: API key not valid/);
  const none = fakeYouTube([{body: {items: []}}]);
  await assert.rejects(fetchChannelVideos('KEY', 'UCnope', none.fetchImpl), /Channel not found/);
});
