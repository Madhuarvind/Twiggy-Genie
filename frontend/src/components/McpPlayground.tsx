import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Braces,
  Check,
  Clock,
  Code2,
  Copy,
  Download,
  Eye,
  EyeOff,
  Globe,
  KeyRound,
  Layers,
  Play,
  PlugZap,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Terminal,
  Trash2,
} from 'lucide-react';

interface McpToolSchema {
  name: string;
  description?: string;
  inputSchema?: {
    type?: string;
    properties?: Record<string, { type?: string; description?: string; default?: unknown; enum?: unknown[] }>;
    required?: string[];
    [key: string]: unknown;
  };
}

interface TranscriptEntry {
  id: number;
  timestamp: string;
  method: string;
  tool?: string;
  request_params: unknown;
  http_status: number | null;
  latency_ms: number | null;
  ok: boolean;
  response: unknown;
}

type ClientTab = 'claude' | 'cursor' | 'inspector' | 'curl';

const PROTOCOL_VERSION = '2025-03-26';
const TOKEN_PLACEHOLDER = '<YOUR_TWIGGY_GENIE_TOKEN>';

const TOOL_ORDER = [
  'search_restaurants',
  'get_menu',
  'add_to_cart',
  'view_cart',
  'preview_order',
  'place_order',
  'track_order',
  'cancel_order',
] as const;

const TOOL_PRESETS: Record<string, Record<string, unknown>> = {
  search_restaurants: { cuisine: 'South Indian', max_price: 350, limit: 5 },
  get_menu: { restaurant_id: 'R001', max_price: 400 },
  add_to_cart: { dish_id: 'D0001', quantity: 1 },
  view_cart: {},
  preview_order: {},
  place_order: { confirmation_id: 'conf_paste_here', high_value_confirmed: false },
  track_order: { order_id: 'ORD-XXXX' },
  cancel_order: { order_id: 'ORD-XXXX' },
};

const CLIENT_TABS: { id: ClientTab; label: string; hint: string }[] = [
  {
    id: 'claude',
    label: 'Claude Desktop',
    hint: 'Add to claude_desktop_config.json (uses mcp-remote bridge for Bearer-authenticated Streamable HTTP).',
  },
  {
    id: 'cursor',
    label: 'Cursor',
    hint: 'Add to .cursor/mcp.json in your workspace or global Cursor MCP settings.',
  },
  {
    id: 'inspector',
    label: 'MCP Inspector',
    hint: 'Launch the official MCP Inspector CLI against the live Streamable HTTP endpoint.',
  },
  {
    id: 'curl',
    label: 'curl',
    hint: 'Send a direct Streamable HTTP JSON-RPC tools/list request from any shell.',
  },
];

function redactToken(token: string): string {
  if (!token) return '<empty>';
  if (token.length <= 12) return '***REDACTED***';
  return `${token.slice(0, 6)}...${token.slice(-4)} (len=${token.length})`;
}

function scrubString(text: string, secret: string): string {
  let out = text;
  if (secret) {
    out = out.split(secret).join(redactToken(secret));
  }
  return out.replace(/eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g, (match) =>
    redactToken(match)
  );
}

function scrubSecrets(value: unknown, secret: string): unknown {
  if (typeof value === 'string') return scrubString(value, secret);
  if (Array.isArray(value)) return value.map((item) => scrubSecrets(item, secret));
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (k.toLowerCase() === 'authorization' && typeof v === 'string') {
        out[k] = 'Bearer ***REDACTED***';
      } else {
        out[k] = scrubSecrets(v, secret);
      }
    }
    return out;
  }
  return value;
}

function parseMcpBody(raw: string): { formatted: string; parsed: unknown } {
  const trimmed = raw.trim();
  if (!trimmed) return { formatted: '', parsed: null };

  const lines = trimmed.split('\n').map((l) => l.trim());
  const dataLines = lines
    .filter((l) => l.startsWith('data:'))
    .map((l) => l.slice(5).trim())
    .filter((candidate) => candidate && candidate !== '[DONE]');

  const jsonCandidate = dataLines.length > 0 ? dataLines[dataLines.length - 1] : trimmed;
  try {
    const parsed = JSON.parse(jsonCandidate) as unknown;
    return { formatted: JSON.stringify(parsed, null, 2), parsed };
  } catch {
    return { formatted: raw, parsed: raw };
  }
}

function extractToolsFromRpc(parsed: unknown): McpToolSchema[] {
  if (!parsed || typeof parsed !== 'object') return [];
  const result = (parsed as { result?: { tools?: unknown } }).result;
  if (!result || !Array.isArray(result.tools)) return [];
  const filtered = result.tools.filter(
    (item): item is McpToolSchema =>
      Boolean(item) && typeof item === 'object' && typeof (item as { name?: unknown }).name === 'string'
  );
  const rank = (name: string) => {
    const idx = (TOOL_ORDER as readonly string[]).indexOf(name);
    return idx === -1 ? TOOL_ORDER.length : idx;
  };
  return [...filtered].sort((a, b) => {
    const diff = rank(a.name) - rank(b.name);
    return diff !== 0 ? diff : a.name.localeCompare(b.name);
  });
}

function buildPresetForTool(name: string, schema?: McpToolSchema['inputSchema']): string {
  if (TOOL_PRESETS[name] !== undefined) {
    return JSON.stringify(TOOL_PRESETS[name], null, 2);
  }
  const properties = schema?.properties;
  if (!properties || typeof properties !== 'object') return '{}';
  const sample: Record<string, unknown> = {};
  for (const [key, prop] of Object.entries(properties)) {
    if (prop.default !== undefined) sample[key] = prop.default;
    else if (prop.type === 'integer' || prop.type === 'number') sample[key] = 0;
    else if (prop.type === 'boolean') sample[key] = false;
    else if (prop.type === 'array') sample[key] = [];
    else if (prop.type === 'object') sample[key] = {};
    else sample[key] = '';
  }
  return JSON.stringify(sample, null, 2);
}

