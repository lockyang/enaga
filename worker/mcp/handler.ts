import type { Env } from '../types';
import { createUserDriveClient, type DriveClientFactory } from './driveBridge';
import {
  buildWwwAuthenticateHeader,
  handleMcpOptions,
  mcpJson,
  withMcpCorsHeaders,
} from './oauthMetadata';
import { verifyMcpBearerToken } from './oauthToken';
import {
  hasRequiredScope,
  MCP_DEFAULT_PROTOCOL_VERSION,
  MCP_SUPPORTED_PROTOCOL_VERSIONS,
  type JsonRpcRequest,
  type JsonRpcResponse,
  type McpAuthContext,
} from './oauthTypes';
import { executeMcpTool, readMcpResource } from './tools';
import { MCP_RESOURCES, MCP_TOOLS } from './toolSchemas';

const PROTOCOL_INSTRUCTIONS =
  'Enaga personal task manager backed by Google Drive. Start daily briefings with get_agenda (automatically infers user IANA timezone and returns overdue, dueToday, upcomingCount, inboxCount, and habit todayStatus). Tasks include listName and tagNames; list_tasks, update_task, and log_habit accept listName or habitName directly. create_task supports bilingual Chinese/English NLP quickAddText including solar and Chinese lunar dates/repeats (e.g. "明天下午3点交周报 !high #工作 ~Work", "每年农历五月初五 端午节筹备"). delete_task soft-deletes to Trash (restore=true recovers); complete_task on recurring tasks advances to nextTask.';

function negotiateProtocolVersion(request: Request, params?: Record<string, unknown>): string {
  const requested =
    (typeof params?.protocolVersion === 'string' ? params.protocolVersion.trim() : '') ||
    (request.headers.get('mcp-protocol-version')?.trim() ?? '');
  if ((MCP_SUPPORTED_PROTOCOL_VERSIONS as readonly string[]).includes(requested)) {
    return requested;
  }
  return MCP_DEFAULT_PROTOCOL_VERSION;
}

function jsonRpcError(
  id: string | number | null,
  code: number,
  message: string,
  data?: unknown,
): JsonRpcResponse {
  return {
    jsonrpc: '2.0',
    id,
    error: data !== undefined ? { code, message, data } : { code, message },
  };
}

function unauthorizedResponse(origin: string, reason: 'missing' | 'invalid'): Response {
  const wwwAuth =
    reason === 'missing'
      ? buildWwwAuthenticateHeader(origin)
      : buildWwwAuthenticateHeader(origin, {
          error: 'invalid_token',
          description: 'The access token is invalid, expired, or revoked',
        });
  return mcpJson(
    { error: 'unauthorized', error_description: 'Valid Bearer access token required' },
    401,
    { 'www-authenticate': wwwAuth },
  );
}

class InsufficientScopeError extends Error {
  readonly requiredScope: string;
  constructor(requiredScope: string) {
    super(`Insufficient scope: ${requiredScope} required`);
    this.requiredScope = requiredScope;
  }
}

