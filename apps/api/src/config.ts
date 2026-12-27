import 'dotenv/config';

export const config = {
  port: Number(process.env.PORT ?? 4000),
  mcpPort: Number(process.env.MCP_PORT ?? 4001),
  corsOrigins: [
    ...(process.env.CORS_ORIGIN ?? 'http://localhost:3000')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
    ...(process.env.RENDER_EXTERNAL_URL ? [process.env.RENDER_EXTERNAL_URL] : []),
  ],
  jwtSecret: process.env.JWT_SECRET ?? 'twiggy-genie-dev-secret-change-in-production',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN ?? '7d',
  confirmationTtlSeconds: Math.max(30, Number(process.env.CONFIRMATION_TTL_SECONDS ?? 300)),
  hoursMode: (process.env.RESTAURANT_HOURS_MODE === 'is_open_only' ? 'is_open_only' : 'strict') as
    | 'strict'
    | 'is_open_only',
  orderSimEnabled: (process.env.ORDER_SIM_ENABLED ?? 'true').toLowerCase() !== 'false',
  orderSimIntervalMs: Math.max(1000, Number(process.env.ORDER_SIM_INTERVAL_MS ?? 15000)),
  genieMode: (process.env.GENIE_MODE ?? 'auto') as 'auto' | 'llm' | 'local',
  openaiApiKey: process.env.OPENAI_API_KEY ?? '',
  openaiBaseUrl: process.env.OPENAI_BASE_URL ?? 'https://api.openai.com/v1',
  openaiModel: process.env.OPENAI_MODEL ?? 'gpt-4o-mini',
  mcpServerUrl: process.env.MCP_SERVER_URL ?? '',
};
