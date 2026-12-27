import { createApp } from './app.js';
import { config } from './config.js';
import { prisma } from './db.js';
import { startOrderSimulator, stopOrderSimulator } from './simulator/orderSimulator.js';

export { createApp } from './app.js';
export { config } from './config.js';
export { handleMcpRequest } from './mcp/httpHandler.js';
export { createTwiggyMcpServer } from './mcp/serverFactory.js';

// Only listen when executed directly as server entry point
const isMain = process.argv[1]?.includes('index') ?? false;
if (isMain) {
  const app = createApp();
  const server = app.listen(config.port, () => {
    console.log(`Twiggy Genie API running at http://localhost:${config.port}`);
    console.log(`Twiggy Genie MCP (Streamable HTTP) at http://localhost:${config.port}/mcp`);
    startOrderSimulator();
  });

  const shutdown = async () => {
    console.log('Shutting down Twiggy Genie API...');
    stopOrderSimulator();
    server.close();
    await prisma.$disconnect();
    process.exit(0);
  };
  process.on('SIGINT', () => void shutdown());
  process.on('SIGTERM', () => void shutdown());
}
