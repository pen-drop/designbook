/**
 * Manifest of files Designbook generated: `<data>/sync/generated.json` maps each file
 * (path relative to the manifest dir) to the unit that produced it, a hash of the
 * written body and a hash of the unit definition. sync-to reads it to tell its own,
 * unmodified output (rewritable) from hand edits and foreign files.
 */
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { dump as dumpYaml } from 'js-yaml';

export interface GeneratedEntry {
  unit: string;
  content: string;
  source: string;
}

export const manifestPath = (dataDir: string): string => join(dataDir, 'sync', 'generated.json');

export function readManifest(dataDir: string): Record<string, GeneratedEntry> {
  try {
    const parsed: unknown = JSON.parse(readFileSync(manifestPath(dataDir), 'utf8'));
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, GeneratedEntry>)
      : {};
  } catch {
    return {};
  }
}

export const hashContent = (body: string | Buffer): string => createHash('sha256').update(body).digest('hex');

/** Key order must not matter: intake and plan params may serialize a unit differently. */
export const hashSource = (value: unknown): string => hashContent(dumpYaml(value, { sortKeys: true, lineWidth: -1 }));

const keyOf = (dataDir: string, absPath: string): string => relative(dirname(manifestPath(dataDir)), absPath);

export function recordGenerated(dataDir: string, absPath: string, unit: string, body: string, source: unknown): void {
  const manifest = readManifest(dataDir);
  manifest[keyOf(dataDir, absPath)] = { unit, content: hashContent(body), source: hashSource(source) };
  mkdirSync(dirname(manifestPath(dataDir)), { recursive: true });
  writeFileSync(manifestPath(dataDir), JSON.stringify(manifest, null, 2) + '\n');
}

export const lookupGenerated = (dataDir: string, absPath: string): GeneratedEntry | undefined =>
  readManifest(dataDir)[keyOf(dataDir, absPath)];
