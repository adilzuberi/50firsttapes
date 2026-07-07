import { test } from 'node:test';
import assert from 'node:assert/strict';
import { clipOnce, parseMessage } from '../dist/index.js';

const RAW = Buffer.from(
  [
    'From: Ben Thompson <ben@stratechery.com>',
    'To: adil@adilzuberi.com',
    'Subject: The Weekly Dispatch',
    'Date: Tue, 07 Jul 2026 09:30:00 +0000',
    'Message-ID: <abc123@stratechery.com>',
    'Content-Type: text/html; charset=utf-8',
    '',
    '<p>Hello <b>world</b>.</p><img src="https://t/o.gif" width="1" height="1">',
  ].join('\r\n'),
);

test('parseMessage extracts sender, subject, date, message-id, body', async () => {
  const parsed = await parseMessage(RAW);
  assert.equal(parsed.subject, 'The Weekly Dispatch');
  assert.equal(parsed.fromName, 'Ben Thompson');
  assert.equal(parsed.fromEmail, 'ben@stratechery.com');
  assert.equal(parsed.messageId, '<abc123@stratechery.com>');
  assert.ok(parsed.html.includes('Hello'));
});

function fakeSource(messages) {
  const archived = [];
  return {
    archived,
    async fetchNew(sinceUid) {
      return messages.filter((m) => m.uid > sinceUid);
    },
    async archive(uid) {
      archived.push(uid);
    },
  };
}

test('clipOnce builds a note per new message and advances the high-water UID', async () => {
  const source = fakeSource([
    { uid: 10, source: RAW },
    { uid: 11, source: RAW },
  ]);
  const written = [];
  const result = await clipOnce(source, (n) => written.push(n), 0);

  assert.equal(result.clipped, 2);
  assert.equal(result.highestUid, 11);
  assert.equal(written.length, 2);
  assert.match(written[0].contents, /The Weekly Dispatch/);
  assert.deepEqual(source.archived, [10, 11]);
});

test('clipOnce is idempotent by UID — mail at or below the water line is skipped', async () => {
  const source = fakeSource([
    { uid: 5, source: RAW },
    { uid: 6, source: RAW },
    { uid: 7, source: RAW },
  ]);
  const written = [];
  const result = await clipOnce(source, (n) => written.push(n), 6);

  assert.equal(result.clipped, 1, 'only uid 7 is new');
  assert.equal(result.highestUid, 7);
  assert.equal(written.length, 1);
});
