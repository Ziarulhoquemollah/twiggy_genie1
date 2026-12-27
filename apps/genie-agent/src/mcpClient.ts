import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';

export interface ToolCallTrace {
  tool: string;
  args: Record<string, unknown>;
  result: unknown;
  isError: boolean;
  latencyMs: number;
}

/**
 * Connects to the Twiggy Genie MCP server over Streamable HTTP using the
 * authenticated user's Bearer token — ensuring the agent uses the exact same
 * MCP tools and guardrails as Claude, ChatGPT, Gemini, and Cursor.
 */
export class TwiggyMcpClient {
  private readonly mcpUrl: string;
  private readonly bearerToken: string;
  public readonly traces: ToolCallTrace[] = [];

  constructor(mcpUrl: string, bearerToken: string) {
    this.mcpUrl = mcpUrl;
    this.bearerToken = bearerToken;
  }

  async callTool<T = Record<string, unknown>>(
    name: string,
    args: Record<string, unknown> = {},
  ): Promise<{ data: T; isError: boolean; latencyMs: number }> {
    const start = Date.now();
    const transport = new StreamableHTTPClientTransport(new URL(this.mcpUrl), {
      requestInit: {
        headers: {
          Authorization: `Bearer ${this.bearerToken}`,
        },
      },
    });
    const client = new Client({ name: 'twiggy-genie-agent', version: '1.0.0' });

    try {
      await client.connect(transport);
      const response = await client.callTool({ name, arguments: args });
      const latencyMs = Date.now() - start;
      const isError = Boolean(response.isError);
      let parsed: unknown = response.structuredContent;

      if (!parsed && Array.isArray(response.content)) {
        const textBlock = response.content.find((c: { type: string }) => c.type === 'text') as
          | { type: 'text'; text: string }
          | undefined;
        if (textBlock?.text) {
          try {
            parsed = JSON.parse(textBlock.text);
          } catch {
            parsed = { raw: textBlock.text };
          }
        }
      }

      this.traces.push({
        tool: name,
        args,
        result: parsed,
        isError,
        latencyMs,
      });

      return { data: (parsed ?? {}) as T, isError, latencyMs };
    } finally {
      await client.close().catch(() => undefined);
      await transport.close().catch(() => undefined);
    }
  }
}