async function handleToolsCall(
  id: string | number | null,
  params: Record<string, unknown>,
  request: Request,
  auth: McpAuthContext,
  env: Env,
  fetchImpl: typeof fetch,
  driveClientFactory: DriveClientFactory,
): Promise<JsonRpcResponse> {
  const toolName = typeof params.name === 'string' ? params.name.trim() : '';
  const toolDef = MCP_TOOLS.find((t) => t.name === toolName);
  if (!toolDef) {
    return jsonRpcError(id, -32602, `Unknown tool: ${toolName}`);
  }
  if (!hasRequiredScope(auth.scopes, toolDef.requiredScope)) {
    throw new InsufficientScopeError(toolDef.requiredScope);
  }
  const toolArgs =
    params.arguments && typeof params.arguments === 'object' && !Array.isArray(params.arguments)
      ? (params.arguments as Record<string, unknown>)
      : {};
  try {
    const result = await executeMcpTool(toolName, toolArgs, {
      auth,
      env,
      origin: new URL(request.url).origin,
      driveClient: driveClientFactory(auth, env, fetchImpl),
    });
    return {
      jsonrpc: '2.0',
      id,
      result: {
        content: [{ type: 'text', text: JSON.stringify(result, null, 2) }],
        structuredContent: result,
        isError: false,
      },
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return {
      jsonrpc: '2.0',
      id,
      result: { content: [{ type: 'text', text: message }], isError: true },
    };
  }
}

async function handleResourcesRead(
  id: string | number | null,
  params: Record<string, unknown>,
  request: Request,
  auth: McpAuthContext,
  env: Env,
  fetchImpl: typeof fetch,
  driveClientFactory: DriveClientFactory,
): Promise<JsonRpcResponse> {
  const uri = typeof params.uri === 'string' ? params.uri.trim() : '';
  if (!uri) {
    return jsonRpcError(id, -32602, 'Resource uri is required');
  }
  try {
    const text = await readMcpResource(uri, {
      auth,
      env,
      origin: new URL(request.url).origin,
      driveClient: driveClientFactory(auth, env, fetchImpl),
    });
    return {
      jsonrpc: '2.0',
      id,
      result: { contents: [{ uri, mimeType: 'application/json', text }] },
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return jsonRpcError(id, -32002, message);
  }
}

async function dispatchJsonRpcMessage(
  msg: JsonRpcRequest,
  request: Request,
  auth: McpAuthContext,
  env: Env,
  fetchImpl: typeof fetch,
  driveClientFactory: DriveClientFactory,
): Promise<JsonRpcResponse | null> {
  const id = msg.id ?? null;
  if (msg.id === undefined) {
    return null;
  }
  const params = msg.params ?? {};

  switch (msg.method) {
    case 'initialize':
      return {
        jsonrpc: '2.0',
        id,
        result: {
          protocolVersion: negotiateProtocolVersion(request, params),
          capabilities: {
            tools: { listChanged: false },
            resources: { subscribe: false, listChanged: false },
          },
          serverInfo: { name: 'enaga', version: '0.1.0' },
          instructions: PROTOCOL_INSTRUCTIONS,
        },
      };
    case 'ping':
      return { jsonrpc: '2.0', id, result: {} };
    case 'tools/list':
      return {
        jsonrpc: '2.0',
        id,
        result: { tools: MCP_TOOLS.map(({ requiredScope: _scope, ...tool }) => tool) },
      };
    case 'tools/call':
      return handleToolsCall(id, params, request, auth, env, fetchImpl, driveClientFactory);
    case 'resources/list':
      return { jsonrpc: '2.0', id, result: { resources: MCP_RESOURCES } };
    case 'resources/read':
      return handleResourcesRead(id, params, request, auth, env, fetchImpl, driveClientFactory);
    default:
      return jsonRpcError(id, -32601, `Method not found: ${msg.method}`);
  }
}

function isValidJsonRpcRequest(raw: unknown): raw is JsonRpcRequest {
  return (
    typeof raw === 'object' &&
    raw !== null &&
    !Array.isArray(raw) &&
    (raw as Record<string, unknown>).jsonrpc === '2.0' &&
    typeof (raw as Record<string, unknown>).method === 'string'
  );
}

async function handleBatchJsonRpc(
  items: readonly unknown[],
  request: Request,
  auth: McpAuthContext,
  env: Env,
  fetchImpl: typeof fetch,
  driveClientFactory: DriveClientFactory,
  responseHeaders: Record<string, string>,
): Promise<Response> {
  if (items.length === 0) {
    return mcpJson(jsonRpcError(null, -32600, 'Invalid Request'), 400, responseHeaders);
  }
  const responses: JsonRpcResponse[] = [];
  for (const item of items) {
    if (!isValidJsonRpcRequest(item)) {
      responses.push(jsonRpcError(null, -32600, 'Invalid Request'));
      continue;
    }
    try {
      const res = await dispatchJsonRpcMessage(
        item,
        request,
        auth,
        env,
        fetchImpl,
        driveClientFactory,
      );
      if (res !== null) responses.push(res);
    } catch (error) {
      if (error instanceof InsufficientScopeError) {
        responses.push(jsonRpcError(item.id ?? null, -32001, error.message));
      } else {
        throw error;
      }
    }
  }
  return responses.length === 0
    ? new Response(null, { status: 202, headers: withMcpCorsHeaders(new Headers(responseHeaders)) })
    : mcpJson(responses, 200, responseHeaders);
}

export async function handleMcpRequest(
  request: Request,
  env: Env,
  fetchImpl: typeof fetch = fetch,
  driveClientFactory: DriveClientFactory = createUserDriveClient,
): Promise<Response> {
  const method = request.method.toUpperCase();
  if (method === 'OPTIONS') return handleMcpOptions();
  if (method === 'GET') {
    return mcpJson({ error: 'method_not_allowed' }, 405, { allow: 'POST, DELETE, OPTIONS' });
  }

  const origin = new URL(request.url).origin;
  const verified = await verifyMcpBearerToken(request, env);
  if (!verified.ok) return unauthorizedResponse(origin, verified.reason);
  if (method === 'DELETE') {
    return new Response(null, { status: 204, headers: withMcpCorsHeaders(new Headers()) });
  }
  if (method !== 'POST') {
    return mcpJson({ error: 'method_not_allowed' }, 405, { allow: 'POST, DELETE, OPTIONS' });
  }

  let parsedBody: unknown;
  try {
    parsedBody = await request.json();
  } catch {
    return mcpJson(jsonRpcError(null, -32700, 'Parse error'), 400);
  }

  const protocolVersion = negotiateProtocolVersion(
    request,
    isValidJsonRpcRequest(parsedBody) ? parsedBody.params : undefined,
  );
  const responseHeaders = { 'mcp-protocol-version': protocolVersion };

  if (Array.isArray(parsedBody)) {
    return handleBatchJsonRpc(
      parsedBody,
      request,
      verified.auth,
      env,
      fetchImpl,
      driveClientFactory,
      responseHeaders,
    );
  }
  if (!isValidJsonRpcRequest(parsedBody)) {
    return mcpJson(jsonRpcError(null, -32600, 'Invalid Request'), 400, responseHeaders);
  }

  try {
    const res = await dispatchJsonRpcMessage(
      parsedBody,
      request,
      verified.auth,
      env,
      fetchImpl,
      driveClientFactory,
    );
    return res === null
      ? new Response(null, {
          status: 202,
          headers: withMcpCorsHeaders(new Headers(responseHeaders)),
        })
      : mcpJson(res, 200, responseHeaders);
  } catch (error) {
    if (error instanceof InsufficientScopeError) {
      return mcpJson({ error: 'insufficient_scope', error_description: error.message }, 403, {
        ...responseHeaders,
        'www-authenticate': buildWwwAuthenticateHeader(origin, {
          error: 'insufficient_scope',
          scope: error.requiredScope,
          description: error.message,
        }),
      });
    }
    throw error;
  }
}
