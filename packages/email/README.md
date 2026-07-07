# @50firsttapes/email — Commonplace email ingest arm

Clip labelled newsletters and important emails into the vault as Commonplace
notes. Two paths, per the HETZ-16 spike:

- **Path B (primary): IMAP polling daemon.** Watches a "Clip to Vault"
  label/folder; fetches, cleans, and files each new message automatically.
  `ImapFlow` + `mailparser` + `turndown`, all Node/JS — no native deps.
- **Path A (companion): macOS Share Action.** An AppleScript Quick Action for
  users who curate by hand. See [`macos/`](./macos).

Path C (screen.garden) was rejected: it would route mail through a third-party
server — wrong for a personal vault.

## Layout

```
src/
  clean.ts    HTML cleanup — strip tracking pixels / inline styles → Markdown (turndown)
  note.ts     buildNote() — parsed email → Commonplace note (schema + slug + deep link)
  config.ts   config shape, defaults, validation; app password from the environment
  imap.ts     MailSource (ImapFlow) + clipOnce() fetch→parse→write, idempotent by UID
  daemon.ts   poll loop, seen-UID high-water file, collision-safe note writer
  cli.ts      standalone entry point (engine supervisor calls runDaemon() directly)
  index.ts    public surface
test/         node:test suites — clean, note, imap, config
macos/        AppleScript Quick Action + install guide
deploy/       launchd plist + systemd unit templates
SETUP.md      app-password + IMAP + privacy guide (surface this in the plugin UI)
```

## Note schema

Matches the card exactly. This arm writes **only** deterministic, structural
front matter — no `ai_*` fields, no summary. AI enrichment (tags, highlights,
backlinks) is the engine's separate pass, kept out of this lane on purpose.

```yaml
---
title: "The Weekly Dispatch"
from: "Ben Thompson <ben@stratechery.com>"
date: "2026-07-07T09:30:00.000Z"
message_url: "message://%3Cabc123%40stratechery.com%3E"
kind: email
source: email
tags:
  - sources/email
  - senders/ben-thompson
type: source/email
---

# This Week
…clean Markdown body…
```

The `message_url` is a real Apple Mail deep link — `message://%3C<id>%3E` (the
Message-ID URL-encoded and wrapped in angle brackets) — so it opens the original
mail. The card's `message://<message-id>` was the simplified form.

## Build, test, run

From the repo root, as part of the pnpm workspace:

```sh
pnpm install                              # workspace deps
pnpm --filter @50firsttapes/email build   # tsc → dist/
pnpm --filter @50firsttapes/email test    # node --test — 22 tests, all green
```

Run the daemon:

```sh
export COMMONPLACE_EMAIL_PASSWORD='your-app-password'
export COMMONPLACE_LIBRARY_DIR='/path/to/Vault/Library'
node dist/cli.js
```

## Design notes

- **Once-only, rename-safe.** Clipping is idempotent by IMAP UID. A high-water
  UID is persisted to `seenFile`; a restart never re-clips, so a message is
  never duplicated. This is the email-side answer to Readwise's re-sync problem.
- **Transport isolated.** `clipOnce()` takes a `MailSource` interface, so the
  fetch→parse→note→write pipeline is tested end to end against a fake source
  with no live server (see `test/imap.test.js`).
- **Tracking-pixel strip is belt-and-braces.** Removed in the HTML pass (by
  size / `display:none`), and a second guard in Turndown drops any src-less
  `<img>` that slips through.
- **Secrets never touch the vault.** The app password is read from an env var,
  never the config JSON; `deploy/` templates source it from Keychain /
  EnvironmentFile.

## Acceptance criteria — status

| Criterion | Status |
| --- | --- |
| Daemon watches configured label; clips automatically | ✅ built (`daemon.ts`, `imap.ts`) — needs live IMAP verify |
| HTML → clean Markdown, no inline styles, no 1×1 pixels | ✅ built + unit-tested (`clean.ts`) |
| Note matches schema; `message_url` deep-links back | ✅ built + unit-tested (`note.ts`) |
| App-password setup documented/guided | ✅ `SETUP.md` — plugin UI should surface it |
| macOS Share Action produced + documented | ✅ `macos/` |
| Unit tests: fetch→convert→note, pixel strip, missing-subject | ✅ 22 tests green |
| All existing tests still pass | ✅ full suite green after fold-in (core 27, mcp 24, email 22) |
| Tester live-verifies label→note round trip | ➡️ Tester's gate |

## Integration status — folded in

This package is now part of the `50firsttapes` pnpm workspace. `package.json` and
`tsconfig.json` were reconciled to match the other packages (extend
`tsconfig.base.json`, `@50firsttapes/*` naming, `build`/`lint`/`test` scripts,
`files: ["dist"]`); the three new deps (`imapflow`, `mailparser`, `turndown`)
are in `pnpm-lock.yaml`; and an `email tests` step was added to
`.forgejo/workflows/ci.yml` next to the core and mcp steps. `pnpm -r build`,
`pnpm -r lint`, and the full test suite all pass — **core 27, mcp 24, email 22**.

Still open for the Tester and the engine owner:

- **Wire `writeNote` to the engine's Library filer.** The daemon ships with a
  default `fileIntoLibrary(dir)` writer (collision-safe, never overwrites). When
  the engine grows a shared Library-filing helper that also stamps the capture
  `id`, point `writeNote` at it so email notes land in the same `Library/` tree
  as every other arm. No such helper exists in this repo yet — the default
  writer is the honest interim.
- **Daemon supervision.** `deploy/` holds launchd + systemd templates for the
  tracer slice. If the engine gains its own supervisor (the folder-watcher
  daemon pattern — open question 1 from the card), start `runDaemon()` from that
  rather than a second bespoke unit. That pattern is not present in this repo
  today.
- **Live verify.** Label one email in Gmail/Outlook and confirm a note appears
  with correct front matter and a clean Markdown body — the Tester's gate.

Open questions 2 and 3 resolved during build: **HTML→Markdown is in scope for
v1** (done, via turndown); **app-password UX is guided via `SETUP.md`**, meant
to be surfaced in the plugin UI, with OAuth explicitly deferred past v1.
