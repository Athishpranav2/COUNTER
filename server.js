#!/usr/bin/env node
import { spawn, spawnSync } from 'node:child_process';
import { networkInterfaces } from 'node:os';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));

// The app needs Node 22.13 or newer for its built-in database. On an older Node,
// fetch a newer one with npx and carry on, so nobody has to upgrade to try this.
const [major, minor] = process.versions.node.split('.').map(Number);
if (major < 22 || (major === 22 && minor < 13)) {
  if (!process.env.COUNTER_RELAUNCHED) {
    console.log(`\n  This is Node ${process.versions.node}. Fetching a newer one just for this app (first time only)...`);
    const run = spawnSync('npx', ['-y', 'node@24', 'server.js'], {
      cwd: here, stdio: 'inherit', shell: process.platform === 'win32', env: { ...process.env, COUNTER_RELAUNCHED: '1' },
    });
    if (run.status === 0 || run.signal) process.exit(0);
  }
  console.error('\n  That did not work. Please install Node 24 from https://nodejs.org and try again.\n');
  process.exit(1);
}

// Node 22 prints a warning about its database module. It means nothing to someone running the app.
const warn = process.emitWarning;
process.emitWarning = (w, ...rest) => (/SQLite/.test(String(w)) ? undefined : warn.call(process, w, ...rest));

const { createApp } = await import('./lib/app.js');
const app = createApp({
  dbFile: process.env.DB_FILE || fileURLToPath(new URL('./var/counter.db', import.meta.url)),
  // The supplied data stops on 31 July 2026, so the demo opens on the next Monday.
  // Set TODAY=live to use the real calendar.
  today: process.env.TODAY || '2026-08-03',
  publicUrl: process.env.PUBLIC_URL,
});

let port = Number(process.env.PORT) || 3000;
const last = process.env.PORT ? port : port + 20; // a port you chose is respected, the default can move
app.on('error', (e) => {
  if (e.code === 'EADDRINUSE' && port < last) return app.listen(++port);
  console.error(e.code === 'EADDRINUSE' ? `Port ${port} is busy. Try another: PORT=3001 npm start` : e);
  process.exit(1);
});
app.on('listening', () => {
  const url = `http://localhost:${port}`;
  const lan = Object.values(networkInterfaces()).flat().find((n) => n.family === 'IPv4' && !n.internal);
  console.log(`\n  Counter is running.\n\n  BDM app       ${url}\n  Manager view  ${url}/manager`);
  if (lan) console.log(`  On a phone    http://${lan.address}:${port}  (same wifi)`);
  console.log('\n  Press Ctrl+C to stop.\n');
  if (process.stdout.isTTY && !process.env.NO_OPEN && !process.env.CI) {
    const [cmd, args] = { darwin: ['open', [url]], win32: ['cmd', ['/c', 'start', '', url]] }[process.platform] ?? ['xdg-open', [url]];
    spawn(cmd, args, { stdio: 'ignore', detached: true }).on('error', () => {}).unref();
  }
});
app.listen(port);
