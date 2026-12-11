import { describe, it, expect } from 'vitest';
import { join } from 'node:path';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import {
  manifestPath,
  readManifest,
  hashContent,
  hashSource,
  recordGenerated,
  lookupGenerated,
} from '../generated-manifest.js';

const tmp = () => mkdtempSync(join(tmpdir(), 'gen-manifest-'));

describe('generated manifest', () => {
  it('hashes a unit independently of key order', () => {
    expect(hashSource({ a: 1, b: { c: 2, d: 3 } })).toBe(hashSource({ b: { d: 3, c: 2 }, a: 1 }));
    expect(hashSource({ a: 1 })).not.toBe(hashSource({ a: 2 }));
  });

  it('hashes content as sha256 hex', () => {
    expect(hashContent('x')).toBe('2d711642b726b04401627ca9fbac32f5c8530fb1903cc4db02258717921a4881');
  });

  it('reads a missing manifest as empty', () => {
    expect(readManifest(join(tmp(), 'nope'))).toEqual({});
  });

  it('reads an invalid manifest as empty', () => {
    const data = tmp();
    mkdirSync(join(data, 'sync'));
    writeFileSync(manifestPath(data), '{');
    expect(readManifest(data)).toEqual({});
  });

  it('records an entry keyed by the path relative to the manifest dir and looks it up', () => {
    const data = join(tmp(), 'designbook');
    const file = join(data, '..', 'plugin', 'fields', 'post-job.php');
    recordGenerated(data, file, 'fields-post-job', '<?php', { name: 'fields-post-job' });
    const raw = JSON.parse(readFileSync(manifestPath(data), 'utf8')) as Record<string, unknown>;
    expect(Object.keys(raw)).toEqual(['../../plugin/fields/post-job.php']);
    expect(lookupGenerated(data, file)).toEqual({
      unit: 'fields-post-job',
      content: hashContent('<?php'),
      source: hashSource({ name: 'fields-post-job' }),
    });
    expect(lookupGenerated(data, join(data, 'other.php'))).toBeUndefined();
  });
});
