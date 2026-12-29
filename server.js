import { networkInterfaces } from 'node:os';
import { fileURLToPath } from 'node:url';
import { createApp } from './lib/app.js';

const port = Number(process.env.PORT) || 3000;
const app = createApp({
  dbFile: process.env.DB_FILE || fileURLToPath(new URL('./var/counter.db', import.meta.url)),
  // The supplied data stops on 31 July 2026, so the demo opens on the next Monday.
  // Set TODAY=live to use the real calendar.
  today: process.env.TODAY || '2026-08-03',
  publicUrl: process.env.PUBLIC_URL,
});

app.on('error', (e) => {
  console.error(e.code === 'EADDRINUSE' ? `Port ${port} is busy. Try: PORT=3001 npm start` : e);
  process.exit(1);
});
app.listen(port, () => {
  const lan = Object.values(networkInterfaces()).flat().find((n) => n.family === 'IPv4' && !n.internal);
  console.log(`\n  BDM app       http://localhost:${port}`);
  console.log(`  Manager view  http://localhost:${port}/manager`);
  if (lan) console.log(`  On a phone    http://${lan.address}:${port}  (same wifi)`);
  console.log();
});
