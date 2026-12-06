import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import path from 'node:path';

/** Absolute path to the Electron binary (the `electron` package exports it). */
export const electronPath = createRequire(import.meta.url)('electron') as string;

export const appDir = path.join(import.meta.dirname, '..', '..');

export interface RunResult {
  code: number | null;
  stdout: string;
  stderr: string;
  timedOut: boolean;
}

/** Launch the built app (out/) with `args`, killing it after `timeoutMs`. */
export function runApp(args: string[], timeoutMs: number): Promise<RunResult> {
  const env = { ...process.env };
  delete env.ELECTRON_RENDERER_URL;
  delete env.ELECTRON_RUN_AS_NODE;
  return new Promise((resolve) => {
    const child = spawn(electronPath, [appDir, ...args], { env, stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    let timedOut = false;
    child.stdout.on('data', (d: Buffer) => (stdout += d.toString()));
    child.stderr.on('data', (d: Buffer) => (stderr += d.toString()));
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill();
    }, timeoutMs);
    child.on('close', (code) => {
      clearTimeout(timer);
      resolve({ code, stdout, stderr, timedOut });
    });
  });
}

/** First stdout line starting with `prefix`, if any. */
export function findLine(stdout: string, prefix: string): string | null {
  return stdout.split(/\r?\n/).find((l) => l.startsWith(prefix)) ?? null;
}
