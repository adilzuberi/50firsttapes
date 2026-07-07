# macOS Share Action — Clip to Commonplace

For users who prefer manual curation over the polling daemon. Pick messages in
Mail.app, run the Quick Action, and each is written to the vault as a
Commonplace note using the same schema the daemon writes.

## Install

1. Open **Automator** → **New Document** → **Quick Action**.
2. Set *Workflow receives no input in* **Mail.app**.
3. Add a **Run AppleScript** action.
4. Paste the contents of [`clip-email.applescript`](./clip-email.applescript).
5. Edit the `LIBRARY_DIR` property at the top to point at your vault's
   engine-owned `Library/` folder.
6. Save as **Clip to Commonplace**.

It then appears in **Mail ▸ Services** and in the right-click menu when a
message is selected. Optionally bind a keyboard shortcut in **System Settings ▸
Keyboard ▸ Keyboard Shortcuts ▸ Services**.

## What it captures

Same front matter as the daemon (`title`, `from`, `date`, `message_url`,
`kind`, `source`, `tags`, `type`) and the `message://` deep link back to the
original mail.

## Limits vs. the daemon

- **Body is plain text.** Mail's AppleScript `content` gives plain text, not
  HTML — so there is no HTML→Markdown pass here. Links keep their URLs but lose
  their anchor formatting. The daemon path (`ImapFlow` + `turndown`) produces
  richer Markdown. Use the daemon when body fidelity matters.
- **No tracking-pixel strip needed** — plain text has none.
- **Manual, not automatic.** Nothing happens until you invoke the action.

Both paths write the identical schema, so notes from either route enrich the
same way downstream.
