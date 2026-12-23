import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  MapPin,
  Package,
  ReceiptText,
  RotateCcw,
  ShoppingBag,
  Sparkles,
  XCircle,
} from 'lucide-react';
import { api, intelligenceApi } from '../api';
import { cuisinePhoto } from '../foodPhotography';
import type { Cart, Order } from '../types';
import { OrderTracker } from './OrderTracker';

interface OrdersPageProps {
  token: string;
  orders: Order[];
  onOrdersChange: (orders: Order[]) => void;
  onCartUpdated: (cart: Cart) => void;
}

const HEADING_FONT = { fontFamily: "'Plus Jakarta Sans', sans-serif" };

function isActiveStatus(status: Order['status']): boolean {
  return status !== 'DELIVERED' && status !== 'CANCELLED';
}

function formatTimestamp(iso: string): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

function DietIndicator({ vegType, jainFriendly }: { vegType: string; jainFriendly?: boolean }) {
  const normalized = (vegType || '').toLowerCase();
  const isVeg = normalized === 'veg' || normalized === 'jain';
  const isEgg = normalized === 'eggetarian' || normalized === 'egg';

  const borderClass = isVeg
    ? 'border-[#16A34A]'
    : isEgg
    ? 'border-amber-500'
    : 'border-red-600';
  const dotClass = isVeg ? 'bg-[#16A34A]' : isEgg ? 'bg-amber-500' : 'bg-red-600';
  const label = jainFriendly
    ? 'Jain'
    : isVeg
    ? 'Veg'
    : isEgg
    ? 'Egg'
    : 'Non-Veg';

  return (
    <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#64748B]">
      <span
        className={`inline-flex h-3 w-3 items-center justify-center rounded-[3px] border ${borderClass} bg-white`}
        aria-hidden="true"
      >
        <span className={`h-1.5 w-1.5 rounded-full ${dotClass}`} />
      </span>
      {label}
    </span>
  );
}

