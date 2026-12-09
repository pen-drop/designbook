import { mkdtempSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';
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
  it('names the option on bad JSON, and separates a read error', () => {
    expect(() => readJsonArg('{no', '--steps')).toThrow(/--steps is not valid JSON/);
    expect(() => readJsonArg('@/nope/none.json', '--need')).toThrow(/--need: cannot read/);
  });
});

describe('installOut', () => {
  afterEach(() => vi.restoreAllMocks());

  async function run(action: () => void, target?: string) {
    const dir = mkdtempSync(join(tmpdir(), 'out-'));
    const file = target ?? join(dir, 'o.txt');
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
    });
    expect(readFileSync(r.file, 'utf8')).toBe('before-exit\n');
  });

  it('falls back to stderr + stdout and exit code 1 when the file cannot be written', async () => {
    const err: string[] = [];
    vi.spyOn(process.stderr, 'write').mockImplementation(((s: string) => (err.push(s), true)) as never);
    const code = process.exitCode;
    const r = await run(() => process.stdout.write('keep-me\n'), '/nonexistent-dir-xyz/o.txt');
    expect(err.join('')).toContain('storybook-addon-designbook: cannot write --out /nonexistent-dir-xyz/o.txt');
    expect(r.echoed.join('')).toBe('keep-me\n');
    expect(process.exitCode).toBe(1);
    process.exitCode = code;
  });
});

describe('--out through a real process.exit', () => {
  // --experimental-strip-types needs Node >= 22.6; the Node 22 CI job covers this.
  const [major = 0, minor = 0] = process.versions.node.split('.').map(Number);
  it.skipIf(major < 22 || (major === 22 && minor < 6))('writes the file and prints only the path', () => {
    const dir = mkdtempSync(join(tmpdir(), 'exit-'));
    const script = join(dir, 'cli.ts');
    writeFileSync(
      script,
      `import { createRequire } from 'node:module';
const { Command } = createRequire(import.meta.url)(${JSON.stringify(createRequire(__filename).resolve('commander'))});
import { installOut } from '${join(__dirname, '..', 'io.ts')}';
const p = new Command();
installOut(p);
p.command('go').action(() => { console.log('payload'); process.exit(0); });
p.parseAsync(process.argv);
`,
    );
    const res = spawnSync(process.execPath, ['--experimental-strip-types', script, '--out', 'o.txt', 'go'], {
      cwd: dir,
      encoding: 'utf8',
    });
    expect(res.status).toBe(0);
    expect(res.stdout).toBe('o.txt\n');
    expect(readFileSync(join(dir, 'o.txt'), 'utf8')).toBe('payload\n');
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
