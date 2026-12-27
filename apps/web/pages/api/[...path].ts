import type { IncomingMessage, ServerResponse } from 'node:http';
import { createApp } from '../../../../apps/api/dist/app.js';

const app = createApp();

export const config = {
  api: {
    bodyParser: false,
  },
};

export default function handler(req: IncomingMessage, res: ServerResponse) {
  const url = req.url ?? '/';
  if (url === '/api/mcp' || url.startsWith('/api/mcp?')) {
    req.url = url.replace('/api/mcp', '/mcp');
  }
  app(req, res);
}
