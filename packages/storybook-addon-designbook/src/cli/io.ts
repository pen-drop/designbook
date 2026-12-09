import { readFileSync, writeFileSync } from 'node:fs';
import { relative, resolve } from 'node:path';
import type { Command } from 'commander';

/** Parse a JSON option value: inline JSON, or `@<path>` read from a file (resolved against cwd). */
export function readJsonArg(value: string, option: string): unknown {
  let text = value;
  if (value.startsWith('@')) {
    try {
      text = readFileSync(resolve(value.slice(1)), 'utf8');
    } catch (err) {
      throw new Error(`${option}: cannot read ${value.slice(1)}: ${(err as Error).message}`);
    }
  }
  try {
    return JSON.parse(text);
  } catch (err) {
    throw new Error(`${option} is not valid JSON: ${(err as Error).message}`);
  }
}

/** Global `--out <file>`: buffer stdout, write it synchronously on exit, print only the path. */
export function installOut(program: Command): void {
  program.option('--out <file>', 'write stdout to <file> and print only its path');
  program.hook('preAction', () => {
    const file = program.opts<{ out?: string }>().out;
    if (!file) return;
    const chunks: string[] = [];
    const realWrite = process.stdout.write;
    process.stdout.write = ((chunk: string | Uint8Array) => {
      chunks.push(typeof chunk === 'string' ? chunk : Buffer.from(chunk).toString());
      return true;
    }) as typeof process.stdout.write;
    // 'exit' (not command end) so it also runs after the process.exit calls in `storybook *`.
    process.once('exit', () => {
      process.stdout.write = realWrite;
      const body = chunks.join('');
      try {
        writeFileSync(file, body);
        process.stdout.write(`${relative(process.cwd(), resolve(file))}\n`);
      } catch (err) {
        process.stderr.write(`storybook-addon-designbook: cannot write --out ${file}: ${(err as Error).message}\n`);
        process.stdout.write(body); // do not lose the output
        if (!process.exitCode) process.exitCode = 1;
      }
    });
  });
}
