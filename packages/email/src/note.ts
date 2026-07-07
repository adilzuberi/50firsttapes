// Build a Commonplace note from a parsed email.
//
// This arm writes only the deterministic, structural front matter defined in
// the card schema. It never writes AI-inferred fields: `ai_*` tags, summaries
// and backlinks are the enrichment engine's separate pass. Keeping the two
// apart is a Commonplace invariant, not a preference.

import { htmlToMarkdown } from './clean.js';

export interface ParsedEmail {
  /** Raw subject line; may be empty or missing. */
  subject?: string | null;
  /** Sender display name, e.g. "Ben Thompson". */
  fromName?: string | null;
  /** Sender address, e.g. "ben@stratechery.com". */
  fromEmail?: string | null;
  /** Date the mail was sent. */
  date?: Date | null;
  /** RFC 5322 Message-ID, with or without the surrounding angle brackets. */
  messageId?: string | null;
  /** HTML body, if the mail had one. */
  html?: string | null;
  /** Plain-text body, used when there is no HTML. */
  text?: string | null;
}

export interface CommonplaceNote {
  /** Suggested file name (no directory). The engine files it under Library/. */
  filename: string;
  /** The full note: front matter + blank line + Markdown body. */
  contents: string;
  /** Parsed front matter, exposed for tests and callers that want the fields. */
  frontmatter: Record<string, unknown>;
}

const FALLBACK_SUBJECT = '(no subject)';

function isoDate(date?: Date | null): string {
  if (date && !Number.isNaN(date.getTime())) return date.toISOString();
  return new Date(0).toISOString();
}

function dateStamp(iso: string): string {
  return iso.slice(0, 10); // YYYY-MM-DD
}

/** Lowercase, alphanumeric-and-hyphen slug. Empty input yields "". */
export function slugify(input: string): string {
  return input
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '') // drop combining diacritics, keep the base letter
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

/**
 * Derive a stable sender slug. Prefer the display name; fall back to the
 * address' local part; fall back to "unknown-sender".
 */
export function senderSlug(email: ParsedEmail): string {
  const fromName = (email.fromName ?? '').trim();
  if (fromName) {
    const s = slugify(fromName);
    if (s) return s;
  }
  const addr = (email.fromEmail ?? '').trim();
  if (addr) {
    const local = addr.split('@')[0] ?? '';
    const s = slugify(local);
    if (s) return s;
  }
  return 'unknown-sender';
}

/**
 * Apple Mail deep link for a Message-ID. Mail expects the ID wrapped in
 * angle brackets and URL-encoded: `message://%3C<id>%3E`. A missing ID yields
 * an empty string so the field can be omitted.
 */
export function messageUrl(messageId?: string | null): string {
  const id = (messageId ?? '').trim().replace(/^<|>$/g, '');
  if (!id) return '';
  return `message://%3C${encodeURIComponent(id)}%3E`;
}

/** Combine sender name and address into the `from:` field value. */
function fromField(email: ParsedEmail): string {
  const name = (email.fromName ?? '').trim();
  const addr = (email.fromEmail ?? '').trim();
  if (name && addr) return `${name} <${addr}>`;
  if (addr) return addr;
  if (name) return name;
  return 'unknown';
}

/** Quote a scalar for YAML, escaping any embedded double quotes. */
function yamlScalar(value: string): string {
  return `"${value.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
}

function renderFrontmatter(fm: Record<string, unknown>): string {
  const lines: string[] = ['---'];
  for (const [key, value] of Object.entries(fm)) {
    if (value === undefined || value === null || value === '') continue;
    if (Array.isArray(value)) {
      lines.push(`${key}:`);
      for (const item of value) lines.push(`  - ${item}`);
    } else {
      lines.push(`${key}: ${yamlScalar(String(value))}`);
    }
  }
  lines.push('---');
  return lines.join('\n');
}

/**
 * Turn a parsed email into a Commonplace note. Pure and deterministic: same
 * input, same output. HTML bodies are cleaned and converted to Markdown; a
 * plain-text-only mail is stored verbatim. A missing subject falls back to
 * "(no subject)".
 */
export function buildNote(email: ParsedEmail): CommonplaceNote {
  const subject = (email.subject ?? '').trim() || FALLBACK_SUBJECT;
  const iso = isoDate(email.date);
  const slug = senderSlug(email);
  const url = messageUrl(email.messageId);

  const body = email.html
    ? htmlToMarkdown(email.html)
    : (email.text ?? '').trim();

  const frontmatter: Record<string, unknown> = {
    title: subject,
    from: fromField(email),
    date: iso,
    message_url: url || undefined,
    kind: 'email',
    source: 'email',
    tags: ['sources/email', `senders/${slug}`],
    type: 'source/email',
  };

  const subjectSlug = slugify(subject) || 'no-subject';
  const filename = `${dateStamp(iso)}-${slug}-${subjectSlug}.md`;

  const contents = `${renderFrontmatter(frontmatter)}\n\n${body}\n`;

  return { filename, contents, frontmatter };
}
