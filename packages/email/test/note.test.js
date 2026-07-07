import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildNote, senderSlug, slugify, messageUrl } from '../dist/index.js';

const base = {
  subject: 'The Weekly Dispatch',
  fromName: 'Ben Thompson',
  fromEmail: 'ben@stratechery.com',
  date: new Date('2026-07-07T09:30:00.000Z'),
  messageId: '<abc123@stratechery.com>',
  html: '<p>Hello world.</p>',
};

test('note carries the full card schema', () => {
  const { frontmatter } = buildNote(base);
  assert.equal(frontmatter.title, 'The Weekly Dispatch');
  assert.equal(frontmatter.from, 'Ben Thompson <ben@stratechery.com>');
  assert.equal(frontmatter.date, '2026-07-07T09:30:00.000Z');
  assert.equal(frontmatter.kind, 'email');
  assert.equal(frontmatter.source, 'email');
  assert.equal(frontmatter.type, 'source/email');
  assert.deepEqual(frontmatter.tags, ['sources/email', 'senders/ben-thompson']);
});

test('message_url deep-links back to the original mail', () => {
  const { frontmatter } = buildNote(base);
  assert.equal(frontmatter.message_url, 'message://%3Cabc123%40stratechery.com%3E');
});

test('missing subject falls back to (no subject)', () => {
  const note = buildNote({ ...base, subject: '   ' });
  assert.equal(note.frontmatter.title, '(no subject)');
  assert.match(note.filename, /-no-subject\.md$/);
});

test('body is clean markdown, no tracking pixel', () => {
  const note = buildNote({
    ...base,
    html: '<p>Line.</p><img src="https://t/o.gif" width="1" height="1">',
  });
  assert.match(note.contents, /Line\./);
  assert.ok(!note.contents.includes('o.gif'));
});

test('plain-text email is stored verbatim when there is no HTML', () => {
  const note = buildNote({ ...base, html: null, text: 'Just text.' });
  assert.match(note.contents, /Just text\./);
});

test('writes no AI-inferred fields — enrichment is a separate pass', () => {
  const { frontmatter } = buildNote(base);
  const keys = Object.keys(frontmatter);
  assert.ok(!keys.some((k) => k.startsWith('ai_')), 'no ai_* fields');
  assert.ok(!('summary' in frontmatter));
});

test('filename is date + sender + subject slug', () => {
  const note = buildNote(base);
  assert.equal(note.filename, '2026-07-07-ben-thompson-the-weekly-dispatch.md');
});

test('sender slug falls back to address local part, then unknown', () => {
  assert.equal(senderSlug({ fromName: '', fromEmail: 'news@foo.com' }), 'news');
  assert.equal(senderSlug({ fromName: '', fromEmail: '' }), 'unknown-sender');
});

test('slugify and messageUrl edge cases', () => {
  assert.equal(slugify('Héllo, World!'), 'hello-world');
  assert.equal(messageUrl(''), '');
  assert.equal(messageUrl('plain-id@host'), 'message://%3Cplain-id%40host%3E');
});

test('invalid date falls back to epoch, never throws', () => {
  const note = buildNote({ ...base, date: new Date('not a date') });
  assert.equal(note.frontmatter.date, '1970-01-01T00:00:00.000Z');
});
