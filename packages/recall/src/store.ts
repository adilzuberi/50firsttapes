import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import type { Note } from "@50firsttapes/core";
import { contentHash } from "./hash.js";

/** One note's derived index row. Rebuilt from the file; never authoritative. */
export interface IndexRow {
  id: string;
  hash: string;
  title?: string;
  /** Lowercased token bag for lexical scoring. */
  tokens: string[];
  tags: string[];
  kind?: string;
  status?: string;
  /** Outbound link target ids (wikilinks and path links). */
  links: string[];
}

export interface RecallIndex {
  version: 1;
  rows: Record<string, IndexRow>;
}

/** The index lives under `.tapes/` — machinery the bundle walker already skips. */
const REL_PATH = ".tapes/recall/index.json";

export function indexPath(bundleRoot: string): string {
  return join(bundleRoot, REL_PATH);
}

/** Load the derived index, or an empty one — a missing index is never an error. */
export async function loadIndex(bundleRoot: string): Promise<RecallIndex> {
  try {
    const parsed = JSON.parse(await readFile(indexPath(bundleRoot), "utf8")) as RecallIndex;
    if (parsed.version === 1 && parsed.rows) return parsed;
  } catch {
    // missing, corrupt, or unreadable — a derived index is always rebuildable
  }
  return { version: 1, rows: {} };
}

export async function saveIndex(bundleRoot: string, index: RecallIndex): Promise<void> {
  const p = indexPath(bundleRoot);
  await mkdir(dirname(p), { recursive: true });
  await writeFile(p, JSON.stringify(index), "utf8");
}

const WORD = /[a-z0-9]+/g;

/** Lowercase, split to alphanumeric tokens, drop single chars. */
export function tokenize(text: string): string[] {
  return (text.toLowerCase().match(WORD) ?? []).filter((t) => t.length > 1);
}

/** Derive the index row for one note: hash, tokens, tags, kind, links. */
export function rowFromNote(note: Note): IndexRow {
  const fm = note.frontmatter;
  const tags = Array.isArray(fm.tags) ? (fm.tags as unknown[]).map((t) => String(t)) : [];
  const wikilinks = [...note.body.matchAll(/\[\[([^\]|#]+)/g)].map((m) => m[1].trim());
  const pathlinks = [...note.body.matchAll(/\]\(\/?([^)]+?)(?:\.md)?\)/g)].map((m) => m[1].trim());
  const title = typeof fm.title === "string" ? fm.title : undefined;
  return {
    id: note.id,
    hash: contentHash(`${note.body}${JSON.stringify(fm)}`),
    title,
    tokens: tokenize(`${title ?? ""} ${note.body}`),
    tags,
    kind: typeof fm.type === "string" ? fm.type : undefined,
    status: typeof fm.status === "string" ? fm.status : undefined,
    links: [...new Set([...wikilinks, ...pathlinks])],
  };
}

export interface ReindexReport {
  added: number;
  updated: number;
  unchanged: number;
  pruned: number;
}

/**
 * Incremental reindex: re-derive only notes whose content hash changed, and
 * prune rows whose note has gone. The index is a cache — cheap to rebuild and
 * safe to delete. This is what keeps a moving vault current without a full
 * re-embed each time. Mutates `index` in place; returns a change report.
 */
export function reindex(index: RecallIndex, notes: Note[]): ReindexReport {
  const report: ReindexReport = { added: 0, updated: 0, unchanged: 0, pruned: 0 };
  const seen = new Set<string>();
  for (const note of notes) {
    seen.add(note.id);
    const prev = index.rows[note.id];
    const next = rowFromNote(note);
    if (!prev) {
      index.rows[note.id] = next;
      report.added++;
    } else if (prev.hash !== next.hash) {
      index.rows[note.id] = next;
      report.updated++;
    } else {
      report.unchanged++;
    }
  }
  for (const id of Object.keys(index.rows)) {
    if (!seen.has(id)) {
      delete index.rows[id];
      report.pruned++;
    }
  }
  return report;
}