function buildClientConfig(tab: ClientTab, endpointUrl: string, tokenValue: string): string {
  switch (tab) {
    case 'claude':
      return JSON.stringify(
        {
          mcpServers: {
            'twiggy-genie': {
              command: 'npx',
              args: [
                '-y',
                'mcp-remote',
                endpointUrl,
                '--header',
                `Authorization: Bearer ${tokenValue}`,
              ],
            },
          },
        },
        null,
        2
      );
    case 'cursor':
      return JSON.stringify(
        {
          mcpServers: {
            'twiggy-genie': {
              url: endpointUrl,
              headers: {
                Authorization: `Bearer ${tokenValue}`,
              },
            },
          },
        },
        null,
        2
      );
    case 'inspector':
      return [
        `npx @modelcontextprotocol/inspector \\`,
        `  --transport http \\`,
        `  --server-url "${endpointUrl}" \\`,
        `  --header "Authorization: Bearer ${tokenValue}"`,
      ].join('\n');
    case 'curl':
      return [
        `curl -sS -X POST "${endpointUrl}/" \\`,
        `  -H "Authorization: Bearer ${tokenValue}" \\`,
        `  -H "Accept: application/json, text/event-stream" \\`,
        `  -H "Content-Type: application/json" \\`,
        `  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list","params":{}}'`,
      ].join('\n');
  }
}

