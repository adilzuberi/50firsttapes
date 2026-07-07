// Configuration for the email ingest daemon.
//
// Secrets (the app password) are read from the environment, never from a file
// checked into the vault. The rest lives in a small JSON config the plugin UI
// writes.

export interface EmailIngestConfig {
  /** IMAP host, e.g. "imap.gmail.com" or "outlook.office365.com". */
  host: string;
  /** IMAP port. 993 for implicit TLS. */
  port: number;
  /** Use TLS. Almost always true. */
  secure: boolean;
  /** Full email address / IMAP username. */
  user: string;
  /**
   * App password. NOT stored here in practice — populated from
   * `process.env[passwordEnv]` at load time. Present on the type so the daemon
   * has one shape to consume.
   */
  password: string;
  /**
   * Mailbox / label the user files "clip to vault" mail into. Gmail exposes
   * labels as IMAP folders (e.g. "Clip to Vault"). Outlook uses folders.
   */
  mailbox: string;
  /** Poll interval in seconds. */
  pollSeconds: number;
  /**
   * After clipping, move the message out of the watch mailbox so it is not
   * clipped twice. When false, clipped UIDs are tracked in a seen-file instead.
   */
  archiveAfterClip: boolean;
  /** Where the daemon records the highest UID it has already clipped. */
  seenFile: string;
}

export interface RawConfig extends Partial<Omit<EmailIngestConfig, 'password'>> {
  /** Env var name that holds the app password. Defaults to COMMONPLACE_EMAIL_PASSWORD. */
  passwordEnv?: string;
}

const DEFAULTS: Omit<EmailIngestConfig, 'host' | 'user'> = {
  port: 993,
  secure: true,
  password: '',
  mailbox: 'Clip to Vault',
  pollSeconds: 120,
  archiveAfterClip: false,
  seenFile: '.tapes/email/seen.json',
};

export class ConfigError extends Error {}

/**
 * Merge a raw config object with defaults and the environment, and validate.
 * `env` is injectable for tests.
 */
export function loadConfig(
  raw: RawConfig,
  env: Record<string, string | undefined> = process.env,
): EmailIngestConfig {
  const passwordEnv = raw.passwordEnv ?? 'COMMONPLACE_EMAIL_PASSWORD';
  const password = env[passwordEnv] ?? '';

  const config: EmailIngestConfig = {
    ...DEFAULTS,
    ...raw,
    host: raw.host ?? '',
    user: raw.user ?? '',
    password,
  };

  if (!config.host) throw new ConfigError('email ingest: host is required');
  if (!config.user) throw new ConfigError('email ingest: user is required');
  if (!config.password) {
    throw new ConfigError(
      `email ingest: no app password found in $${passwordEnv} — see SETUP.md`,
    );
  }
  if (!Number.isFinite(config.pollSeconds) || config.pollSeconds < 5) {
    throw new ConfigError('email ingest: pollSeconds must be >= 5');
  }

  return config;
}
