import React, { useEffect, useState } from 'react';
import { Activity, ShieldAlert, CheckCircle2, RefreshCw, Clock, History } from 'lucide-react';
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
    <div className="h-full overflow-y-auto p-6 space-y-5 bg-[#FFFDF9]">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2
            className="text-2xl font-extrabold text-[#111827] flex items-center gap-2 tracking-tight"
            style={{ fontFamily: "'Plus Jakarta Sans', sans-serif" }}
          >
            <Activity className="w-5 h-5 text-[#FC8019]" />
            Genie <span className="text-[#FC8019]">Insights</span>
          </h2>
          <p className="text-xs text-[#64748B] mt-0.5">
            Live database audit telemetry &amp; historical evaluation snapshot
          </p>
        </div>
        <button
          type="button"
          onClick={load}
          disabled={loading}
          className="px-4 py-2 rounded-full bg-white border border-[#e7d9cb] hover:border-[#FC8019] text-xs font-bold text-[#111827] flex items-center gap-1.5 shadow-sm cursor-pointer transition"
        >
          <RefreshCw className={`w-3.5 h-3.5 text-[#FC8019] ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {data && (
        <>
          {/* Live Telemetry Row */}
          <div className="space-y-2">
            <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-[#64748B]">
              <span className="w-2 h-2 rounded-full bg-[#16A34A]" />
              Live Session &amp; Audit Telemetry
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="rounded-2xl bg-gradient-to-br from-[#fffaf5] to-white border border-[#f0e2d3] p-4 shadow-sm">
                <div className="text-xs font-medium text-[#64748B]">Tool Executions</div>
                <div className="text-3xl font-extrabold text-[#111827] mt-1" style={{ fontFamily: "'Plus Jakarta Sans', sans-serif" }}>
                  {data.total_tool_executions}
                </div>
              </div>
              <div className="rounded-2xl bg-gradient-to-br from-[#fffaf5] to-white border border-[#f0e2d3] p-4 shadow-sm">
                <div className="text-xs font-medium text-[#64748B]">Guardrail Blocks</div>
                <div className="text-3xl font-extrabold text-[#FC8019] mt-1" style={{ fontFamily: "'Plus Jakarta Sans', sans-serif" }}>
                  {data.total_guardrail_blocks}
                </div>
              </div>
              <div className="rounded-2xl bg-gradient-to-br from-[#fffaf5] to-white border border-[#f0e2d3] p-4 shadow-sm">
                <div className="text-xs font-medium text-[#64748B]">Avg Tool Latency</div>
                <div className="text-3xl font-extrabold text-[#16A34A] mt-1" style={{ fontFamily: "'Plus Jakarta Sans', sans-serif" }}>
                  {data.avg_tool_latency_ms} <span className="text-sm font-bold text-[#64748B]">ms</span>
                </div>
              </div>
            </div>
          </div>

          {/* Historical Eval Snapshot (distinctly labeled) */}
          {data.eval_summary && (
            <div className="rounded-2xl bg-gradient-to-r from-[#fff8f1] to-[#fdebd9] border border-[#f2d5b8] p-4 space-y-3 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-extrabold text-[#111827]">
                  <History className="w-4 h-4 text-[#FC8019]" />
                  Evaluation Benchmark
                  <span className="px-2 py-0.5 rounded-full bg-white/90 border border-[#ead4bd] text-[10px] font-bold text-[#75675b]">
                    HISTORICAL SNAPSHOT
                  </span>
                </div>
                {Boolean(data.eval_summary.recorded_at) && (
                  <span className="inline-flex items-center gap-1 text-[10px] text-[#75675b]">
                    <Clock className="w-3 h-3" />
                    Recorded {new Date(String(data.eval_summary.recorded_at)).toLocaleString()}
                  </span>
                )}
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                <div className="bg-white/80 rounded-xl p-2.5 border border-[#f2dfc9]">
                  <div className="text-[10px] text-[#64748B]">Task Success</div>
                  <div className="text-base font-extrabold text-[#111827]">
                    {String(data.eval_summary.passed)}/{String(data.eval_summary.total_intents)}{' '}
                    <span className="text-xs text-[#16A34A]">({String(data.eval_summary.task_success_rate_pct)}%)</span>
                  </div>
                </div>
                <div className="bg-white/80 rounded-xl p-2.5 border border-[#f2dfc9]">
                  <div className="text-[10px] text-[#64748B]">Constraint Violations</div>
                  <div className="text-base font-extrabold text-[#16A34A]">
                    {String(data.eval_summary.total_constraint_violations)}
                  </div>
                </div>
                <div className="bg-white/80 rounded-xl p-2.5 border border-[#f2dfc9]">
                  <div className="text-[10px] text-[#64748B]">Avg Tools / Intent</div>
                  <div className="text-base font-extrabold text-[#111827]">
                    {String(data.eval_summary.avg_tool_calls)}
                  </div>
                </div>
                <div className="bg-white/80 rounded-xl p-2.5 border border-[#f2dfc9]">
                  <div className="text-[10px] text-[#64748B]">Est. Token Cost</div>
                  <div className="text-base font-extrabold text-[#111827]">
                    ${String(data.eval_summary.estimated_cost_usd)}
                  </div>
                </div>
              </div>
              <div className="text-[10px] text-[#75675b]">
                Source: <code>evals/latest_results.json</code>. Re-run <code>.\.venv\Scripts\python.exe evals/run_evals.py --limit 40</code> to generate a fresh evaluation snapshot.
              </div>
            </div>
          )}

          {/* Security & Tool Audit Log */}
          <div className="rounded-2xl border border-[#f0e2d3] bg-white overflow-hidden shadow-sm">
            <div className="px-4 py-3 bg-[#fffaf5] border-b border-[#f0e2d3] text-xs font-extrabold text-[#111827] flex items-center justify-between">
              <span>Security &amp; Tool Audit Log</span>
              <span className="text-[10px] font-semibold text-[#64748B]">{data.recent_events.length} recent events</span>
            </div>
            <div className="divide-y divide-[#f5ece2] max-h-72 overflow-y-auto">
              {data.recent_events.length === 0 ? (
                <div className="p-5 text-xs text-[#64748B] text-center">
                  No live tool or guardrail events recorded yet. Chat with Genie to populate the audit trail.
                </div>
              ) : (
                data.recent_events.map((ev) => (
                  <div key={ev.id} className="px-4 py-2.5 flex items-center justify-between gap-3 text-xs hover:bg-[#fffaf5]/60 transition">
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
                      <span className="text-[#64748B] font-mono">{ev.duration_ms}ms</span>
                      <span
                        className={`px-2.5 py-0.5 rounded-full font-bold ${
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
