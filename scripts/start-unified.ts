import 'dotenv/config';
import path from 'node:path';
import next from 'next';
import { createApp } from '../apps/api/dist/app.js';
import { prisma } from '../apps/api/dist/db.js';
import { startOrderSimulator, stopOrderSimulator } from '../apps/api/dist/simulator/orderSimulator.js';

const PORT = Number(process.env.UNIFIED_PORT ?? process.env.PORT ?? 3000);
const dev = process.env.NODE_ENV !== 'production';

// Point internal Genie MCP client to this unified single localhost origin
process.env.MCP_SERVER_URL = `http://127.0.0.1:${PORT}/mcp`;

async function main() {
  await prisma.$connect();

  const webDir = path.resolve(process.cwd(), 'apps/web');
  const nextApp = next({ dev, dir: webDir });
  const handle = nextApp.getRequestHandler();

  await nextApp.prepare();

  const app = createApp({ includeNotFound: false });

  // Hand every non-API / non-MCP / non-health route to Next.js
  app.all('*', (req, res) => {
    return handle(req, res);
  });

  const server = app.listen(PORT, () => {
    console.log('');
    console.log('====================================================');
    console.log(`  Twiggy Genie Unified Server READY`);
    console.log(`  Everything on ONE URL: http://localhost:${PORT}`);
    console.log('----------------------------------------------------');
    console.log(`  Web UI:     http://localhost:${PORT}`);
    console.log(`  REST API:   http://localhost:${PORT}/api`);
    console.log(`  MCP Server: http://localhost:${PORT}/mcp`);
    console.log(`  Health:     http://localhost:${PORT}/health`);
    console.log('====================================================');
    console.log('');
    startOrderSimulator();
  });

  const shutdown = async () => {
    console.log('Shutting down unified Twiggy Genie server...');
    stopOrderSimulator();
    server.close();
    await prisma.$disconnect();
    process.exit(0);
  };
  process.on('SIGINT', () => void shutdown());
  process.on('SIGTERM', () => void shutdown());
}

main().catch((err) => {
  console.error('Failed to start unified server:', err);
  process.exit(1);
});
