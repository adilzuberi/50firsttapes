// Public surface of the email ingest arm.
export { cleanEmailHtml, htmlToMarkdown } from './clean.js';
export {
  buildNote,
  senderSlug,
  slugify,
  messageUrl,
  type ParsedEmail,
  type CommonplaceNote,
} from './note.js';
export {
  loadConfig,
  ConfigError,
  type EmailIngestConfig,
  type RawConfig,
} from './config.js';
export {
  clipOnce,
  parseMessage,
  imapSource,
  type MailSource,
  type FetchedMessage,
  type WriteNote,
  type ClipResult,
} from './imap.js';
export { runDaemon, fileIntoLibrary, type RunOptions } from './daemon.js';
