import { createServer } from 'node:http';
import { config } from './config.js';
import { pool } from './db/pool.js';
import { createApp } from './app.js';
import { whatsappService } from './services/whatsapp.service.js';
import { scheduledMessagesService } from './services/scheduled-messages.service.js';

const app = createApp();
const server = createServer(app);

server.listen(config.PORT, () => {
  console.log(`RelayWA backend listening on http://localhost:${config.PORT}`);
  void whatsappService.restoreActiveSessions().then((count) => {
    console.log(`Restored ${count} WhatsApp session(s)`);
    scheduledMessagesService.start();
  });
});

async function shutdown(signal: string) {
  console.log(`${signal} received, shutting down`);
  scheduledMessagesService.stop();
  server.close(async () => {
    await pool.end();
    process.exit(0);
  });
}

process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));
