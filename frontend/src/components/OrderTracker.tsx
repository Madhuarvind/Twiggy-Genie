import React from 'react';
import { Clock, CheckCircle2, XCircle, ChefHat, Bike } from 'lucide-react';
import type { Order } from '../types';

const STAGES = ['PLACED', 'ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY', 'DELIVERED'] as const;

export const OrderTracker: React.FC<{
  order: Order;
  onCancel?: (orderId: string) => void;
}> = ({ order, onCancel }) => {
  const currentIdx = STAGES.indexOf(order.status as (typeof STAGES)[number]);
  const isCancelled = order.status === 'CANCELLED';
  const canCancel = ['PLACED', 'ACCEPTED', 'PREPARING'].includes(order.status);

  return (
    <div className="rounded-xl border border-stone-200 bg-white p-3.5 shadow-sm space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <div>
          <div className="text-xs font-mono text-stone-500">{order.order_id}</div>
          <div className="text-sm font-semibold text-stone-900">{order.restaurant_name}</div>
        </div>
        <span
          className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${
            isCancelled
              ? 'bg-red-100 text-red-700'
              : order.status === 'DELIVERED'
              ? 'bg-emerald-100 text-emerald-700'
              : 'bg-orange-100 text-orange-700'
          }`}
        >
          {order.status.replaceAll('_', ' ')}
        </span>
      </div>

      {!isCancelled && (
        <div className="grid grid-cols-5 gap-1 pt-1">
          {STAGES.map((s, idx) => {
            const done = idx <= currentIdx;
            return (
              <div key={s} className="space-y-1">
                <div className={`h-1.5 rounded-full transition-all ${done ? 'bg-orange-500' : 'bg-stone-200'}`} />
                <div className={`text-[9px] truncate ${done ? 'text-stone-800 font-medium' : 'text-stone-400'}`}>
                  {s.replaceAll('_', ' ')}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <div className="flex items-center justify-between text-xs text-stone-600 pt-1 border-t border-stone-100">
        <div className="flex items-center gap-1.5">
          {order.status === 'DELIVERED' ? (
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
          ) : order.status === 'OUT_FOR_DELIVERY' ? (
            <Bike className="w-3.5 h-3.5 text-orange-600" />
          ) : order.status === 'PREPARING' ? (
            <ChefHat className="w-3.5 h-3.5 text-orange-600" />
          ) : isCancelled ? (
            <XCircle className="w-3.5 h-3.5 text-red-600" />
          ) : (
            <Clock className="w-3.5 h-3.5 text-orange-500" />
          )}
          <span>
            {order.status === 'DELIVERED'
              ? 'Delivered'
              : isCancelled
              ? 'Cancelled'
              : `ETA ~${order.eta_minutes} mins`}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <span className="font-semibold text-stone-900">₹{order.total_amount}</span>
          {canCancel && onCancel && (
            <button
              type="button"
              onClick={() => onCancel(order.order_id)}
              className="text-red-600 hover:underline font-medium cursor-pointer"
            >
              Cancel
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
