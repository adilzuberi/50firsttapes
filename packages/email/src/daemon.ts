// The email ingest daemon loop.
//
// Long-running: poll the watch mailbox on an interval, clip new mail, persist
// the high-water UID so a restart never re-clips. Files land under the
// engine-owned Library/ tree via `writeNote`.
//
// NOTE FOR INTEGRATION: the Commonplace engine already owns a daemon bootstrap
// (launchd on macOS, systemd on Linux) for the folder watcher. This loop should
// be started by that same supervisor rather than a second bespoke one — see
// deploy/ for the plist/unit templates and README.md for how they slot in.

import { promises as fs } from 'node:fs';
import * as path from 'node:path';
import type { EmailIngestConfig } from './config.js';
import { imapSource, clipOnce, type WriteNote } from './imap.js';
import type { CommonplaceNote } from './note.js';

async function readSeenUid(seenFile: string): Promise<number> {
  try {
    const raw = await fs.readFile(seenFile, 'utf8');
    const data = JSON.parse(raw);
    return typeof data.highestUid === 'number' ? data.highestUid : 0;
  } catch {
    return 0; // no seen-file yet: start from the beginning of the mailbox
  }
}

async function writeSeenUid(seenFile: string, uid: number): Promise<void> {
  await fs.mkdir(path.dirname(seenFile), { recursive: true });
  await fs.writeFile(seenFile, JSON.stringify({ highestUid: uid }, null, 2));
}

/** Default note writer: drop the note into `libraryDir`, never overwriting. */
export function fileIntoLibrary(libraryDir: string): WriteNote {
  return async (note: CommonplaceNote) => {
    await fs.mkdir(libraryDir, { recursive: true });
    let target = path.join(libraryDir, note.filename);
    // Collision-safe: a second mail with the same slug gets a -2, -3 suffix.
    let n = 2;
    // eslint-disable-next-line no-constant-condition
    while (true) {
      try {
        await fs.writeFile(target, note.contents, { flag: 'wx' });
        return;
      } catch (err: unknown) {
        if ((err as NodeJS.ErrnoException).code !== 'EEXIST') throw err;
        const ext = path.extname(note.filename);
        const base = note.filename.slice(0, -ext.length);
        target = path.join(libraryDir, `${base}-${n}${ext}`);
        n++;
      }
    }
  };
}

export interface RunOptions {
  config: EmailIngestConfig;
  writeNote: WriteNote;
  /** Emit a structured log line. Defaults to console.log. */
  log?: (msg: string, extra?: Record<string, unknown>) => void;
  /** Set to stop the loop (tests, graceful shutdown). */
  signal?: AbortSignal;
}

const delay = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((resolve) => {
    const t = setTimeout(resolve, ms);
    signal?.addEventListener('abort', () => {
      clearTimeout(t);
      resolve();
    }, { once: true });
  });

/** Run the poll loop until aborted. */
export async function runDaemon(opts: RunOptions): Promise<void> {
  const { config, writeNote, signal } = opts;
  const log = opts.log ?? ((m, extra) => console.log(m, extra ?? ''));

  let seenUid = await readSeenUid(config.seenFile);
  log('email ingest: started', { mailbox: config.mailbox, sinceUid: seenUid });

  while (!signal?.aborted) {
    const source = imapSource(config);
    try {
      const result = await clipOnce(source, writeNote, seenUid);
      if (result.clipped > 0) {
        seenUid = result.highestUid;
        await writeSeenUid(config.seenFile, seenUid);
        log('email ingest: clipped', { count: result.clipped, highestUid: seenUid });
      }
    } catch (err) {
      log('email ingest: poll failed', { error: (err as Error).message });
    } finally {
      await source.close();
    }
    await delay(config.pollSeconds * 1000, signal);
  }

  log('email ingest: stopped', {});
}
