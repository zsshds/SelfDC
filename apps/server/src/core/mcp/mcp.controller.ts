import { All, Controller, Logger, Req, Res } from '@nestjs/common';
import { FastifyReply, FastifyRequest } from 'fastify';
import { createMcpHandler } from '@modelcontextprotocol/server';
import { EnvironmentService } from '../../integrations/environment/environment.service';
import { McpAuthService } from './mcp-auth.service';
import { McpToolsService } from './mcp-tools.service';

@Controller('mcp')
export class McpController {
  private readonly logger = new Logger(McpController.name);

  constructor(
    private readonly mcpAuthService: McpAuthService,
    private readonly mcpToolsService: McpToolsService,
    private readonly environmentService: EnvironmentService,
  ) {}

  @All()
  async handle(@Req() req: FastifyRequest, @Res() reply: FastifyReply) {
    let principal;
    try {
      principal = await this.mcpAuthService.authenticate(req);
    } catch (error: any) {
      const status = error?.getStatus?.() ?? 401;
      if (status === 401) {
        reply.header('WWW-Authenticate', 'Bearer');
      }
      return reply.status(status).send({
        error: status === 401 ? 'invalid_token' : 'mcp_error',
        error_description: error?.message ?? 'MCP request rejected',
      });
    }

    const handler = createMcpHandler(
      () => this.mcpToolsService.buildServer(principal),
      { legacy: 'stateless' },
    );

    const headers = new Headers();
    for (const [key, value] of Object.entries(req.headers)) {
      if (value === undefined) continue;
      if (Array.isArray(value)) {
        for (const item of value) headers.append(key, item);
      } else {
        headers.set(key, String(value));
      }
    }

    const url = new URL(
      req.url,
      this.environmentService.getAppUrl() || 'http://localhost',
    );

    let response: Response;
    try {
      response = await handler.fetch(
        new Request(url.toString(), { method: req.method, headers }),
        {
          parsedBody: req.method === 'POST' ? req.body : undefined,
          authInfo: {
            token: 'api-key',
            clientId: principal.apiKeyId,
            scopes: principal.scopes,
          },
        },
      );
    } catch (error: any) {
      this.logger.error(`MCP request failed: ${error?.message ?? error}`);
      return reply.status(400).send({
        jsonrpc: '2.0',
        error: { code: -32700, message: 'Invalid MCP request' },
        id: null,
      });
    }

    reply.hijack();
    const raw = reply.raw;
    raw.statusCode = response.status;
    response.headers.forEach((value, key) => raw.setHeader(key, value));

    if (!response.body) {
      raw.end();
      return;
    }

    const reader = response.body.getReader();
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        raw.write(Buffer.from(value));
      }
    } finally {
      raw.end();
    }
  }
}