export const McpPlayground: React.FC<{ token: string; onCommerceChanged?: () => void }> = ({ token, onCommerceChanged }) => {
  const [selectedTool, setSelectedTool] = useState<string>('search_restaurants');
  const [argsText, setArgsText] = useState<string>(JSON.stringify(TOOL_PRESETS.search_restaurants, null, 2));
  const [responseText, setResponseText] = useState<string>('');
  const [lastMethod, setLastMethod] = useState<string | null>(null);
  const [lastError, setLastError] = useState<boolean>(false);
  const [httpStatus, setHttpStatus] = useState<number | null>(null);
  const [latencyMs, setLatencyMs] = useState<number | null>(null);
  const [initialized, setInitialized] = useState<boolean>(false);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [serverName, setServerName] = useState<string | null>(null);
  const [tools, setTools] = useState<McpToolSchema[]>([]);
  const [toolsLoading, setToolsLoading] = useState<boolean>(false);
  const [toolsError, setToolsError] = useState<string | null>(null);
  const [running, setRunning] = useState<boolean>(false);
  const [revealToken, setRevealToken] = useState<boolean>(false);
  const [includeTokenInConfig, setIncludeTokenInConfig] = useState<boolean>(false);
  const [activeClient, setActiveClient] = useState<ClientTab>('claude');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [transcript, setTranscript] = useState<TranscriptEntry[]>([]);
  const [studioBusy, setStudioBusy] = useState(false);
  const [studioError, setStudioError] = useState('');
  const [studioSteps, setStudioSteps] = useState<Array<{ label: string; ms: number; ok: boolean; result: unknown }>>([]);
  const [craving, setCraving] = useState('');
  const [studioBudget, setStudioBudget] = useState(300);
  const protocolRef = useRef(PROTOCOL_VERSION);

  const sessionIdRef = useRef<string | null>(null);
  const initializedRef = useRef<boolean>(false);
  const rpcCounterRef = useRef<number>(1);
  const mountedRef = useRef<boolean>(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const origin = typeof window !== 'undefined' ? window.location.origin : 'http://127.0.0.1:8000';
  const endpointUrl = `${origin}/mcp`;

  const flashCopied = (key: string) => {
    setCopiedKey(key);
    window.setTimeout(() => {
      if (mountedRef.current) setCopiedKey((prev) => (prev === key ? null : prev));
    }, 1800);
  };

  const copyText = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      flashCopied(key);
    } catch {
      setResponseText('Clipboard access denied by browser. Copy directly from the snippet block.');
      setLastError(true);
    }
  };

  const appendTranscript = useCallback(
    (entry: Omit<TranscriptEntry, 'id' | 'timestamp'>) => {
      if (!mountedRef.current) return;
      const safeEntry: TranscriptEntry = {
        ...entry,
        id: Date.now() + Math.floor(Math.random() * 1000),
        timestamp: new Date().toISOString(),
        request_params: scrubSecrets(entry.request_params, token),
        response: scrubSecrets(entry.response, token),
      };
      setTranscript((prev) => [...prev.slice(-49), safeEntry]);
    },
    [token]
  );

  const postMcp = useCallback(
    async (method: string, params: Record<string, unknown>, explicitSessionId?: string | null) => {
      const headers: Record<string, string> = {
        Authorization: `Bearer ${token}`,
        Accept: 'application/json, text/event-stream',
        'Content-Type': 'application/json',
      };
      if (method !== 'initialize') headers['MCP-Protocol-Version'] = protocolRef.current;
      const sid = explicitSessionId === null ? null : explicitSessionId ?? sessionIdRef.current;
      if (sid) headers['Mcp-Session-Id'] = sid;

      const id = rpcCounterRef.current++;
      const t0 = performance.now();
      const res = await fetch('/mcp/', {
        method: 'POST',
        headers,
        body: JSON.stringify({ jsonrpc: '2.0', ...(method.startsWith('notifications/') ? {} : { id }), method, params }),
      });
      const elapsed = Math.round(performance.now() - t0);
      const returnedSessionId = res.headers.get('mcp-session-id');
      if (returnedSessionId) {
        sessionIdRef.current = returnedSessionId;
        if (mountedRef.current) setSessionId(returnedSessionId);
      }
      const raw = await res.text();
      const { formatted, parsed } = parseMcpBody(raw);
      return { status: res.status, latency: elapsed, formatted, parsed, sessionId: returnedSessionId ?? sid };
    },
    [token]
  );

  const runInitialize = useCallback(
    async (silentIfChaining = false) => {
      const params = {
        protocolVersion: PROTOCOL_VERSION,
        capabilities: {},
        clientInfo: { name: 'twiggy-connect-center', version: '2.0' },
      };
      try {
        const out = await postMcp('initialize', params, null);
        const rpcErr =
          out.parsed && typeof out.parsed === 'object' && 'error' in (out.parsed as Record<string, unknown>);
        const version = (out.parsed as { result?: { protocolVersion?: string } })?.result?.protocolVersion;
        const ok = out.status === 200 && !rpcErr && typeof version === 'string';
        if (ok) {
          protocolRef.current = version;
          const notice = await postMcp('notifications/initialized', {}, out.sessionId);
          if (notice.status < 200 || notice.status >= 300) throw new Error(`Initialized notification failed (${notice.status})`);
          initializedRef.current = true;
          const info = (out.parsed as { result?: { serverInfo?: { name?: string } } })?.result?.serverInfo;
          if (mountedRef.current) {
            setInitialized(true);
            if (info?.name) setServerName(info.name);
          }
        }
        appendTranscript({
          method: 'initialize',
          request_params: params,
          http_status: out.status,
          latency_ms: out.latency,
          ok,
          response: out.parsed,
        });
        if (!silentIfChaining && mountedRef.current) {
          setHttpStatus(out.status);
          setLatencyMs(out.latency);
          setLastMethod('initialize');
          setLastError(!ok);
          setResponseText(out.formatted || `HTTP ${out.status}`);
        }
        return { ok, sessionId: out.sessionId };
      } catch (e) {
        const msg = (e as Error).message;
        appendTranscript({
          method: 'initialize',
          request_params: params,
          http_status: null,
          latency_ms: null,
          ok: false,
          response: { error: msg },
        });
        if (!silentIfChaining && mountedRef.current) {
          setHttpStatus(null);
          setLatencyMs(null);
          setLastMethod('initialize');
          setLastError(true);
          setResponseText(`Initialization error: ${msg}`);
        }
        return { ok: false, sessionId: null };
      }
    },
    [appendTranscript, postMcp]
  );

  const loadToolSchemas = useCallback(
    async (updateResponsePane = true) => {
      if (mountedRef.current) {
        setToolsLoading(true);
        setToolsError(null);
      }
      try {
        let activeSid = sessionIdRef.current;
        if (!initializedRef.current) {
          const initRes = await runInitialize(true);
          if (!initRes.ok) {
            if (mountedRef.current) {
              setToolsError('Initialize handshake failed; showing preset tool names.');
            }
            return;
          }
          activeSid = initRes.sessionId;
        }
        const out = await postMcp('tools/list', {}, activeSid);
        const listed = extractToolsFromRpc(out.parsed);
        const rpcErr =
          out.parsed && typeof out.parsed === 'object' && 'error' in (out.parsed as Record<string, unknown>);
        const ok = out.status === 200 && !rpcErr && listed.length > 0;

        appendTranscript({
          method: 'tools/list',
          request_params: {},
          http_status: out.status,
          latency_ms: out.latency,
          ok,
          response: {
            tool_count: listed.length,
            tools: listed.map((t) => t.name),
            ...(rpcErr ? { error: (out.parsed as { error?: unknown }).error } : {}),
          },
        });

        if (mountedRef.current) {
          if (listed.length > 0) setTools(listed);
          else setToolsError('Server returned no tool definitions.');

          if (updateResponsePane) {
            setHttpStatus(out.status);
            setLatencyMs(out.latency);
            setLastMethod('tools/list');
            setLastError(!ok);
            setResponseText(out.formatted || `HTTP ${out.status}`);
          }
        }
      } catch (e) {
        const msg = (e as Error).message;
        appendTranscript({
          method: 'tools/list',
          request_params: {},
          http_status: null,
          latency_ms: null,
          ok: false,
          response: { error: msg },
        });
        if (mountedRef.current) {
          setToolsError(`Failed to load live schemas: ${msg}`);
          if (updateResponsePane) {
            setLastMethod('tools/list');
            setLastError(true);
            setResponseText(`tools/list error: ${msg}`);
          }
        }
      } finally {
        if (mountedRef.current) setToolsLoading(false);
      }
    },
    [appendTranscript, postMcp, runInitialize]
  );

  // Auto-load live tool schemas on mount when a token is available.
  useEffect(() => {
    if (!token) return;
    initializedRef.current = false;
    sessionIdRef.current = null;
    setInitialized(false);
    setSessionId(null);
    void loadToolSchemas(true);
  }, [token, loadToolSchemas]);

  const handleInitializeClick = async () => {
    setRunning(true);
    try {
      await runInitialize(false);
    } finally {
      if (mountedRef.current) setRunning(false);
    }
  };

  const handleSelectTool = (name: string) => {
    setSelectedTool(name);
    const liveSchema = tools.find((t) => t.name === name)?.inputSchema;
    setArgsText(buildPresetForTool(name, liveSchema));
  };

  const handleFormatArgs = () => {
    try {
      const parsed = JSON.parse(argsText || '{}');
      setArgsText(JSON.stringify(parsed, null, 2));
    } catch (e) {
      setLastMethod('client/json');
      setLastError(true);
      setResponseText(`Invalid JSON arguments: ${(e as Error).message}`);
    }
  };

  const executeTool = async () => {
    if (running || studioBusy || toolsLoading) return;
    if (['place_order', 'cancel_order'].includes(selectedTool) && !window.confirm('Run this real order action with your account? Review the arguments and preview before proceeding.')) return;
    setRunning(true);
    let parsedArgs: Record<string, unknown>;
    try {
      parsedArgs = JSON.parse(argsText || '{}') as Record<string, unknown>;
    } catch (e) {
      setLastMethod(`tools/call:${selectedTool}`);
      setLastError(true);
      setResponseText(`Invalid JSON arguments: ${(e as Error).message}`);
      setRunning(false);
      return;
    }

    try {
      let activeSid = sessionIdRef.current;
      if (!initializedRef.current) {
        const initRes = await runInitialize(true);
        if (!initRes.ok) throw new Error('MCP initialization failed');
        activeSid = initRes.sessionId;
      }
      const rpcParams = { name: selectedTool, arguments: parsedArgs };
      const out = await postMcp('tools/call', rpcParams, activeSid);
      const parsedObj = out.parsed && typeof out.parsed === 'object' ? (out.parsed as Record<string, unknown>) : null;
      const rpcErr = Boolean(parsedObj && 'error' in parsedObj);
      const isToolErr = Boolean(
        parsedObj &&
          typeof parsedObj.result === 'object' &&
          parsedObj.result !== null &&
          (parsedObj.result as { isError?: boolean }).isError
      );
      const result = parsedObj?.result as { structuredContent?: unknown; content?: Array<{ type?: string; text?: string }> } | undefined;
      let payload = result?.structuredContent;
      if (payload === undefined && result?.content) {
        const entry = result.content.find(part => part.type === 'text');
        try { payload = entry?.text ? JSON.parse(entry.text) : undefined; } catch { /* Non-JSON response */ }
      }
      const businessError = Boolean(payload && typeof payload === 'object' && 'error' in payload);
      const ok = out.status === 200 && !!result && !rpcErr && !isToolErr && !businessError;
      if (ok && ['add_to_cart', 'place_order', 'cancel_order'].includes(selectedTool)) onCommerceChanged?.();

      appendTranscript({
        method: 'tools/call',
        tool: selectedTool,
        request_params: rpcParams,
        http_status: out.status,
        latency_ms: out.latency,
        ok,
        response: out.parsed,
      });

      if (mountedRef.current) {
        setHttpStatus(out.status);
        setLatencyMs(out.latency);
        setLastMethod(`tools/call:${selectedTool}`);
        setLastError(!ok);
        setResponseText(out.formatted || `HTTP ${out.status}`);
      }
    } catch (e) {
      const msg = (e as Error).message;
      appendTranscript({
        method: 'tools/call',
        tool: selectedTool,
        request_params: { name: selectedTool, arguments: parsedArgs },
        http_status: null,
        latency_ms: null,
        ok: false,
        response: { error: msg },
      });
      if (mountedRef.current) {
        setHttpStatus(null);
        setLatencyMs(null);
        setLastMethod(`tools/call:${selectedTool}`);
        setLastError(true);
        setResponseText(`Network error: ${msg}`);
      }
    } finally {
      if (mountedRef.current) setRunning(false);
    }
  };

  // This studio performs read-only discovery. Ordering still requires the explicit tool runner.
  const runStudio = async (action: 'resources' | 'profile' | 'catalogue' | 'prompts' | 'safe' | 'combo' | 'workflow') => {
    if (studioBusy || running || toolsLoading) return;
    setStudioBusy(true);
    setStudioError('');
    setStudioSteps([]);
    const call = async (label: string, method: string, params: Record<string, unknown> = {}) => {
      const out = await postMcp(method, params);
      const rpc = out.parsed as { error?: unknown; result?: Record<string, unknown> } | null;
      const result = rpc?.result;
      let payload: unknown = result?.structuredContent ?? result;
      if (method === 'tools/call' && !result?.structuredContent && Array.isArray(result?.content)) {
        const entry = result.content.find((part: { type?: string; text?: string }) => part.type === 'text');
        if (entry?.text) {
          try { payload = JSON.parse(entry.text); } catch { payload = result; }
        }
      }
      const businessError = payload && typeof payload === 'object' && 'error' in payload;
      const ok = out.status === 200 && !!result && !rpc?.error && !result.isError && !businessError;
      appendTranscript({ method, request_params: params, http_status: out.status, latency_ms: out.latency, ok, response: out.parsed });
      setStudioSteps(prev => [...prev, { label, ms: out.latency, ok, result: scrubSecrets(payload ?? rpc ?? out.formatted, token) }]);
      if (!ok) throw new Error(label + ' failed. Inspect the response below.');
      return payload as Record<string, unknown>;
    };
    try {
      if (!initializedRef.current) {
        const init = await runInitialize(true);
        if (!init.ok) throw new Error('MCP initialization failed');
      }
      if (action === 'resources') await call('Discover resources', 'resources/list');
      if (action === 'profile') await call('Read my profile', 'resources/read', { uri: 'twiggy://profile' });
      if (action === 'catalogue') await call('Read catalogue summary', 'resources/read', { uri: 'twiggy://catalogue/summary' });
      if (action === 'prompts') await call('Discover prompts', 'prompts/list');
      if (action === 'safe') await call('Safe meal prompt', 'prompts/get', { name: 'order_safe_meal', arguments: { craving: craving.trim() || 'a filling meal', max_budget: String(studioBudget) } });
      if (action === 'combo') await call('Budget combo prompt', 'prompts/get', { name: 'plan_budget_combo', arguments: { budget: String(studioBudget), max_eta: '30' } });
      if (action === 'workflow') {
        await call('01 · Discover tools', 'tools/list');
        await call('02 · Read dietary context', 'resources/read', { uri: 'twiggy://profile' });
        const search = await call('03 · Find open restaurants', 'tools/call', { name: 'search_restaurants', arguments: { ...(craving.trim() ? { query: craving.trim() } : {}), max_price: studioBudget, max_eta: 45, open_only: true, limit: 5 } });
        const restaurants = search.restaurants as Array<{ id: string; name: string }> | undefined;
        if (!restaurants?.length) {
          setStudioError('No eligible restaurants found. Try another craving or budget; no cart changes were made.');
          return;
        }
        await call('04 · Inspect filtered menu', 'tools/call', { name: 'get_menu', arguments: { restaurant_id: restaurants[0].id, max_price: studioBudget } });
        await call('05 · Inspect existing cart', 'tools/call', { name: 'view_cart', arguments: {} });
      }
    } catch (e) {
      setStudioError(e instanceof Error ? e.message : String(e));
    } finally {
      setStudioBusy(false);
    }
  };

  const handleDownloadTranscript = () => {
    const payload = {
      exported_at: new Date().toISOString(),
      client: 'twiggy-genie-mcp-connect-center',
      endpoint: endpointUrl,
      protocol_version: PROTOCOL_VERSION,
      server_name: serverName,
      initialized,
      session_id_present: Boolean(sessionId),
      token_redacted: redactToken(token),
      live_schema_count: tools.length,
      tools_loaded: tools.map((t) => t.name),
      total_calls: transcript.length,
      passed_calls: transcript.filter((t) => t.ok).length,
      calls: transcript,
    };
    const safeJson = scrubString(JSON.stringify(payload, null, 2), token);
    const blob = new Blob([safeJson], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `twiggy-mcp-transcript-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const displayedTools = useMemo(() => {
    if (tools.length > 0) return tools;
    return TOOL_ORDER.map((name) => ({ name } as McpToolSchema));
  }, [tools]);

  const activeToolSchema = useMemo(
    () => tools.find((t) => t.name === selectedTool) ?? null,
    [tools, selectedTool]
  );

  const clientConfigText = useMemo(
    () => buildClientConfig(activeClient, endpointUrl, includeTokenInConfig ? token : TOKEN_PLACEHOLDER),
    [activeClient, endpointUrl, includeTokenInConfig, token]
  );

  const activeTabMeta = CLIENT_TABS.find((t) => t.id === activeClient)!;
  const requiredFields = activeToolSchema?.inputSchema?.required ?? [];
  const hasLiveSchemas = tools.length > 0;

  return (
    <div className="h-full overflow-y-auto bg-[#FFF8F1] p-4 sm:p-6 space-y-5">
      {/* Header Banner */}
      <section className="rounded-2xl border border-[#f2d5b8] bg-gradient-to-br from-[#FFF8F1] via-[#FEF0E1] to-[#FDE3C7] p-5 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1.5 min-w-0">
            <div className="inline-flex items-center gap-1.5 rounded-full bg-white/85 border border-[#f0d8c0] px-3 py-1 text-[10px] font-extrabold tracking-widest text-[#a44315] uppercase">
              <Sparkles className="w-3 h-3 text-[#FC8019]" />
              Streamable HTTP · JSON-RPC 2.0 · {hasLiveSchemas ? `${tools.length} Live Tools` : '8 Guardrailed Tools'}
            </div>
            <h2
              className="text-2xl font-extrabold tracking-tight text-[#111827] flex items-center gap-2.5"
              style={{ fontFamily: "'Plus Jakarta Sans', sans-serif" }}
            >
              <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-[#FC8019] text-white shadow-sm">
                <Terminal className="w-5 h-5" />
              </span>
              MCP Connect <span className="text-[#FC8019]">Center</span>
            </h2>
            <p className="text-xs text-[#64748B] max-w-2xl leading-relaxed">
              Diagnose your live <code className="rounded bg-white/80 px-1.5 py-0.5 text-[#111827] font-mono">/mcp</code> handshake, inspect real server-advertised schemas, export ready-to-use client configs, and test authenticated tool calls with redacted transcript downloads.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleDownloadTranscript}
              disabled={transcript.length === 0}
              className="px-3.5 py-2 rounded-xl bg-[#111827] hover:bg-[#1f2937] text-white text-xs font-bold flex items-center gap-1.5 shadow-sm cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed transition"
              title="Download redacted JSON session transcript (full JWTs are always scrubbed)"
            >
              <Download className="w-3.5 h-3.5" />
              Download Transcript
              <span className="ml-0.5 rounded-full bg-white/15 px-1.5 py-0.5 text-[10px]">
                {transcript.length}
              </span>
            </button>
          </div>
        </div>
      </section>

      <section className="rounded-2xl border border-[#f0e2d3] bg-white p-4 sm:p-5 shadow-sm space-y-4">
        <div className="flex items-start justify-between flex-wrap gap-3">
          <div>
            <span className="text-[10px] font-extrabold tracking-widest uppercase text-[#a44315]">Live protocol lab</span>
            <h3 className="text-lg font-extrabold text-[#111827] mt-1">MCP Workflow Studio</h3>
            <p className="text-xs text-[#64748B] mt-1">Discover, read and inspect live MCP context. The guided workflow does not add items or place orders.</p>
          </div>
          <span className="rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-800">Read-only exploration</span>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-xs font-semibold text-[#111827]">Craving
            <input value={craving} onChange={e => setCraving(e.target.value)} placeholder="e.g. dosa" maxLength={100} className="mt-1 block w-full rounded-xl border border-[#e5d5c5] px-3 py-2 text-sm" />
          </label>
          <label className="text-xs font-semibold text-[#111827]">Budget (INR)
            <input type="number" min={1} max={5000} value={studioBudget} onChange={e => setStudioBudget(Number(e.target.value))} className="mt-1 block w-full rounded-xl border border-[#e5d5c5] px-3 py-2 text-sm" />
          </label>
        </div>
        <div className="grid gap-3 md:grid-cols-2">
          <div className="rounded-xl border border-[#f0e2d3] bg-[#FFF8F1] p-3 space-y-2">
            <h4 className="text-sm font-bold">Resources</h4>
            <div className="flex flex-wrap gap-2">
              {([['resources','Discover'],['profile','My profile'],['catalogue','Catalogue']] as const).map(([key,label]) => <button key={key} type="button" disabled={studioBusy || running || toolsLoading} onClick={() => void runStudio(key)} className="rounded-lg border border-[#e5d5c5] bg-white px-3 py-2 text-xs font-semibold disabled:opacity-50">{label}</button>)}
            </div>
          </div>
          <div className="rounded-xl border border-[#f0e2d3] bg-[#FFF8F1] p-3 space-y-2">
            <h4 className="text-sm font-bold">Prompts</h4>
            <div className="flex flex-wrap gap-2">
              {([['prompts','Discover'],['safe','Safe meal'],['combo','Budget combo']] as const).map(([key,label]) => <button key={key} type="button" disabled={studioBusy || running || toolsLoading || !Number.isInteger(studioBudget) || studioBudget < 1 || studioBudget > 5000} onClick={() => void runStudio(key)} className="rounded-lg border border-[#e5d5c5] bg-white px-3 py-2 text-xs font-semibold disabled:opacity-50">{label}</button>)}
            </div>
          </div>
        </div>
        <button type="button" disabled={studioBusy || running || toolsLoading || !Number.isInteger(studioBudget) || studioBudget < 1 || studioBudget > 5000} onClick={() => void runStudio('workflow')} className="rounded-xl bg-[#FC8019] px-4 py-2.5 text-xs font-bold text-white disabled:opacity-50">{studioBusy ? 'Running live requests…' : 'Run guided discovery workflow'}</button>
        <div aria-live="polite" className="space-y-2">
          {studioError && <p role="alert" className="rounded-xl bg-red-50 p-3 text-xs text-red-800">{studioError}</p>}
          {studioSteps.map((step, i) => <details key={i} className="rounded-xl border border-[#f0e2d3] p-3">
            <summary className="cursor-pointer text-xs font-bold text-[#111827]"><span className={step.ok ? 'text-emerald-700' : 'text-red-700'}>{step.ok ? 'PASS' : 'FAIL'}</span> · {step.label} · {step.ms} ms</summary>
            <pre className="mt-3 max-h-64 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-[#111827] p-3 text-[11px] text-emerald-200">{JSON.stringify(step.result, null, 2)}</pre>
          </details>)}
        </div>
      </section>

      {/* Connection Diagnostics Strip */}
      <section className="rounded-2xl border border-[#f0e2d3] bg-white p-4 shadow-sm space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-bold border ${
                initialized
                  ? 'bg-[#16A34A]/10 text-[#16A34A] border-[#16A34A]/30'
                  : lastError
                    ? 'bg-red-50 text-red-700 border-red-200'
                    : 'bg-[#FFF8F1] text-[#64748B] border-[#e8d8c8]'
              }`}
            >
              <span
                className={`h-2 w-2 rounded-full ${
                  initialized ? 'bg-[#16A34A]' : lastError ? 'bg-red-500' : 'bg-[#FC8019]'
                }`}
              />
              {initialized ? (serverName ? `Initialized · ${serverName}` : 'Initialized') : 'Not Initialized'}
            </span>

            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#FFF8F1] border border-[#e8d8c8] px-2.5 py-1 text-[11px] font-mono text-[#111827]">
              <Globe className="w-3 h-3 text-[#FC8019]" />
              {endpointUrl}
            </span>

            {httpStatus !== null && (
              <span
                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-bold border ${
                  httpStatus < 400
                    ? 'bg-[#16A34A]/10 text-[#16A34A] border-[#16A34A]/25'
                    : 'bg-red-50 text-red-700 border-red-200'
                }`}
              >
                HTTP {httpStatus}
              </span>
            )}

            {latencyMs !== null && (
              <span className="inline-flex items-center gap-1 rounded-full bg-[#FFF8F1] border border-[#e8d8c8] px-2.5 py-1 text-[11px] font-semibold text-[#4a3728]">
                <Clock className="w-3 h-3 text-[#FC8019]" />
                {latencyMs} ms
              </span>
            )}

            {sessionId && (
              <span className="inline-flex items-center gap-1 rounded-full bg-stone-50 border border-stone-200 px-2.5 py-1 text-[10px] font-mono text-[#64748B]">
                sid: {sessionId.length > 12 ? `${sessionId.slice(0, 8)}…` : sessionId}
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleInitializeClick}
              disabled={running || toolsLoading}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer border transition disabled:opacity-50 ${
                initialized
                  ? 'border-[#16A34A]/35 bg-[#16A34A]/10 text-[#16A34A] hover:bg-[#16A34A]/15'
                  : 'border-[#FC8019] bg-[#FC8019] text-white hover:bg-[#e57010]'
              }`}
            >
              <PlugZap className="w-3.5 h-3.5" />
              Initialize
            </button>
            <button
              type="button"
              onClick={() => void loadToolSchemas(true)}
              disabled={running || toolsLoading}
              className="px-3 py-1.5 rounded-xl border border-[#e5d5c5] bg-[#FFF8F1] hover:bg-[#fdebd9] text-[#111827] text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50 transition"
            >
              <RefreshCw className={`w-3.5 h-3.5 text-[#FC8019] ${toolsLoading ? 'animate-spin' : ''}`} />
              {toolsLoading ? 'Loading Schemas...' : 'Load Live Tool Schemas'}
            </button>
          </div>
        </div>

        {/* Masked / Reveal Bearer Token Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#FFF8F1] border border-[#f0e2d3] px-3 py-2">
          <div className="flex items-center gap-2 min-w-0 flex-1">
            <KeyRound className="w-3.5 h-3.5 text-[#FC8019] shrink-0" />
            <span className="text-[11px] font-bold text-[#64748B] shrink-0">Bearer Token</span>
            <code className="text-[11px] font-mono text-[#111827] truncate">
              {revealToken ? token || '<empty>' : redactToken(token)}
            </code>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setRevealToken((v) => !v)}
              className="px-2.5 py-1 rounded-lg border border-[#e5d5c5] bg-white hover:bg-stone-50 text-[11px] font-semibold text-[#111827] flex items-center gap-1 cursor-pointer"
            >
              {revealToken ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
              {revealToken ? 'Hide' : 'Reveal'}
            </button>
            <button
              type="button"
              onClick={() => void copyText('token', token)}
              disabled={!token}
              className="px-2.5 py-1 rounded-lg border border-[#e5d5c5] bg-white hover:bg-stone-50 text-[11px] font-semibold text-[#111827] flex items-center gap-1 cursor-pointer disabled:opacity-40"
            >
              {copiedKey === 'token' ? (
                <Check className="w-3 h-3 text-[#16A34A]" />
              ) : (
                <Copy className="w-3 h-3" />
              )}
              {copiedKey === 'token' ? 'Copied' : 'Copy'}
            </button>
          </div>
        </div>
      </section>

      {/* Interactive Client Config Tabs */}
      <section className="rounded-2xl border border-[#f0e2d3] bg-white p-4 shadow-sm space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3
              className="text-sm font-extrabold text-[#111827] flex items-center gap-1.5"
              style={{ fontFamily: "'Plus Jakarta Sans', sans-serif" }}
            >
              <Code2 className="w-4 h-4 text-[#FC8019]" />
              Client Configuration
            </h3>
            <p className="text-[11px] text-[#64748B]">{activeTabMeta.hint}</p>
          </div>

          <label className="inline-flex items-center gap-2 rounded-full border border-[#f0e2d3] bg-[#FFF8F1] px-3 py-1 text-[11px] font-semibold text-[#4a3728] cursor-pointer select-none">
            <input
              type="checkbox"
              checked={includeTokenInConfig}
              onChange={(e) => setIncludeTokenInConfig(e.target.checked)}
              className="accent-[#FC8019] cursor-pointer"
            />
            Include active token
          </label>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-1.5">
            {CLIENT_TABS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveClient(tab.id)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold border cursor-pointer transition ${
                  activeClient === tab.id
                    ? 'bg-[#FC8019] text-white border-[#FC8019] shadow-sm'
                    : 'bg-[#FFF8F1] text-[#574d43] border-[#e8d8c8] hover:border-[#FC8019]/50'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => void copyText(`cfg-${activeClient}`, clientConfigText)}
            className="px-3 py-1.5 rounded-xl border border-[#e5d5c5] bg-white hover:bg-[#FFF8F1] text-xs font-bold text-[#111827] flex items-center gap-1.5 cursor-pointer"
          >
            {copiedKey === `cfg-${activeClient}` ? (
              <Check className="w-3.5 h-3.5 text-[#16A34A]" />
            ) : (
              <Copy className="w-3.5 h-3.5 text-[#FC8019]" />
            )}
            {copiedKey === `cfg-${activeClient}` ? 'Copied!' : `Copy ${activeTabMeta.label} Config`}
          </button>
        </div>

        {includeTokenInConfig && (
          <div className="flex items-center gap-1.5 rounded-lg bg-amber-50 border border-amber-200 px-3 py-1.5 text-[11px] font-medium text-amber-900">
            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
            Live JWT is embedded below. Avoid committing this snippet or pasting it into public channels.
          </div>
        )}

        <pre className="overflow-x-auto rounded-xl bg-[#111827] p-3.5 font-mono text-[11px] leading-relaxed text-[#FDE8D3] border border-[#1f2937]">
          {clientConfigText}
        </pre>
      </section>

      {/* 8-Tool Schema Explorer */}
      <section className="rounded-2xl border border-[#f0e2d3] bg-white p-4 shadow-sm space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3
              className="text-sm font-extrabold text-[#111827] flex items-center gap-1.5"
              style={{ fontFamily: "'Plus Jakarta Sans', sans-serif" }}
            >
              <Layers className="w-4 h-4 text-[#FC8019]" />
              Tool Schema Explorer
            </h3>
            <p className="text-[11px] text-[#64748B]">
              Select any tool to inspect its live description and JSON Schema, and pre-populate the runner below.
            </p>
          </div>
          <span
            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[10px] font-bold border ${
              hasLiveSchemas
                ? 'bg-[#16A34A]/10 text-[#16A34A] border-[#16A34A]/30'
                : 'bg-amber-50 text-amber-800 border-amber-200'
            }`}
          >
            {hasLiveSchemas ? <ShieldCheck className="w-3 h-3" /> : <AlertCircle className="w-3 h-3" />}
            {hasLiveSchemas ? `${tools.length} live schemas loaded` : 'Preset list (click Load Live Tool Schemas)'}
          </span>
        </div>

        {toolsError && (
          <div className="rounded-xl bg-amber-50 border border-amber-200 px-3 py-2 text-[11px] text-amber-900 flex items-center gap-1.5">
            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
            {toolsError}
          </div>
        )}

        <div className="flex flex-wrap gap-1.5">
          {displayedTools.map((item) => {
            const active = selectedTool === item.name;
            return (
              <button
                key={item.name}
                type="button"
                onClick={() => handleSelectTool(item.name)}
                className={`px-3 py-1.5 rounded-full font-mono text-xs font-semibold border cursor-pointer transition ${
                  active
                    ? 'bg-[#111827] text-white border-[#111827] shadow-sm'
                    : 'bg-[#FFF8F1] text-[#4a3728] border-[#e8d8c8] hover:border-[#FC8019] hover:text-[#a44315]'
                }`}
              >
                {item.name}
              </button>
            );
          })}
        </div>

        {/* Selected Tool Detail */}
        <div className="rounded-xl border border-[#f0e2d3] bg-[#FFF8F1] p-3.5 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="font-mono text-xs font-extrabold text-[#111827]">{selectedTool}</div>
            {requiredFields.length > 0 && (
              <div className="flex flex-wrap items-center gap-1">
                <span className="text-[10px] font-bold uppercase tracking-wider text-[#8d796b]">Required:</span>
                {requiredFields.map((field) => (
                  <span
                    key={field}
                    className="rounded-md bg-white border border-[#f2d5b8] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#c54d17]"
                  >
                    {field}
                  </span>
                ))}
              </div>
            )}
          </div>

          <p className="text-xs text-[#4a3728] leading-relaxed">
            {activeToolSchema?.description ||
              (toolsLoading
                ? 'Loading live tool description from /mcp...'
                : 'Click "Load Live Tool Schemas" above to fetch the real description and inputSchema from the MCP server.')}
          </p>

          {activeToolSchema?.inputSchema && (
            <div className="space-y-1">
              <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#8d796b] flex items-center gap-1">
                <Braces className="w-3 h-3 text-[#FC8019]" />
                inputSchema
              </div>
              <pre className="max-h-44 overflow-auto rounded-lg border border-[#e8d8c8] bg-white p-2.5 font-mono text-[11px] text-[#111827]">
                {JSON.stringify(activeToolSchema.inputSchema, null, 2)}
              </pre>
            </div>
          )}
        </div>
      </section>

      {/* JSON-RPC Runner & Formatted Response */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="rounded-2xl border border-[#f0e2d3] bg-white p-4 shadow-sm flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3
                className="text-sm font-extrabold text-[#111827]"
                style={{ fontFamily: "'Plus Jakarta Sans', sans-serif" }}
              >
                JSON-RPC <code className="font-mono text-[#FC8019]">tools/call</code> Runner
              </h3>
              <p className="text-[11px] text-[#64748B]">
                Target: <code className="font-mono text-[#111827]">{selectedTool}</code>
              </p>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleFormatArgs}
                className="px-2.5 py-1 rounded-lg border border-[#e5d5c5] bg-[#FFF8F1] hover:bg-[#fdebd9] text-[11px] font-semibold text-[#4a3728] cursor-pointer"
              >
                Format JSON
              </button>
              <button
                type="button"
                onClick={() => handleSelectTool(selectedTool)}
                className="px-2.5 py-1 rounded-lg border border-[#e5d5c5] bg-white hover:bg-stone-50 text-[11px] font-semibold text-[#4a3728] cursor-pointer"
              >
                Reset Preset
              </button>
            </div>
          </div>

          <textarea
            rows={10}
            value={argsText}
            onChange={(e) => setArgsText(e.target.value)}
            spellCheck={false}
            className="w-full flex-1 font-mono text-xs p-3 rounded-xl border border-[#e5d5c5] bg-[#FFF8F1] text-[#111827] focus:outline-none focus:ring-2 focus:ring-[#FC8019]"
          />

          <button
            type="button"
            onClick={() => void executeTool()}
            disabled={running || studioBusy || toolsLoading}
            className="w-full sm:w-auto self-start px-5 py-2.5 rounded-xl bg-[#FC8019] hover:bg-[#e57010] text-white text-xs font-extrabold flex items-center justify-center gap-1.5 shadow-sm cursor-pointer disabled:opacity-50 transition"
          >
            <Play className="w-3.5 h-3.5" />
            {running ? 'Executing...' : `Run ${selectedTool}`}
          </button>
        </div>

        <div className="rounded-2xl border border-[#f0e2d3] bg-white p-4 shadow-sm flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <h3
                className="text-sm font-extrabold text-[#111827]"
                style={{ fontFamily: "'Plus Jakarta Sans', sans-serif" }}
              >
                Formatted Response
              </h3>
              {lastMethod && (
                <code className="rounded-md bg-[#FFF8F1] border border-[#e8d8c8] px-1.5 py-0.5 font-mono text-[10px] text-[#4a3728] truncate">
                  {lastMethod}
                </code>
              )}
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => void copyText('resp', responseText)}
                disabled={!responseText}
                className="px-2.5 py-1 rounded-lg border border-[#e5d5c5] bg-white hover:bg-stone-50 text-[11px] font-semibold text-[#111827] flex items-center gap-1 cursor-pointer disabled:opacity-40"
              >
                {copiedKey === 'resp' ? (
                  <Check className="w-3 h-3 text-[#16A34A]" />
                ) : (
                  <Copy className="w-3 h-3" />
                )}
                {copiedKey === 'resp' ? 'Copied' : 'Copy'}
              </button>
              <button
                type="button"
                onClick={handleDownloadTranscript}
                disabled={transcript.length === 0}
                className="px-2.5 py-1 rounded-lg border border-[#e5d5c5] bg-[#FFF8F1] hover:bg-[#fdebd9] text-[11px] font-semibold text-[#111827] flex items-center gap-1 cursor-pointer disabled:opacity-40"
              >
                <Download className="w-3 h-3 text-[#FC8019]" />
                Export JSON
              </button>
            </div>
          </div>

          <pre
            className={`h-64 flex-1 overflow-auto rounded-xl border p-3.5 font-mono text-[11px] leading-relaxed whitespace-pre-wrap break-words ${
              lastError
                ? 'bg-[#1c1414] border-red-900/50 text-red-300'
                : 'bg-[#111827] border-[#1f2937] text-emerald-300'
            }`}
          >
            {responseText || '// Initialize, load schemas, or run a tool to inspect the formatted JSON-RPC response.'}
          </pre>

          {transcript.length > 0 && (
            <div className="flex items-center justify-between gap-2 border-t border-[#f0e2d3] pt-2.5 text-[11px] text-[#64748B]">
              <div className="flex items-center gap-2 min-w-0 truncate">
                <span className="font-semibold text-[#111827]">{transcript.length} recorded</span>
                <span>·</span>
                <span className="text-[#16A34A] font-semibold">
                  {transcript.filter((t) => t.ok).length} ok
                </span>
                <span>·</span>
                <span>Redacted on export (no raw JWTs)</span>
              </div>
              <button
                type="button"
                onClick={() => setTranscript([])}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#8d796b] hover:text-red-600 cursor-pointer shrink-0"
              >
                <Trash2 className="w-3 h-3" />
                Clear
              </button>
            </div>
          )}
        </div>
      </section>
    </div>
  );
};
