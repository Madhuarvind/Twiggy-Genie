import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertCircle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  FlaskConical,
  History,
  RefreshCw,
  ShieldAlert,
  Terminal,
} from 'lucide-react';
import { intelligenceApi } from '../api';

type InsightsData = Awaited<ReturnType<typeof intelligenceApi.getInsights>>;
type AuditEventItem = InsightsData['recent_events'][number];
type AuditFilter = 'all' | 'tool_calls' | 'guardrail_blocks' | 'errors';

interface EvalResultRow {
  id?: number | string;
  text?: string;
  passed?: boolean;
  violations?: unknown[];
  tool_calls?: unknown[];
  latency_ms?: number;
  usage?: {
    input_tokens?: number;
    output_tokens?: number;
  };
}

const EVAL_CLI_COMMAND = '.\\.venv\\Scripts\\python.exe evals/run_evals.py --limit 40 --delay 2.0';
const FONT_HEADING = { fontFamily: "'Plus Jakarta Sans', sans-serif" };

function toNumber(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function formatLatency(ms: number | null): string {
  if (ms === null) return '—';
  if (ms >= 1000) return `${(ms / 1000).toFixed(1)}s`;
  return `${Math.round(ms)}ms`;
}

function formatCompactCount(value: number | null): string {
  if (value === null) return '—';
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(2)}M`;
  if (value >= 1_000) return `${(value / 1_000).toFixed(1)}k`;
  return value.toLocaleString();
}

function formatCostUsd(value: number | null): string {
  if (value === null) return '—';
  if (value === 0) return '$0.00';
  return `$${value.toFixed(value < 0.01 ? 5 : 4)}`;
}

function formatEventTime(iso: string | null): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

function isEvalResultRow(item: unknown): item is EvalResultRow {
  return typeof item === 'object' && item !== null;
}

function matchesFilter(ev: AuditEventItem, filter: AuditFilter): boolean {
  if (filter === 'all') return true;
  if (filter === 'tool_calls') return ev.event_type === 'tool_call';
  if (filter === 'guardrail_blocks') {
    return ev.event_type === 'guardrail_block' || ev.status === 'blocked';
  }
  return ev.status === 'error';
}

export const InsightsPanel: React.FC<{ token: string }> = ({ token }) => {
  const [data, setData] = useState<InsightsData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeFilter, setActiveFilter] = useState<AuditFilter>('all');
  const [copiedCmd, setCopiedCmd] = useState(false);
  const [showResults, setShowResults] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setData(await intelligenceApi.getInsights(token));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load insights telemetry.');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    load();
  }, [load]);

  const handleCopyCommand = async () => {
    try {
      await navigator.clipboard.writeText(EVAL_CLI_COMMAND);
      setCopiedCmd(true);
      window.setTimeout(() => setCopiedCmd(false), 1800);
    } catch {
      setCopiedCmd(false);
    }
  };

  const recentEvents = data?.recent_events ?? [];

  const filterCounts = useMemo(
    () => ({
      all: recentEvents.length,
      tool_calls: recentEvents.filter((ev) => matchesFilter(ev, 'tool_calls')).length,
      guardrail_blocks: recentEvents.filter((ev) => matchesFilter(ev, 'guardrail_blocks')).length,
      errors: recentEvents.filter((ev) => matchesFilter(ev, 'errors')).length,
    }),
    [recentEvents]
  );

  const filteredEvents = useMemo(
    () => recentEvents.filter((ev) => matchesFilter(ev, activeFilter)),
    [recentEvents, activeFilter]
  );

  const evalSummary = data?.eval_summary ?? null;
  const strictSnapshot = evalSummary?.source === 'strict_snapshot';
  const evalFile = strictSnapshot ? 'evals/strict_results.json' : 'evals/latest_results.json';
  const evalMetrics = useMemo(() => {
    if (!evalSummary) return null;
    const totalIntents = toNumber(evalSummary.total_intents);
    const passed = toNumber(evalSummary.passed);
    const passRatePct = toNumber(evalSummary.task_success_rate_pct);
    const violations = toNumber(evalSummary.total_constraint_violations);
    const avgToolCalls = toNumber(evalSummary.avg_tool_calls);
    const avgLatencyMs = toNumber(evalSummary.avg_latency_ms);
    const p95LatencyMs = toNumber(evalSummary.p95_latency_ms);
    const costUsd = toNumber(evalSummary.estimated_cost_usd);
    const inputTokens = toNumber(evalSummary.total_input_tokens);
    const outputTokens = toNumber(evalSummary.total_output_tokens);
    const totalTokens = (inputTokens ?? 0) + (outputTokens ?? 0);
    const inputSharePct =
      totalTokens > 0 && inputTokens !== null ? Math.round((inputTokens / totalTokens) * 100) : null;
    const recordedAt =
      typeof evalSummary.recorded_at === 'string' && evalSummary.recorded_at.trim() !== ''
        ? new Date(evalSummary.recorded_at)
        : null;
    const recordedAtLabel =
      recordedAt && !Number.isNaN(recordedAt.getTime()) ? recordedAt.toLocaleString() : null;
    const rawResults = Array.isArray(evalSummary.results)
      ? evalSummary.results.filter(isEvalResultRow)
      : null;

    return {
      totalIntents,
      passed,
      passRatePct,
      violations,
      avgToolCalls,
      avgLatencyMs,
      p95LatencyMs,
      costUsd,
      inputTokens,
      outputTokens,
      inputSharePct,
      recordedAtLabel,
      results: rawResults,
    };
  }, [evalSummary]);

  const filterPills: Array<{ id: AuditFilter; label: string; count: number; accent: string }> = [
    { id: 'all', label: 'All', count: filterCounts.all, accent: 'bg-[#111827] text-white' },
    {
      id: 'tool_calls',
      label: 'Tool Calls',
      count: filterCounts.tool_calls,
      accent: 'bg-[#16A34A]/15 text-[#16A34A]',
    },
    {
      id: 'guardrail_blocks',
      label: 'Guardrail Blocks',
      count: filterCounts.guardrail_blocks,
      accent: 'bg-[#FC8019]/15 text-[#C2410C]',
    },
    {
      id: 'errors',
      label: 'Errors',
      count: filterCounts.errors,
      accent: 'bg-red-100 text-red-700',
    },
  ];

  return (
    <div className="h-full overflow-y-auto p-6 space-y-5 bg-[#FFF8F1]">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2
            className="text-2xl font-extrabold text-[#111827] flex items-center gap-2 tracking-tight"
            style={FONT_HEADING}
          >
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-[#FC8019]/12 border border-[#FC8019]/25">
              <Activity className="w-4 h-4 text-[#FC8019]" />
            </span>
            Genie <span className="text-[#FC8019]">Insights</span>
            <span className="text-sm font-bold text-[#64748B] tracking-normal">
              &amp; Evaluation Lab
            </span>
          </h2>
          <p className="text-xs text-[#64748B] mt-1">
            Live database audit telemetry, source attribution &amp; benchmark evidence
          </p>
        </div>
        <button
          type="button"
          onClick={load}
          disabled={loading}
          className="px-4 py-2 rounded-full bg-white border border-[#e7d9cb] hover:border-[#FC8019] text-xs font-bold text-[#111827] flex items-center gap-1.5 shadow-sm cursor-pointer transition disabled:opacity-60"
        >
          <RefreshCw className={`w-3.5 h-3.5 text-[#FC8019] ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {/* Error banner */}
      {error && (
        <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 flex items-center justify-between gap-3 text-xs text-red-800">
          <div className="flex items-center gap-2 min-w-0">
            <AlertCircle className="w-4 h-4 shrink-0 text-red-600" />
            <span className="truncate">{error}</span>
          </div>
          <button
            type="button"
            onClick={load}
            className="px-3 py-1 rounded-full bg-white border border-red-200 font-bold text-red-700 hover:bg-red-100 cursor-pointer shrink-0 transition"
          >
            Retry
          </button>
        </div>
      )}

      {/* Initial loading skeleton */}
      {loading && !data && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            {[0, 1, 2, 3].map((i) => (
              <div
                key={i}
                className="h-24 rounded-2xl bg-white/80 border border-[#f0e2d3] animate-pulse"
              />
            ))}
          </div>
          <div className="h-44 rounded-2xl bg-white/80 border border-[#f0e2d3] animate-pulse" />
          <div className="h-56 rounded-2xl bg-white/80 border border-[#f0e2d3] animate-pulse" />
        </div>
      )}

      {data && (
        <>
          {/* Live Telemetry Row */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-[#64748B]">
                <span className="w-2 h-2 rounded-full bg-[#16A34A]" />
                Live Session &amp; Audit Telemetry
              </div>
              <span className="text-[11px] font-medium text-[#75675b]">
                Showing last {recentEvents.length} events
              </span>
            </div>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="rounded-2xl bg-white border border-[#f0e2d3] p-4 shadow-sm">
                <div className="text-xs font-medium text-[#64748B]">Tool Executions</div>
                <div
                  className="text-3xl font-extrabold text-[#111827] mt-1"
                  style={FONT_HEADING}
                >
                  {data.total_tool_executions}
                </div>
              </div>
              <div className="rounded-2xl bg-white border border-[#f0e2d3] p-4 shadow-sm">
                <div className="text-xs font-medium text-[#64748B]">Guardrail Blocks</div>
                <div
                  className="text-3xl font-extrabold text-[#FC8019] mt-1"
                  style={FONT_HEADING}
                >
                  {data.total_guardrail_blocks}
                </div>
              </div>
              <div className="rounded-2xl bg-white border border-[#f0e2d3] p-4 shadow-sm">
                <div className="text-xs font-medium text-[#64748B]">Avg Tool Latency</div>
                <div
                  className="text-3xl font-extrabold text-[#16A34A] mt-1"
                  style={FONT_HEADING}
                >
                  {data.avg_tool_latency_ms}{' '}
                  <span className="text-sm font-bold text-[#64748B]">ms</span>
                </div>
              </div>
              <div className="rounded-2xl bg-white border border-[#f0e2d3] p-4 shadow-sm">
                <div className="text-xs font-medium text-[#64748B]">Recent Errors</div>
                <div
                  className={`text-3xl font-extrabold mt-1 ${
                    filterCounts.errors > 0 ? 'text-red-600' : 'text-[#16A34A]'
                  }`}
                  style={FONT_HEADING}
                >
                  {filterCounts.errors}
                </div>
              </div>
            </div>
          </div>

          {/* Evaluation Lab Section */}
          <div className="rounded-2xl bg-gradient-to-br from-[#fffaf5] via-[#FFF8F1] to-[#fdebd9] border border-[#f2d5b8] p-4 sm:p-5 space-y-4 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2 text-sm font-extrabold text-[#111827]" style={FONT_HEADING}>
                <FlaskConical className="w-4 h-4 text-[#FC8019]" />
                Evaluation Lab
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-white border border-[#e7cfa8] text-[10px] font-extrabold tracking-wide text-[#75675b]">
                  <History className="w-3 h-3 text-[#FC8019]" />
                  {strictSnapshot ? 'STRICT RUN SNAPSHOT' : 'HISTORICAL SNAPSHOT'}
                </span>
              </div>
              {evalMetrics?.recordedAtLabel && (
                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#75675b]">
                  <Clock className="w-3.5 h-3.5 text-[#FC8019]" />
                  Recorded {evalMetrics.recordedAtLabel}
                </span>
              )}
            </div>

            {evalMetrics ? (
              <>
                {/* Summary KPI Grid */}
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                  <div className="bg-white/90 rounded-xl p-3 border border-[#f0dcc5] space-y-1.5">
                    <div className="text-[11px] font-medium text-[#64748B]">Task Success</div>
                    <div className="text-lg font-extrabold text-[#111827]" style={FONT_HEADING}>
                      {evalMetrics.passed ?? '—'}/{evalMetrics.totalIntents ?? '—'}{' '}
                      {evalMetrics.passRatePct !== null && (
                        <span
                          className={`text-xs font-extrabold ${
                            evalMetrics.passRatePct >= 95 ? 'text-[#16A34A]' : 'text-[#FC8019]'
                          }`}
                        >
                          ({evalMetrics.passRatePct}%)
                        </span>
                      )}
                    </div>
                    {evalMetrics.passRatePct !== null && (
                      <div className="h-1.5 w-full rounded-full bg-[#f3e5d6] overflow-hidden">
                        <div
                          className="h-full rounded-full bg-[#16A34A] transition-all"
                          style={{ width: `${Math.max(0, Math.min(100, evalMetrics.passRatePct))}%` }}
                        />
                      </div>
                    )}
                  </div>

                  <div className="bg-white/90 rounded-xl p-3 border border-[#f0dcc5] space-y-1">
                    <div className="text-[11px] font-medium text-[#64748B]">
                      Constraint Violations
                    </div>
                    <div
                      className={`text-lg font-extrabold ${
                        (evalMetrics.violations ?? 0) === 0 ? 'text-[#16A34A]' : 'text-red-600'
                      }`}
                      style={FONT_HEADING}
                    >
                      {evalMetrics.violations ?? '—'}
                    </div>
                    <div className="text-[10px] font-semibold text-[#75675b]">
                      {(evalMetrics.violations ?? 0) === 0
                        ? 'Zero safety or policy breaches'
                        : 'Review failing intents'}
                    </div>
                  </div>

                  <div className="bg-white/90 rounded-xl p-3 border border-[#f0dcc5] space-y-1">
                    <div className="text-[11px] font-medium text-[#64748B]">Avg Tools / Intent</div>
                    <div className="text-lg font-extrabold text-[#111827]" style={FONT_HEADING}>
                      {evalMetrics.avgToolCalls ?? '—'}
                    </div>
                    <div className="text-[10px] font-semibold text-[#75675b]">
                      Multi-step orchestration avg
                    </div>
                  </div>

                  <div className="bg-white/90 rounded-xl p-3 border border-[#f0dcc5] space-y-1">
                    <div className="text-[11px] font-medium text-[#64748B]">Est. Token Cost</div>
                    <div className="text-lg font-extrabold text-[#111827]" style={FONT_HEADING}>
                      {formatCostUsd(evalMetrics.costUsd)}
                    </div>
                    <div className="text-[10px] font-semibold text-[#75675b]">
                      Across {evalMetrics.totalIntents ?? '—'} eval intents
                    </div>
                  </div>
                </div>

                {/* Compact Eval Comparison Readiness Strip */}
                <div className="rounded-xl bg-white/95 border border-[#ecd5bc] p-3 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#8d796b]">
                      Eval Comparison Readiness
                    </span>
                    {evalMetrics.inputSharePct !== null && (
                      <div className="flex items-center gap-2 text-[10px] font-semibold text-[#64748B]">
                        <span>In {evalMetrics.inputSharePct}%</span>
                        <div className="w-20 h-1.5 rounded-full bg-[#FC8019]/30 overflow-hidden flex">
                          <div
                            className="h-full bg-[#111827]"
                            style={{ width: `${evalMetrics.inputSharePct}%` }}
                          />
                          <div className="h-full bg-[#FC8019] flex-1" />
                        </div>
                        <span>Out {100 - evalMetrics.inputSharePct}%</span>
                      </div>
                    )}
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-7 gap-2 text-[11px]">
                    <div className="rounded-lg bg-[#FFF8F1] border border-[#f3e3d3] px-2.5 py-2">
                      <div className="text-[10px] text-[#64748B]">Total Intents</div>
                      <div className="font-extrabold text-[#111827] mt-0.5">
                        {evalMetrics.totalIntents ?? '—'}
                      </div>
                    </div>
                    <div className="rounded-lg bg-[#FFF8F1] border border-[#f3e3d3] px-2.5 py-2">
                      <div className="text-[10px] text-[#64748B]">Passed %</div>
                      <div className="font-extrabold text-[#16A34A] mt-0.5">
                        {evalMetrics.passRatePct !== null ? `${evalMetrics.passRatePct}%` : '—'}
                      </div>
                    </div>
                    <div className="rounded-lg bg-[#FFF8F1] border border-[#f3e3d3] px-2.5 py-2">
                      <div className="text-[10px] text-[#64748B]">Violations</div>
                      <div
                        className={`font-extrabold mt-0.5 ${
                          (evalMetrics.violations ?? 0) === 0 ? 'text-[#16A34A]' : 'text-red-600'
                        }`}
                      >
                        {evalMetrics.violations ?? '—'}
                      </div>
                    </div>
                    <div className="rounded-lg bg-[#FFF8F1] border border-[#f3e3d3] px-2.5 py-2">
                      <div className="text-[10px] text-[#64748B]">Avg Tool Calls</div>
                      <div className="font-extrabold text-[#111827] mt-0.5">
                        {evalMetrics.avgToolCalls ?? '—'}
                      </div>
                    </div>
                    <div className="rounded-lg bg-[#FFF8F1] border border-[#f3e3d3] px-2.5 py-2">
                      <div className="text-[10px] text-[#64748B]">Avg / P95 Latency</div>
                      <div className="font-extrabold text-[#111827] mt-0.5">
                        {formatLatency(evalMetrics.avgLatencyMs)} /{' '}
                        {formatLatency(evalMetrics.p95LatencyMs)}
                      </div>
                    </div>
                    <div className="rounded-lg bg-[#FFF8F1] border border-[#f3e3d3] px-2.5 py-2">
                      <div className="text-[10px] text-[#64748B]">Est. Cost</div>
                      <div className="font-extrabold text-[#111827] mt-0.5">
                        {formatCostUsd(evalMetrics.costUsd)}
                      </div>
                    </div>
                    <div className="rounded-lg bg-[#FFF8F1] border border-[#f3e3d3] px-2.5 py-2 col-span-2 sm:col-span-1">
                      <div className="text-[10px] text-[#64748B]">Token Split (In/Out)</div>
                      <div className="font-extrabold text-[#111827] mt-0.5">
                        {formatCompactCount(evalMetrics.inputTokens)} /{' '}
                        {formatCompactCount(evalMetrics.outputTokens)}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Optional Per-Intent Results Inspector (only shown when results array exists) */}
                {evalMetrics.results && evalMetrics.results.length > 0 ? (
                  <div className="rounded-xl bg-white border border-[#ecd5bc] overflow-hidden">
                    <button
                      type="button"
                      onClick={() => setShowResults((prev) => !prev)}
                      className="w-full px-3.5 py-2.5 flex items-center justify-between text-xs font-bold text-[#111827] hover:bg-[#fffaf5] cursor-pointer transition"
                    >
                      <span>
                        Inspect Snapshot Intents ({evalMetrics.results.length} rows from{' '}
                        <code className="text-[11px] text-[#C2410C]">{evalFile}</code>)
                      </span>
                      {showResults ? (
                        <ChevronUp className="w-4 h-4 text-[#64748B]" />
                      ) : (
                        <ChevronDown className="w-4 h-4 text-[#64748B]" />
                      )}
                    </button>
                    {showResults && (
                      <div className="border-t border-[#f3e3d3] max-h-60 overflow-y-auto divide-y divide-[#f5ece2]">
                        {evalMetrics.results.map((row, idx) => {
                          const passed = Boolean(row.passed);
                          const violationsCount = Array.isArray(row.violations)
                            ? row.violations.length
                            : 0;
                          const toolsCount = Array.isArray(row.tool_calls)
                            ? row.tool_calls.length
                            : 0;
                          const rowLatency = toNumber(row.latency_ms);
                          const rowIn = toNumber(row.usage?.input_tokens);
                          const rowOut = toNumber(row.usage?.output_tokens);
                          return (
                            <div
                              key={String(row.id ?? idx)}
                              className="px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px]"
                            >
                              <div className="flex items-center gap-2 min-w-0 flex-1">
                                <span
                                  className={`px-1.5 py-0.5 rounded-full font-extrabold shrink-0 ${
                                    passed
                                      ? 'bg-[#16A34A]/10 text-[#16A34A]'
                                      : 'bg-red-100 text-red-700'
                                  }`}
                                >
                                  #{String(row.id ?? idx + 1)} {passed ? 'PASS' : 'FAIL'}
                                </span>
                                <span className="text-[#111827] truncate">
                                  {typeof row.text === 'string' ? row.text : 'Untitled intent'}
                                </span>
                              </div>
                              <div className="flex items-center gap-2.5 text-[#64748B] font-mono shrink-0">
                                <span>{toolsCount} tools</span>
                                {violationsCount > 0 && (
                                  <span className="text-red-600 font-bold">
                                    {violationsCount} viol.
                                  </span>
                                )}
                                <span>{formatLatency(rowLatency)}</span>
                                {(rowIn !== null || rowOut !== null) && (
                                  <span>
                                    {formatCompactCount(rowIn)}/{formatCompactCount(rowOut)}
                                  </span>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="text-[11px] text-[#75675b]">
                    Aggregate metrics loaded from{' '}
                    <code className="px-1.5 py-0.5 rounded bg-white/80 border border-[#ecd5bc] text-[#111827]">
                      {evalFile}
                    </code>
                    . Per-intent trace rows appear automatically if the endpoint includes{' '}
                    <code className="px-1 py-0.5 rounded bg-white/80 border border-[#ecd5bc] text-[#111827]">
                      results
                    </code>
                    .
                  </div>
                )}
              </>
            ) : (
              <div className="rounded-xl bg-white/85 border border-[#ecd5bc] p-4 text-xs text-[#64748B]">
                No evaluation snapshot found at{' '}
                <code className="text-[#111827] font-semibold">{evalFile}</code>. Run
                the benchmark command below to populate this lab.
              </div>
            )}

            {/* Exact CLI Runner Strip */}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#111827] px-3.5 py-2.5 text-white">
              <div className="flex items-center gap-2 min-w-0 text-[11px]">
                <Terminal className="w-3.5 h-3.5 text-[#FC8019] shrink-0" />
                <span className="text-white/60 shrink-0 hidden sm:inline">Run 40-intent eval:</span>
                <code className="font-mono text-[#FDEBD9] truncate">{EVAL_CLI_COMMAND}</code>
              </div>
              <button
                type="button"
                onClick={handleCopyCommand}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/10 hover:bg-[#FC8019] text-[10px] font-bold text-white cursor-pointer transition shrink-0"
              >
                {copiedCmd ? (
                  <>
                    <Check className="w-3 h-3" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="w-3 h-3" />
                    Copy
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Security & Tool Audit Log */}
          <div className="rounded-2xl border border-[#f0e2d3] bg-white overflow-hidden shadow-sm">
            <div className="px-4 py-3 bg-[#fffaf5] border-b border-[#f0e2d3] space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-extrabold text-[#111827]" style={FONT_HEADING}>
                  Security &amp; Tool Audit Log
                </span>
                <span className="text-[11px] font-semibold text-[#64748B]">
                  {filteredEvents.length} of {recentEvents.length} events
                </span>
              </div>

              {/* Filter Pills */}
              <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter audit events">
                {filterPills.map((pill) => {
                  const isActive = activeFilter === pill.id;
                  return (
                    <button
                      key={pill.id}
                      type="button"
                      onClick={() => setActiveFilter(pill.id)}
                      aria-pressed={isActive}
                      className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold border cursor-pointer transition ${
                        isActive
                          ? 'bg-[#111827] text-white border-[#111827] shadow-sm'
                          : 'bg-white text-[#574d43] border-[#e7d9cb] hover:border-[#FC8019] hover:text-[#111827]'
                      }`}
                    >
                      <span>{pill.label}</span>
                      <span
                        className={`px-1.5 py-0.5 leading-none rounded-full text-[10px] font-extrabold ${
                          isActive ? 'bg-white/20 text-white' : pill.accent
                        }`}
                      >
                        {pill.count}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="divide-y divide-[#f5ece2] max-h-80 overflow-y-auto">
              {recentEvents.length === 0 ? (
                <div className="p-6 text-xs text-[#64748B] text-center">
                  No live tool or guardrail events recorded yet. Chat with Genie to populate the
                  audit trail.
                </div>
              ) : filteredEvents.length === 0 ? (
                <div className="p-6 text-xs text-[#64748B] text-center space-y-2">
                  <div>No events match the selected filter.</div>
                  <button
                    type="button"
                    onClick={() => setActiveFilter('all')}
                    className="px-3 py-1 rounded-full bg-[#FFF8F1] border border-[#e7d9cb] hover:border-[#FC8019] font-bold text-[#111827] cursor-pointer transition"
                  >
                    Show All Events
                  </button>
                </div>
              ) : (
                filteredEvents.map((ev) => {
                  const isMcp = ev.name.startsWith('mcp:');
                  const eventTime = formatEventTime(ev.created_at);
                  return (
                    <div
                      key={ev.id}
                      className="px-4 py-2.5 flex items-center justify-between gap-3 text-xs hover:bg-[#FFF8F1]/80 transition"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        {ev.status === 'blocked' ? (
                          <ShieldAlert className="w-4 h-4 text-[#FC8019] shrink-0" />
                        ) : ev.status === 'error' ? (
                          <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
                        ) : (
                          <CheckCircle2 className="w-4 h-4 text-[#16A34A] shrink-0" />
                        )}
                        <span
                          className={`px-1.5 py-0.5 rounded-md text-[10px] font-extrabold tracking-wide shrink-0 border ${
                            isMcp
                              ? 'bg-[#FC8019]/10 text-[#C2410C] border-[#FC8019]/25'
                              : 'bg-[#111827]/5 text-[#334155] border-[#111827]/10'
                          }`}
                        >
                          {isMcp ? 'MCP' : 'Agent'}
                        </span>
                        <span className="font-mono font-semibold text-[#111827] shrink-0">
                          {ev.name}
                        </span>
                        <span className="text-[#64748B] truncate">
                          {ev.detail || ev.event_type}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 shrink-0 text-[11px]">
                        {eventTime && (
                          <span className="hidden sm:inline text-[#94a3b8] font-mono text-[10px]">
                            {eventTime}
                          </span>
                        )}
                        <span className="text-[#64748B] font-mono">{ev.duration_ms}ms</span>
                        <span
                          className={`px-2.5 py-0.5 rounded-full font-bold ${
                            ev.status === 'blocked'
                              ? 'bg-[#FC8019]/15 text-[#C2410C]'
                              : ev.status === 'error'
                              ? 'bg-red-100 text-red-700'
                              : 'bg-[#16A34A]/10 text-[#16A34A]'
                          }`}
                        >
                          {ev.status}
                        </span>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
};
