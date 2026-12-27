import 'dotenv/config';
import cors from 'cors';
import express from 'express';
import { config, handleMcpRequest } from '@twiggy/api';

const app = express();
app.use(cors({ origin: true, credentials: true }));
app.use(express.json({ limit: '2mb' }));

app.get('/health', (_req, res) => {
  res.json({ status: 'ok', service: 'twiggy-genie-mcp-server', transport: 'streamable-http' });
});

app.post('/mcp', handleMcpRequest);
app.get('/mcp', handleMcpRequest);
app.delete('/mcp', handleMcpRequest);

const port = config.mcpPort;
app.listen(port, () => {
  console.log(`Twiggy Genie standalone MCP server listening on http://localhost:${port}/mcp`);
});
