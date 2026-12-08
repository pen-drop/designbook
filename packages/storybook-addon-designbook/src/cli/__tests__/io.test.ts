import { mkdtempSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Command } from 'commander';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { installOut, readJsonArg } from '../io.js';

describe('readJsonArg', () => {
  it('parses inline JSON', () => {
    expect(readJsonArg('{"a":1}', '--x')).toEqual({ a: 1 });
  });
  it('reads @path relative to cwd', () => {
    const dir = mkdtempSync(join(tmpdir(), 'io-'));
    writeFileSync(join(dir, 'x.json'), '[1,2]');
    const prev = process.cwd();
    process.chdir(dir);
    try {
      expect(readJsonArg('@x.json', '--x')).toEqual([1, 2]);
    } finally {
      process.chdir(prev);
    }
  });
  it('names the option on bad JSON or a missing file', () => {
    expect(() => readJsonArg('{no', '--steps')).toThrow(/--steps/);
    expect(() => readJsonArg('@/nope/none.json', '--need')).toThrow(/--need/);
  });
});

describe('installOut', () => {
  afterEach(() => vi.restoreAllMocks());

  async function run(action: () => void) {
    const dir = mkdtempSync(join(tmpdir(), 'out-'));
    const file = join(dir, 'o.txt');
    let exitHandler: (() => void) | undefined;
    vi.spyOn(process, 'once').mockImplementation(((ev: string, fn: () => void) => {
      if (ev === 'exit') exitHandler = fn;
      return process;
    }) as never);
    const echoed: string[] = [];
    vi.spyOn(process.stdout, 'write').mockImplementation(((s: string) => (echoed.push(s), true)) as never);
    const realWrite = process.stdout.write;
    const program = new Command().exitOverride();
    installOut(program);
    program.command('go').action(action);
    await program.parseAsync(['node', 'x', '--out', file, 'go']);
    const buffered = process.stdout.write === realWrite;
    exitHandler!();
    return { file, echoed, buffered };
  }

  it('buffers stdout of a normal command into the file and echoes the path', async () => {
    const r = await run(() => process.stdout.write('hello\n'));
    expect(r.buffered).toBe(false);
    expect(readFileSync(r.file, 'utf8')).toBe('hello\n');
    expect(r.echoed.join('')).not.toContain('hello');
    expect(r.echoed.join('')).toContain('o.txt');
  });

  it('survives a command that would process.exit (flush happens on exit)', async () => {
    const r = await run(() => {
      process.stdout.write('before-exit\n');
      process.exitCode = 1;
    });
    expect(readFileSync(r.file, 'utf8')).toBe('before-exit\n');
  });
});

describe('no tmpdir in CLI sources', () => {
  it('has no os.tmpdir / mkdtemp in non-test files', () => {
    const root = join(__dirname, '..', '..');
    const files = [join(root, 'cli.ts')];
    const walk = (d: string) => {
      for (const n of readdirSync(d)) {
        const p = join(d, n);
        if (statSync(p).isDirectory()) {
          if (n !== '__tests__') walk(p);
        } else if (p.endsWith('.ts')) files.push(p);
      }
    };
    walk(join(root, 'cli'));
    const bad = files.filter((f) => /os\.tmpdir|tmpdir\(|mkdtemp/.test(readFileSync(f, 'utf8')));
    expect(bad).toEqual([]);
  });
});
