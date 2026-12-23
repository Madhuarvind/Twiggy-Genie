import React, { useState } from 'react';
import { Terminal, Play, Copy, Check, PlugZap } from 'lucide-react';

const TOOL_PRESETS: Record<string, string> = {
  search_restaurants: JSON.stringify({ cuisine: 'South Indian', max_price: 350, limit: 5 }, null, 2),
  get_menu: JSON.stringify({ restaurant_id: 'R001', max_price: 400 }, null, 2),
  add_to_cart: JSON.stringify({ dish_id: 'D0001', quantity: 1 }, null, 2),
  view_cart: '{}',
  preview_order: '{}',
  place_order: JSON.stringify({ confirmation_id: 'conf_paste_here', high_value_confirmed: false }, null, 2),
  track_order: JSON.stringify({ order_id: 'ORD-XXXX' }, null, 2),
  cancel_order: JSON.stringify({ order_id: 'ORD-XXXX' }, null, 2),
};

function formatMcpBody(raw: string): string {
  const dataLine = raw
    .split('\n')
    .map((l) => l.trim())
    .find((l) => l.startsWith('data:'));
  const jsonCandidate = dataLine ? dataLine.slice(5).trim() : raw.trim();
  try {
    return JSON.stringify(JSON.parse(jsonCandidate), null, 2);
  } catch {
    return raw;
  }
}

export const McpPlayground: React.FC<{ token: string }> = ({ token }) => {
  const [tool, setTool] = useState('search_restaurants');
  const [argsText, setArgsText] = useState(TOOL_PRESETS.search_restaurants);
  const [responseText, setResponseText] = useState('');
  const [httpStatus, setHttpStatus] = useState<number | null>(null);
  const [initialized, setInitialized] = useState(false);
  const [latencyMs, setLatencyMs] = useState<number | null>(null);
  const [running, setRunning] = useState(false);
  const [copied, setCopied] = useState(false);

  const handleSelectTool = (name: string) => {
    setTool(name);
    setArgsText(TOOL_PRESETS[name] || '{}');
  };

  const postMcp = async (method: string, params: Record<string, unknown>) => {
    const res = await fetch('/mcp/', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/json, text/event-stream',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ jsonrpc: '2.0', id: Date.now(), method, params }),
    });
    const raw = await res.text();
    return { status: res.status, formatted: formatMcpBody(raw) };
  };

  const handleInitialize = async () => {
    setRunning(true);
    const t0 = performance.now();
    try {
      const out = await postMcp('initialize', {
        protocolVersion: '2025-03-26',
        capabilities: {},
        clientInfo: { name: 'twiggy-playground', version: '1.0' },
      });
      setHttpStatus(out.status);
      setLatencyMs(Math.round(performance.now() - t0));
      setResponseText(out.formatted);
      if (out.status === 200) setInitialized(true);
    } catch (e) {
      setResponseText(`Initialization error: ${(e as Error).message}`);
    } finally {
      setRunning(false);
    }
  };

  const executeTool = async () => {
    setRunning(true);
    setResponseText('');
    let parsedArgs: Record<string, unknown>;
    try {
      parsedArgs = JSON.parse(argsText || '{}');
    } catch (e) {
      setResponseText(`Invalid JSON arguments: ${(e as Error).message}`);
      setRunning(false);
      return;
    }

    const t0 = performance.now();
    try {
      if (!initialized) {
        const initOut = await postMcp('initialize', {
          protocolVersion: '2025-03-26',
          capabilities: {},
          clientInfo: { name: 'twiggy-playground', version: '1.0' },
        });
        if (initOut.status === 200) setInitialized(true);
      }
      const out = await postMcp('tools/call', { name: tool, arguments: parsedArgs });
      setHttpStatus(out.status);
      setLatencyMs(Math.round(performance.now() - t0));
      setResponseText(out.formatted);
    } catch (e) {
      setResponseText(`Network error: ${(e as Error).message}`);
    } finally {
      setRunning(false);
    }
  };

  const copyConfig = () => {
    const snippet = JSON.stringify(
      {
        mcpServers: {
          'twiggy-genie': {
            url: `${window.location.origin}/mcp`,
            headers: { Authorization: `Bearer ${token}` },
          },
        },
      },
      null,
      2
    );
    navigator.clipboard.writeText(snippet);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="h-full overflow-y-auto p-5 space-y-4 bg-white">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-extrabold text-[#111827] flex items-center gap-2" style={{ fontFamily: "'Plus Jakarta Sans', sans-serif" }}>
            <Terminal className="w-5 h-5 text-[#FC8019]" />
            Genie Connect — MCP Developer Playground
          </h2>
          <p className="text-xs text-[#64748B]">
            Protocol handshake + live Streamable HTTP JSON-RPC <code className="bg-stone-100 px-1 rounded">tools/call</code> against <code className="bg-stone-100 px-1 rounded">/mcp</code>
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleInitialize}
            disabled={running}
            className={`px-3 py-1.5 rounded-xl border text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${
              initialized
                ? 'border-[#16A34A]/40 bg-[#16A34A]/10 text-[#16A34A]'
                : 'border-stone-200 hover:bg-stone-50 text-[#111827]'
            }`}
          >
            <PlugZap className="w-3.5 h-3.5" />
            {initialized ? 'MCP Initialized' : 'Initialize MCP'}
          </button>
          <button
            type="button"
            onClick={copyConfig}
            className="px-3 py-1.5 rounded-xl border border-stone-200 hover:bg-stone-50 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-[#16A34A]" /> : <Copy className="w-3.5 h-3.5" />}
            {copied ? 'Copied Config' : 'Copy Client Config'}
          </button>
        </div>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {Object.keys(TOOL_PRESETS).map((name) => (
          <button
            key={name}
            type="button"
            onClick={() => handleSelectTool(name)}
            className={`px-2.5 py-1 rounded-lg font-mono text-xs border cursor-pointer ${
              tool === name
                ? 'bg-[#111827] text-white border-[#111827]'
                : 'bg-stone-50 text-stone-700 border-stone-200 hover:border-stone-400'
            }`}
          >
            {name}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <div className="space-y-2">
          <div className="text-xs font-semibold text-[#64748B]">Arguments (JSON)</div>
          <textarea
            rows={8}
            value={argsText}
            onChange={(e) => setArgsText(e.target.value)}
            className="w-full font-mono text-xs p-3 rounded-xl border border-stone-300 bg-stone-50 focus:outline-none focus:ring-2 focus:ring-[#FC8019]"
          />
          <button
            type="button"
            onClick={executeTool}
            disabled={running}
            className="px-4 py-2 rounded-xl bg-[#FC8019] hover:bg-[#e57010] text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <Play className="w-3.5 h-3.5" />
            {running ? 'Executing...' : `Run ${tool}`}
          </button>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs font-semibold text-[#64748B]">
            <span>Formatted JSON-RPC Response</span>
            <div className="flex items-center gap-2">
              {httpStatus !== null && (
                <span className={httpStatus < 400 ? 'text-[#16A34A]' : 'text-red-600'}>
                  HTTP {httpStatus}
                </span>
              )}
              {latencyMs !== null && <span className="text-[#16A34A]">{latencyMs} ms</span>}
            </div>
          </div>
          <pre className="h-60 overflow-auto font-mono text-[11px] p-3 rounded-xl border border-stone-200 bg-[#111827] text-emerald-300 whitespace-pre-wrap">
            {responseText || '// Click Initialize MCP or Run to inspect formatted JSON-RPC response'}
          </pre>
        </div>
      </div>
    </div>
  );
};
