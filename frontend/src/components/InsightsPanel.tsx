import React, { useEffect, useState } from 'react';
import { Activity, ShieldAlert, CheckCircle2, RefreshCw } from 'lucide-react';
import { intelligenceApi } from '../api';

export const InsightsPanel: React.FC<{ token: string }> = ({ token }) => {
  const [data, setData] = useState<Awaited<ReturnType<typeof intelligenceApi.getInsights>> | null>(null);
  const [loading, setLoading] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      setData(await intelligenceApi.getInsights(token));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [token]);

  return (
    <div className="h-full overflow-y-auto p-5 space-y-4 bg-white">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-extrabold text-[#111827] flex items-center gap-2" style={{ fontFamily: "'Plus Jakarta Sans', sans-serif" }}>
            <Activity className="w-5 h-5 text-[#FC8019]" />
            Genie Insights — Observability & Audit Trail
          </h2>
          <p className="text-xs text-[#64748B]">
            Persisted tool execution latency, guardrail block events, and verified evaluation metrics
          </p>
        </div>
        <button
          type="button"
          onClick={load}
          disabled={loading}
          className="px-3 py-1.5 rounded-xl border border-stone-200 hover:bg-stone-50 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {data && (
        <>
          <div className="grid grid-cols-3 gap-3">
            <div className="rounded-2xl border border-stone-200 p-3.5">
              <div className="text-xs text-[#64748B]">Tool Executions</div>
              <div className="text-2xl font-extrabold text-[#111827]">{data.total_tool_executions}</div>
            </div>
            <div className="rounded-2xl border border-stone-200 p-3.5">
              <div className="text-xs text-[#64748B]">Guardrail Blocks</div>
              <div className="text-2xl font-extrabold text-[#FC8019]">{data.total_guardrail_blocks}</div>
            </div>
            <div className="rounded-2xl border border-stone-200 p-3.5">
              <div className="text-xs text-[#64748B]">Avg Tool Latency</div>
              <div className="text-2xl font-extrabold text-[#16A34A]">{data.avg_tool_latency_ms} ms</div>
            </div>
          </div>

          {data.eval_summary && (
            <div className="rounded-2xl bg-[#FFF7ED] border border-[#FC8019]/30 p-4 space-y-2">
              <div className="text-xs font-bold text-[#111827]">Latest End-to-End Evaluation Benchmark</div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                <div>
                  <span className="text-[#64748B]">Intents Passed: </span>
                  <strong>{data.eval_summary.passed}/{data.eval_summary.total_intents} ({data.eval_summary.task_success_rate_pct}%)</strong>
                </div>
                <div>
                  <span className="text-[#64748B]">Violations: </span>
                  <strong className="text-[#16A34A]">{data.eval_summary.total_constraint_violations}</strong>
                </div>
                <div>
                  <span className="text-[#64748B]">Avg Tools/Intent: </span>
                  <strong>{data.eval_summary.avg_tool_calls}</strong>
                </div>
                <div>
                  <span className="text-[#64748B]">Est. Cost: </span>
                  <strong>${data.eval_summary.estimated_cost_usd}</strong>
                </div>
              </div>
            </div>
          )}

          <div className="rounded-2xl border border-stone-200 overflow-hidden">
            <div className="px-4 py-2.5 bg-stone-50 border-b border-stone-200 text-xs font-bold text-[#111827]">
              Security & Tool Audit Log
            </div>
            <div className="divide-y divide-stone-100 max-h-72 overflow-y-auto">
              {data.recent_events.length === 0 ? (
                <div className="p-4 text-xs text-[#64748B]">No tool or guardrail events recorded yet. Chat with Genie to generate trace events.</div>
              ) : (
                data.recent_events.map((ev) => (
                  <div key={ev.id} className="px-4 py-2.5 flex items-center justify-between gap-3 text-xs">
                    <div className="flex items-center gap-2 min-w-0">
                      {ev.status === 'blocked' ? (
                        <ShieldAlert className="w-4 h-4 text-[#FC8019] shrink-0" />
                      ) : (
                        <CheckCircle2 className="w-4 h-4 text-[#16A34A] shrink-0" />
                      )}
                      <span className="font-mono font-semibold text-[#111827]">{ev.name}</span>
                      <span className="text-[#64748B] truncate">{ev.detail || ev.event_type}</span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0 text-[11px]">
                      <span className="text-[#64748B]">{ev.duration_ms} ms</span>
                      <span
                        className={`px-2 py-0.5 rounded-full font-semibold ${
                          ev.status === 'blocked'
                            ? 'bg-amber-100 text-amber-800'
                            : ev.status === 'error'
                            ? 'bg-red-100 text-red-700'
                            : 'bg-[#16A34A]/10 text-[#16A34A]'
                        }`}
                      >
                        {ev.status}
                      </span>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
};
