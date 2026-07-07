// HTML cleanup for the email ingest arm.
//
// Two jobs: strip the junk that email HTML carries (tracking pixels, inline
// styles, script/style blocks) and turn the survivor into clean Markdown.
// Everything here is pure — no IMAP, no filesystem — so it is trivially
// testable and reusable by the macOS Share Action path too.

import TurndownService from 'turndown';

// A 1x1 image, a zero-size image, or a hidden image is a tracking pixel, not
// content. Match on the width/height attributes and on the common inline
// `display:none` / `visibility:hidden` styles.
const TRACKING_IMG = /<img\b[^>]*>/gi;
const SIZE_ATTR = /\b(width|height)\s*=\s*["']?\s*(\d+)\s*(?:px)?\s*["']?/gi;
const STYLE_BLOCK = /<style\b[^>]*>[\s\S]*?<\/style>/gi;
const SCRIPT_BLOCK = /<script\b[^>]*>[\s\S]*?<\/script>/gi;
const COMMENT_BLOCK = /<!--[\s\S]*?-->/g;
const INLINE_STYLE_ATTR = /\s+style\s*=\s*("[^"]*"|'[^']*')/gi;
const CLASS_ATTR = /\s+class\s*=\s*("[^"]*"|'[^']*')/gi;

function isTrackingPixel(imgTag: string): boolean {
  const dims: Record<string, number> = {};
  for (const m of imgTag.matchAll(SIZE_ATTR)) {
    dims[m[1].toLowerCase()] = Number(m[2]);
  }
  // A 1x1 (or smaller) box is a beacon. So is anything explicitly sized to 0.
  const width = dims.width;
  const height = dims.height;
  if ((width !== undefined && width <= 1) && (height !== undefined && height <= 1)) return true;
  if (width === 0 || height === 0) return true;

  const style = /style\s*=\s*("[^"]*"|'[^']*')/i.exec(imgTag)?.[1] ?? '';
  if (/display\s*:\s*none/i.test(style)) return true;
  if (/visibility\s*:\s*hidden/i.test(style)) return true;

  return false;
}

/**
 * Remove tracking pixels, script/style/comment blocks, and presentational
 * attributes (inline `style`, `class`) from an HTML email body. Returns HTML,
 * not Markdown — the conversion is a separate step so callers can inspect the
 * cleaned HTML if they need to.
 */
export function cleanEmailHtml(html: string): string {
  if (!html) return '';

  let out = html
    .replace(SCRIPT_BLOCK, '')
    .replace(STYLE_BLOCK, '')
    .replace(COMMENT_BLOCK, '');

  // Drop tracking-pixel <img> tags; keep real images.
  out = out.replace(TRACKING_IMG, (tag) => (isTrackingPixel(tag) ? '' : tag));

  // Strip presentational noise so Turndown does not carry it through.
  out = out.replace(INLINE_STYLE_ATTR, '').replace(CLASS_ATTR, '');

  return out;
}

let turndown: TurndownService | null = null;

function service(): TurndownService {
  if (turndown) return turndown;
  turndown = new TurndownService({
    headingStyle: 'atx',
    bulletListMarker: '-',
    codeBlockStyle: 'fenced',
    emDelimiter: '_',
  });
  // Newsletters wrap everything in tables; keep the text, drop the scaffold.
  turndown.addRule('stripTables', {
    filter: ['table', 'thead', 'tbody', 'tr', 'td', 'th'],
    replacement: (content) => content + '\n',
  });
  // Belt and braces: if a tracking pixel slipped past the HTML pass, Turndown
  // should not emit a Markdown image for a 1x1.
  turndown.addRule('dropEmptyImages', {
    filter: (node) =>
      node.nodeName === 'IMG' && !((node as HTMLImageElement).getAttribute('src') ?? '').trim(),
    replacement: () => '',
  });
  return turndown;
}

/**
 * Convert an HTML email body to clean Markdown. Cleans first, then converts.
 * Collapses the runs of blank lines Turndown leaves behind so the stored note
 * reads tidily.
 */
export function htmlToMarkdown(html: string): string {
  const cleaned = cleanEmailHtml(html);
  const md = service().turndown(cleaned);
  return md
    .replace(/\n{3,}/g, '\n\n')
    .replace(/[ \t]+$/gm, '')
    .trim();
}