function StatusBadge({ status }: { status: Order['status'] }) {
  const styles =
    status === 'DELIVERED'
      ? 'bg-[#16A34A]/10 text-[#16A34A] border-[#16A34A]/25'
      : status === 'CANCELLED'
      ? 'bg-red-50 text-red-700 border-red-200'
      : 'bg-[#FC8019]/10 text-[#c54d17] border-[#FC8019]/25';

  return (
    <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${styles}`}>
      {status.replaceAll('_', ' ')}
    </span>
  );
}

function sortByNewest(list: Order[]): Order[] {
  return [...list].sort((a, b) => {
    const tA = new Date(a.created_at).getTime();
    const tB = new Date(b.created_at).getTime();
    if (Number.isNaN(tA) || Number.isNaN(tB)) return 0;
    return tB - tA;
  });
}

export const OrdersPage: React.FC<OrdersPageProps> = ({
  token,
  orders,
  onOrdersChange,
  onCartUpdated,
}) => {
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const [reorderingId, setReorderingId] = useState<string | null>(null);
  const [cancellingId, setCancellingId] = useState<string | null>(null);
  const [orderFeedback, setOrderFeedback] = useState<
    Record<string, { type: 'success' | 'error'; message: string }>
  >({});

  const { activeOrders, pastOrders, completedCount, cancelledCount } = useMemo(() => {
    const active: Order[] = [];
    const past: Order[] = [];
    let completed = 0;
    let cancelled = 0;

    for (const order of orders) {
      if (isActiveStatus(order.status)) {
        active.push(order);
      } else {
        past.push(order);
        if (order.status === 'DELIVERED') completed += 1;
        if (order.status === 'CANCELLED') cancelled += 1;
      }
    }

    return {
      activeOrders: sortByNewest(active),
      pastOrders: sortByNewest(past),
      completedCount: completed,
      cancelledCount: cancelled,
    };
  }, [orders]);

  const toggleReceipt = (orderId: string) => {
    setExpandedIds((prev) => ({ ...prev, [orderId]: !prev[orderId] }));
  };

  const setFeedback = (orderId: string, type: 'success' | 'error', message: string) => {
    setOrderFeedback((prev) => ({ ...prev, [orderId]: { type, message } }));
  };

  const handleCancelOrder = async (orderId: string) => {
    if (cancellingId) return;
    setCancellingId(orderId);
    setOrderFeedback((prev) => {
      const next = { ...prev };
      delete next[orderId];
      return next;
    });
    try {
      const updated = await api.cancelOrder(token, orderId);
      onOrdersChange(orders.map((o) => (o.order_id === updated.order_id ? updated : o)));
      setFeedback(orderId, 'success', 'Order cancelled successfully.');
    } catch (e) {
      setFeedback(orderId, 'error', (e as Error).message || 'Could not cancel this order.');
    } finally {
      setCancellingId(null);
    }
  };

  const handleReorder = async (order: Order) => {
    if (reorderingId || order.items.length === 0) return;
    setReorderingId(order.order_id);
    setOrderFeedback((prev) => {
      const next = { ...prev };
      delete next[order.order_id];
      return next;
    });

    const dishIds = order.items.map((item) => item.dish_id);
    try {
      const updatedCart = await intelligenceApi.addComboToCart(token, dishIds, false);
      onCartUpdated(updatedCart);
      setFeedback(
        order.order_id,
        'success',
        `Added ${order.items.length} ${order.items.length === 1 ? 'item' : 'items'} from ${order.restaurant_name} to your basket.`
      );
    } catch (e) {
      const msg = (e as Error).message || 'Reorder failed.';
      if (/another restaurant/i.test(msg)) {
        const confirmed = window.confirm(
          `Your basket currently has items from another restaurant. Replace it with your order from ${order.restaurant_name}?`
        );
        if (confirmed) {
          try {
            const replacedCart = await intelligenceApi.addComboToCart(token, dishIds, true);
            onCartUpdated(replacedCart);
            setFeedback(
              order.order_id,
              'success',
              `Basket replaced with your reorder from ${order.restaurant_name}.`
            );
          } catch (retryErr) {
            setFeedback(
              order.order_id,
              'error',
              (retryErr as Error).message || 'Could not reorder items. A dish may be blocked or the restaurant may be closed.'
            );
          }
        }
      } else {
        setFeedback(order.order_id, 'error', msg);
      }
    } finally {
      setReorderingId(null);
    }
  };

  const renderOrderDetails = (order: Order) => {
    const isExpanded = Boolean(expandedIds[order.order_id]);
    const feedback = orderFeedback[order.order_id];
    const totalQty = order.items.reduce((sum, item) => sum + item.quantity, 0);

    return (
      <div className="space-y-3">
        {feedback && (
          <div
            role={feedback.type === 'error' ? 'alert' : 'status'}
            className={`flex items-start gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-medium ${
              feedback.type === 'error'
                ? 'border-red-200 bg-red-50 text-red-700'
                : 'border-[#16A34A]/25 bg-[#16A34A]/10 text-[#15803D]'
            }`}
          >
            {feedback.type === 'error' ? (
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            ) : (
              <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            )}
            <span>{feedback.message}</span>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#f0e2d3] pt-3">
          <button
            type="button"
            aria-expanded={isExpanded}
            onClick={() => toggleReceipt(order.order_id)}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-[#e7d9cb] bg-white px-3.5 py-1.5 text-xs font-bold text-[#111827] transition hover:border-[#FC8019]/60 hover:bg-[#FFF8F1]"
          >
            <ReceiptText className="h-3.5 w-3.5 text-[#FC8019]" />
            <span>
              {isExpanded ? 'Hide Receipt' : 'View Receipt'} ({totalQty}{' '}
              {totalQty === 1 ? 'item' : 'items'})
            </span>
            {isExpanded ? (
              <ChevronUp className="h-3.5 w-3.5 text-[#64748B]" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5 text-[#64748B]" />
            )}
          </button>

          <button
            type="button"
            disabled={reorderingId === order.order_id || order.items.length === 0}
            onClick={() => handleReorder(order)}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-[#FC8019] px-4 py-1.5 text-xs font-bold text-white shadow-sm shadow-[#FC8019]/25 transition hover:bg-[#e56d0f] disabled:cursor-not-allowed disabled:opacity-55"
          >
            <RotateCcw
              className={`h-3.5 w-3.5 ${reorderingId === order.order_id ? 'animate-spin' : ''}`}
            />
            {reorderingId === order.order_id ? 'Reordering...' : '1-Click Reorder'}
          </button>
        </div>

        {isExpanded && (
          <div className="space-y-3 rounded-2xl border border-[#f0e2d3] bg-[#FFF8F1] p-4">
            <div className="text-[11px] font-bold uppercase tracking-wider text-[#FC8019]">
              Itemized Receipt
            </div>

            <div className="divide-y divide-[#f0e2d3]">
              {order.items.map((item) => {
                const photo = cuisinePhoto(item.name, undefined, item.veg_type);
                return (
                  <div
                    key={`${order.order_id}-${item.dish_id}`}
                    className="flex items-center gap-3 py-2.5 first:pt-0 last:pb-0"
                  >
                    <img
                      src={photo.url}
                      alt={item.name}
                      loading="lazy"
                      className="h-11 w-11 shrink-0 rounded-full border-2 border-white object-cover shadow-sm"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-xs font-bold text-[#111827]">{item.name}</div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-[#64748B]">
                        <DietIndicator vegType={item.veg_type} jainFriendly={item.jain_friendly} />
                        <span>•</span>
                        <span>
                          ₹{item.unit_price} × {item.quantity}
                        </span>
                      </div>
                    </div>
                    <div className="shrink-0 text-xs font-extrabold text-[#111827]">
                      ₹{item.line_total}
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="flex items-center justify-between border-t border-dashed border-[#e5d2bf] pt-2.5 text-sm font-extrabold text-[#111827]">
              <span>Order Total</span>
              <span className="text-[#c54d17]">₹{order.total_amount}</span>
            </div>

            <div className="grid grid-cols-1 gap-2 border-t border-[#f0e2d3] pt-2.5 text-[11px] text-[#574d43] sm:grid-cols-2">
              <div className="flex items-start gap-1.5">
                <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#FC8019]" />
                <div>
                  <div className="font-bold text-[#111827]">Delivery Address</div>
                  <div className="leading-relaxed">{order.delivery_address || '—'}</div>
                </div>
              </div>

              <div className="flex items-start gap-1.5">
                <Clock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#FC8019]" />
                <div className="space-y-0.5">
                  <div>
                    <span className="font-bold text-[#111827]">Placed:</span>{' '}
                    {formatTimestamp(order.created_at)}
                  </div>
                  <div>
                    <span className="font-bold text-[#111827]">Updated:</span>{' '}
                    {formatTimestamp(order.updated_at)}
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-6 p-6 sm:p-7" style={HEADING_FONT}>
      {/* Summary Header */}
      <div className="rounded-3xl border border-[#f2d5b8] bg-gradient-to-br from-[#FFF8F1] via-[#fdebd9] to-[#fbdcc0] p-6 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-1.5 rounded-full border border-[#FC8019]/25 bg-white/80 px-3 py-1 text-[10px] font-extrabold uppercase tracking-wider text-[#FC8019]">
              <Sparkles className="h-3 w-3" />
              Order History &amp; Reorder
            </div>
            <h2 className="mt-2.5 text-2xl font-extrabold tracking-tight text-[#111827] sm:text-3xl">
              Your <span className="text-[#FC8019]">Orders</span>
            </h2>
            <p className="mt-1 text-xs text-[#64748B]">
              Track live deliveries, inspect itemized receipts, and reorder safely in one click.
            </p>
          </div>

          <div className="flex flex-wrap gap-2.5">
            <div className="min-w-[84px] rounded-2xl border border-[#f0dac4] bg-white/90 px-4 py-2.5 text-center shadow-sm">
              <div className="text-xl font-extrabold text-[#111827]">{orders.length}</div>
              <div className="text-[10px] font-bold uppercase tracking-wider text-[#64748B]">
                Total
              </div>
            </div>
            <div className="min-w-[84px] rounded-2xl border border-[#FC8019]/25 bg-white/90 px-4 py-2.5 text-center shadow-sm">
              <div className="text-xl font-extrabold text-[#FC8019]">{activeOrders.length}</div>
              <div className="text-[10px] font-bold uppercase tracking-wider text-[#64748B]">
                Active
              </div>
            </div>
            <div className="min-w-[84px] rounded-2xl border border-[#16A34A]/25 bg-white/90 px-4 py-2.5 text-center shadow-sm">
              <div className="text-xl font-extrabold text-[#16A34A]">{completedCount}</div>
              <div className="text-[10px] font-bold uppercase tracking-wider text-[#64748B]">
                Completed
              </div>
            </div>
            {cancelledCount > 0 && (
              <div className="min-w-[84px] rounded-2xl border border-red-200 bg-white/90 px-4 py-2.5 text-center shadow-sm">
                <div className="text-xl font-extrabold text-red-600">{cancelledCount}</div>
                <div className="text-[10px] font-bold uppercase tracking-wider text-[#64748B]">
                  Cancelled
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Empty State */}
      {orders.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-3xl border border-dashed border-[#e5cdb7] bg-[#FFF8F1] px-6 py-14 text-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-full bg-[#FC8019]/10 text-[#FC8019]">
            <ShoppingBag className="h-7 w-7" />
          </div>
          <h3 className="mt-4 text-lg font-extrabold text-[#111827]">No orders yet</h3>
          <p className="mt-1.5 max-w-sm text-xs leading-relaxed text-[#64748B]">
            Once you place an order through Genie or Smart Match, live tracking, itemized receipts,
            and 1-click safe reordering will appear right here.
          </p>
        </div>
      ) : (
        <div className="space-y-6">
          {/* Active Orders */}
          {activeOrders.length > 0 && (
            <section className="space-y-3" aria-label="Active orders">
              <div className="flex items-center justify-between">
                <h3 className="flex items-center gap-2 text-base font-extrabold text-[#111827]">
                  <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-[#FC8019]" />
                  Active Orders
                </h3>
                <span className="rounded-full bg-[#FC8019]/10 px-2.5 py-0.5 text-[11px] font-bold text-[#c54d17]">
                  {activeOrders.length} live
                </span>
              </div>

              <div className="space-y-4">
                {activeOrders.map((order) => (
                  <div
                    key={order.order_id}
                    className="space-y-3 rounded-2xl border border-[#f2d5b8] bg-white p-4 shadow-sm"
                  >
                    <OrderTracker
                      order={order}
                      onCancel={cancellingId === order.order_id ? undefined : handleCancelOrder}
                    />
                    {cancellingId === order.order_id && (
                      <div className="text-[11px] font-semibold text-[#c54d17]">
                        Cancelling order...
                      </div>
                    )}
                    {renderOrderDetails(order)}
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Past Orders */}
          {pastOrders.length > 0 && (
            <section className="space-y-3" aria-label="Past orders">
              <div className="flex items-center justify-between">
                <h3 className="flex items-center gap-2 text-base font-extrabold text-[#111827]">
                  <Package className="h-4 w-4 text-[#FC8019]" />
                  Past Orders
                </h3>
                <span className="text-[11px] font-semibold text-[#64748B]">
                  {pastOrders.length} {pastOrders.length === 1 ? 'order' : 'orders'}
                </span>
              </div>

              <div className="space-y-3.5">
                {pastOrders.map((order) => {
                  const leadItem = order.items[0];
                  const thumb = leadItem
                    ? cuisinePhoto(leadItem.name, undefined, leadItem.veg_type)
                    : null;

                  return (
                    <article
                      key={order.order_id}
                      className="space-y-3 rounded-2xl border border-[#f0e2d3] bg-gradient-to-b from-[#fffaf5] to-white p-4 shadow-sm transition hover:border-[#f4c49c]"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="flex min-w-0 items-center gap-3">
                          {thumb ? (
                            <div className="flex -space-x-4 shrink-0">
                              {order.items.slice(0, 2).map((item) => (
                                <img
                                  key={`${order.order_id}-preview-${item.dish_id}`}
                                  src={cuisinePhoto(item.name, undefined, item.veg_type).url}
                                  alt={item.name}
                                  loading="lazy"
                                  className="h-12 w-12 rounded-full border-2 border-white object-cover shadow-sm"
                                />
                              ))}
                            </div>
                          ) : (
                            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[#FFF8F1] text-[#FC8019]">
                              <Package className="h-5 w-5" />
                            </div>
                          )}

                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <h4 className="truncate text-sm font-extrabold text-[#111827]">
                                {order.restaurant_name}
                              </h4>
                              <StatusBadge status={order.status} />
                            </div>
                            <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-[#64748B]">
                              <span className="font-mono text-[10px]">{order.order_id}</span>
                              <span>·</span>
                              <span>{formatTimestamp(order.created_at)}</span>
                            </div>
                            {order.items.length > 0 && (
                              <div className="mt-0.5 truncate text-[11px] text-[#574d43]">
                                {order.items.map((i) => `${i.quantity}× ${i.name}`).join(', ')}
                              </div>
                            )}
                          </div>
                        </div>

                        <div className="text-right">
                          <div className="text-lg font-extrabold text-[#111827]">
                            ₹{order.total_amount}
                          </div>
                          <div className="mt-0.5 flex items-center justify-end gap-1 text-[10px] font-semibold">
                            {order.status === 'DELIVERED' ? (
                              <span className="inline-flex items-center gap-1 text-[#16A34A]">
                                <CheckCircle2 className="h-3 w-3" />
                                Delivered
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-red-600">
                                <XCircle className="h-3 w-3" />
                                Cancelled
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      {renderOrderDetails(order)}
                    </article>
                  );
                })}
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
};
