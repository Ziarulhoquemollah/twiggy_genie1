import cors from 'cors';
import express from 'express';
import rateLimit from 'express-rate-limit';
import helmet from 'helmet';
import { config } from './config.js';
import { prisma } from './db.js';
import { errorHandler } from './errors.js';
import { handleMcpRequest } from './mcp/httpHandler.js';
import { adminRouter } from './routes/admin.js';
import { authRouter } from './routes/auth.js';
import { cartRouter } from './routes/cart.js';
import { catalogRouter } from './routes/catalog.js';
import { evalRouter } from './routes/eval.js';
import { genieRouter } from './routes/genie.js';
import { groupRouter } from './routes/group.js';
import { ordersRouter } from './routes/orders.js';

export function createApp(options: { includeNotFound?: boolean } = {}) {
  const includeNotFound = options.includeNotFound ?? true;
  const app = express();

  app.set('trust proxy', 1);
  app.use(
    '/api',
    helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }),
  );
  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin) return callback(null, true);
        if (config.corsOrigins.includes('*') || config.corsOrigins.includes(origin)) {
          return callback(null, true);
        }
        // Allow localhost dev variations
        if (/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) {
          return callback(null, true);
        }
        return callback(new Error(`Origin ${origin} not allowed by CORS`));
      },
      credentials: true,
    }),
  );

  // Only parse JSON bodies for backend endpoints so Next.js routes stay untouched
  app.use('/api', express.json({ limit: '2mb' }));
  app.use('/mcp', express.json({ limit: '2mb' }));

  const limiter = rateLimit({
    windowMs: 60 * 1000,
    max: 600,
    standardHeaders: true,
    legacyHeaders: false,
  });
  app.use('/api/', limiter);

  // Health checks
  const healthHandler = async (_req: express.Request, res: express.Response) => {
    try {
      await prisma.$queryRaw`SELECT 1`;
      res.json({
        status: 'ok',
        service: 'twiggy-genie-api',
        database: 'connected',
        mcpEndpoint: '/mcp',
        timestamp: new Date().toISOString(),
      });
    } catch {
      res.status(503).json({
        status: 'degraded',
        database: 'disconnected',
      });
    }
  };
  app.get('/health', healthHandler);
  app.get('/api/health', healthHandler);

  // Mounted MCP Streamable HTTP Endpoint (M3)
  app.post('/mcp', handleMcpRequest);
  app.get('/mcp', handleMcpRequest);
  app.delete('/mcp', handleMcpRequest);

  // REST API Routes
  app.use('/api/auth', authRouter);
  app.use('/api/eval', evalRouter);
  app.use('/api', catalogRouter);
  app.use('/api/cart', cartRouter);
  app.use('/api/orders', ordersRouter);
  app.use('/api/genie', genieRouter);
  app.use('/api/admin', adminRouter);
  app.use('/api/group', groupRouter);

  if (includeNotFound) {
    // 404 handler (standalone API mode only)
    app.use((req, res) => {
      res.status(404).json({
        error: {
          code: 'NOT_FOUND',
          message: `Route ${req.method} ${req.path} not found.`,
        },
      });
    });
  }

  app.use(errorHandler);
  return app;
}
