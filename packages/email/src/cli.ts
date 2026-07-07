// Standalone entry point for the email ingest daemon.
//
// Reads a JSON config (path in $COMMONPLACE_EMAIL_CONFIG, or ./email.config.json)
// and the app password from $COMMONPLACE_EMAIL_PASSWORD, then runs the poll loop
// until SIGINT/SIGTERM. When the arm is folded into the engine, the engine's
// supervisor calls runDaemon() directly and this file is not needed.

import { promises as fs } from 'node:fs';
import { loadConfig } from './config.js';
import { runDaemon, fileIntoLibrary } from './daemon.js';

async function main(): Promise<void> {
  const configPath = process.env.COMMONPLACE_EMAIL_CONFIG ?? 'email.config.json';
  const raw = JSON.parse(await fs.readFile(configPath, 'utf8'));
  const config = loadConfig(raw);

  const libraryDir = process.env.COMMONPLACE_LIBRARY_DIR ?? raw.libraryDir;
  if (!libraryDir) throw new Error('set COMMONPLACE_LIBRARY_DIR or libraryDir in config');

  const controller = new AbortController();
  for (const sig of ['SIGINT', 'SIGTERM'] as const) {
    process.on(sig, () => controller.abort());
  }

  await runDaemon({
    config,
    writeNote: fileIntoLibrary(libraryDir),
    signal: controller.signal,
  });
}

main().catch((err) => {
  console.error('email ingest: fatal', err);
  process.exitCode = 1;
});
