import React from 'react';
import { ShieldCheck, AlertTriangle, Lock } from 'lucide-react';
import type { ShieldStatus } from '../types';

export const SafetyShield: React.FC<{ shield: ShieldStatus | null }> = ({ shield }) => {
  if (!shield) return null;

  return (
    <div className="rounded-2xl border border-[#16A34A]/25 bg-white p-3.5 shadow-sm space-y-2.5">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-1.5 font-bold text-xs text-[#111827]">
          <ShieldCheck className="w-4 h-4 text-[#16A34A]" />
          Genie Safety Shield
        </div>
        <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-[#16A34A]/10 text-[#16A34A]">
          LIVE GUARD
        </span>
      </div>

      <div className="space-y-1.5">
        {shield.checks.map((c) => (
          <div key={c.key} className="flex items-start justify-between gap-2 text-[11px]">
            <span className="text-[#64748B] shrink-0">{c.label}</span>
            <span
              className={`font-medium text-right ${
                c.status === 'verified'
                  ? 'text-[#16A34A]'
                  : c.status === 'warning'
                  ? 'text-amber-600'
                  : 'text-red-600'
              }`}
            >
              {c.detail}
            </span>
          </div>
        ))}
      </div>

      {shield.awaiting_confirmation && (
        <div className="flex items-center gap-1.5 text-[11px] bg-[#FFF7ED] border border-[#FC8019]/30 text-[#111827] rounded-lg px-2.5 py-1.5 font-medium">
          <Lock className="w-3.5 h-3.5 text-[#FC8019] shrink-0" />
          Order placement locked until authorized
        </div>
      )}

      <div className="flex items-start gap-1 text-[10px] text-[#64748B] pt-1 border-t border-stone-100">
        <AlertTriangle className="w-3 h-3 shrink-0 mt-0.5 text-amber-500" />
        <span>{shield.allergen_disclaimer}</span>
      </div>
    </div>
  );
};
