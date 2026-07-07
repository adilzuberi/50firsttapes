# Email ingest — setup

The daemon watches one mailbox/label in your existing account and clips any mail
you file there into the vault. You keep using your normal mail client; you just
apply a label.

## 1. Make a "Clip to Vault" mailbox

- **Gmail:** create a label named `Clip to Vault`. Gmail exposes labels as IMAP
  folders, so the daemon can watch it directly. A filter (e.g. "from any of my
  newsletter senders → apply label") automates it, or apply the label by hand.
- **Outlook / Office 365:** create a folder named `Clip to Vault` and move mail
  into it (a rule can automate this).

## 2. Turn on IMAP

- **Gmail:** Settings ▸ Forwarding and POP/IMAP ▸ **Enable IMAP**.
- **Outlook:** IMAP is on by default for most accounts.

## 3. Create an app password (required with 2FA)

If two-factor authentication is on — and it should be — your normal password
will not work over IMAP. You need a one-purpose **app password**. We do **not**
use OAuth in v1.

- **Gmail:** Google Account ▸ Security ▸ **2-Step Verification** ▸ **App
  passwords** ▸ create one named "Commonplace". Copy the 16-character value.
  (Direct link: <https://myaccount.google.com/apppasswords>.)
- **Outlook / Microsoft:** account.microsoft.com ▸ Security ▸ **Advanced
  security options** ▸ **App passwords** ▸ **Create a new app password**.

Keep the app password out of any file in the vault. The daemon reads it from an
environment variable, never from the config JSON.

## 4. Configure

Copy `email.config.example.json` to `email.config.json` and fill it in:

```json
{
  "host": "imap.gmail.com",
  "port": 993,
  "secure": true,
  "user": "you@gmail.com",
  "mailbox": "Clip to Vault",
  "pollSeconds": 120,
  "archiveAfterClip": false,
  "seenFile": ".tapes/email/seen.json",
  "libraryDir": "/absolute/path/to/Vault/Library"
}
```

Common hosts:

| Provider | host | port |
| --- | --- | --- |
| Gmail | `imap.gmail.com` | 993 |
| Outlook / Office 365 | `outlook.office365.com` | 993 |
| Fastmail | `imap.fastmail.com` | 993 |

## 5. Run

```sh
export COMMONPLACE_EMAIL_PASSWORD='your-app-password'
export COMMONPLACE_LIBRARY_DIR='/absolute/path/to/Vault/Library'
node dist/cli.js
```

Or install it as a background service — see [`deploy/`](./deploy).

## Privacy — read this

The email body is stored **as plaintext Markdown** inside your vault. Anyone or
anything with read access to the vault can read the clipped mail. Nothing is
sent to any third-party server: the daemon connects your machine straight to
your mail provider over TLS and writes to local files. (This is why the spike
rejected the screen.garden approach — it would route your mail through someone
else's server.)

If your vault syncs to a remote (git, iCloud, Dropbox), your clipped mail syncs
with it. Clip accordingly.
