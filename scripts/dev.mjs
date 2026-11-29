import { execFileSync, spawn } from 'node:child_process';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const DEV_URL = 'http://127.0.0.1:5173';
const isWindows = process.platform === 'win32';

const viteCli = path.join(rootDir, 'node_modules', 'vite', 'bin', 'vite.js');
const electronCli = path.join(rootDir, 'node_modules', 'electron', 'cli.js');

function waitForServer(url, timeoutMs = 30000) {
  const start = Date.now();
  return new Promise((resolve, reject) => {
    const check = () => {
      const req = http.get(url, (res) => {
        res.resume();
        resolve();
      });
      req.on('error', () => {
        if (Date.now() - start > timeoutMs) {
          reject(new Error(`Timed out waiting for Vite at ${url}`));
          return;
        }
        setTimeout(check, 250);
      });
    };
    check();
  });
}

function killTree(proc) {
  if (!proc || proc.exitCode !== null || !proc.pid) return;
  if (isWindows) {
    try {
      execFileSync('taskkill', ['/PID', String(proc.pid), '/T', '/F'], {
        stdio: 'ignore',
      });
    } catch {
      // Process may have already exited
    }
  } else {
    try {
      proc.kill('SIGTERM');
    } catch {
      // Ignore
    }
  }
}

// Ignore stdin on child processes so Vite does not put the terminal into raw mode
// and swallow Ctrl+C on Windows.
const viteProc = spawn(process.execPath, [viteCli], {
  cwd: rootDir,
  stdio: ['ignore', 'inherit', 'inherit'],
});

let electronProc = null;
let shuttingDown = false;

function shutdown(code = 0) {
  if (shuttingDown) return;
  shuttingDown = true;
  killTree(electronProc);
  killTree(viteProc);
  process.exit(code);
}

viteProc.on('exit', (code) => {
  if (!shuttingDown) {
    shutdown(code ?? 1);
  }
});

process.on('SIGINT', () => shutdown(0));
process.on('SIGTERM', () => shutdown(0));
if (isWindows) {
  process.on('SIGBREAK', () => shutdown(0));
}

try {
  await waitForServer(DEV_URL);
  electronProc = spawn(process.execPath, [electronCli, '.', ...process.argv.slice(2)], {
    cwd: rootDir,
    stdio: ['ignore', 'inherit', 'inherit'],
    env: {
      ...process.env,
      VITE_DEV_SERVER_URL: DEV_URL,
    },
  });

  electronProc.on('exit', (code) => {
    shutdown(code ?? 0);
  });
} catch (err) {
  console.error(err);
  shutdown(1);
}
