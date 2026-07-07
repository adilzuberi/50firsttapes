// IMAP polling: fetch labelled mail, parse it, hand each one to buildNote.
//
// The transport (ImapFlow) is isolated behind the `MailSource` interface so the
// clip loop can be tested with a fake source — no live server needed. The pure
// note-building lives in note.ts; this file only orchestrates fetch → parse →
// write and the once-only bookkeeping.

import { ImapFlow } from 'imapflow';
import { simpleParser } from 'mailparser';
import type { EmailIngestConfig } from './config.js';
import { buildNote, type ParsedEmail, type CommonplaceNote } from './note.js';

export interface FetchedMessage {
  /** IMAP UID — monotonic within a mailbox; used for once-only tracking. */
  uid: number;
  /** Raw RFC 5322 source of the message. */
  source: Buffer;
}

/** Minimal transport surface the clip loop needs. ImapFlow satisfies it. */
export interface MailSource {
  /** UIDs in the watch mailbox above `sinceUid`, oldest first. */
  fetchNew(sinceUid: number): Promise<FetchedMessage[]>;
  /** Move a message out of the watch mailbox after it has been clipped. */
  archive?(uid: number): Promise<void>;
}

/** Callback that persists a built note. The engine owns where it lands. */
export type WriteNote = (note: CommonplaceNote) => Promise<void> | void;

/** Result of one clip pass, for logging and tests. */
export interface ClipResult {
  clipped: number;
  highestUid: number;
  skipped: number;
}

/** Parse a raw message into the shape buildNote wants. */
export async function parseMessage(source: Buffer): Promise<ParsedEmail> {
  const mail = await simpleParser(source);
  const from = mail.from?.value?.[0];
  return {
    subject: mail.subject ?? '',
    fromName: from?.name ?? '',
    fromEmail: from?.address ?? '',
    date: mail.date ?? null,
    messageId: mail.messageId ?? '',
    html: typeof mail.html === 'string' ? mail.html : null,
    text: mail.text ?? null,
  };
}

/**
 * Run one clip pass: fetch everything above `sinceUid`, build a note for each,
 * write it, and (optionally) archive the message. Returns the new high-water
 * UID so the caller can persist it. Idempotent by UID — a message already below
 * the water line is never clipped twice.
 */
export async function clipOnce(
  source: MailSource,
  writeNote: WriteNote,
  sinceUid: number,
): Promise<ClipResult> {
  const messages = await source.fetchNew(sinceUid);
  let clipped = 0;
  let skipped = 0;
  let highestUid = sinceUid;

  for (const msg of messages) {
    if (msg.uid <= sinceUid) {
      skipped++;
      continue;
    }
    const parsed = await parseMessage(msg.source);
    const note = buildNote(parsed);
    await writeNote(note);
    if (source.archive) await source.archive(msg.uid);
    clipped++;
    if (msg.uid > highestUid) highestUid = msg.uid;
  }

  return { clipped, highestUid, skipped };
}

/** ImapFlow-backed MailSource for the given config. */
export function imapSource(config: EmailIngestConfig): MailSource & { close(): Promise<void> } {
  const client = new ImapFlow({
    host: config.host,
    port: config.port,
    secure: config.secure,
    auth: { user: config.user, pass: config.password },
    logger: false,
  });

  let opened = false;
  async function ensureOpen(): Promise<void> {
    if (!opened) {
      await client.connect();
      await client.mailboxOpen(config.mailbox);
      opened = true;
    }
  }

  return {
    async fetchNew(sinceUid: number): Promise<FetchedMessage[]> {
      await ensureOpen();
      const out: FetchedMessage[] = [];
      // `uid > sinceUid` — only mail newer than the water line.
      const range = `${sinceUid + 1}:*`;
      for await (const msg of client.fetch(range, { uid: true, source: true }, { uid: true })) {
        if (msg.uid > sinceUid && msg.source) {
          out.push({ uid: msg.uid, source: msg.source as Buffer });
        }
      }
      out.sort((a, b) => a.uid - b.uid);
      return out;
    },
    archive: config.archiveAfterClip
      ? async (uid: number) => {
          await ensureOpen();
          // Gmail: moving to "[Gmail]/All Mail" removes the watch label.
          await client.messageMove(String(uid), 'Archive', { uid: true }).catch(() => {
            /* best effort; UID tracking still prevents re-clip */
          });
        }
      : undefined,
    async close(): Promise<void> {
      if (opened) await client.logout().catch(() => {});
      opened = false;
    },
  };
}
