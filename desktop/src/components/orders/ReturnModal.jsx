import React, { useMemo, useState } from "react";
import TailwindModal from "./TailwindModal";
import { confirmAction } from "../Feedback";
import { createProductLookup, round2, toNumber } from "../../utils/orderAccounting";
import { previewReturn, suggestedRefund } from "../../utils/orderReturns";

const money = (value) => `${toNumber(value).toLocaleString()} ج`;

export default function ReturnModal({ client, order, products, onClose, onSave, onCancelReturn }) {
  const items = order.items || [];
  const returns = order.returns || [];
  const [quantities, setQuantities] = useState(() => items.map(() => 0));
  const [typedRefund, setTypedRefund] = useState(null); // null = المبلغ المقترح
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const lines = quantities.map((qty, index) => ({ index, qty })).filter(({ qty }) => qty > 0);
  const findProduct = useMemo(() => createProductLookup(products), [products]);
  const { total } = previewReturn(order, lines, findProduct);
  const paid = toNumber(order.paidAmount);
  const refund = typedRefund ?? suggestedRefund(order, total);
  const balance = round2(toNumber(order.total) - total - (paid - toNumber(refund)));

  const setQty = (index, value) => {
    const max = toNumber(items[index].qty) || 1;
    const qty = Math.min(Math.max(toNumber(value), 0), max);
    setQuantities((prev) => prev.map((q, i) => (i === index ? qty : q)));
    setTypedRefund(null);
  };

  const run = async (action) => {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await action();
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  const cancel = async (record) => {
    if (!(await confirmAction({ title: "إلغاء المرتجع؟", text: "البضاعة هتتخصم من المخزون تاني، والفلوس اللي رجعت هتتحسب مدفوعة.", confirmLabel: "إلغاء المرتجع" }))) return;
    run(() => onCancelReturn(record.id));
  };

  const footer = items.length > 0 && (
    <button
      disabled={busy || lines.length === 0}
      onClick={() => run(() => onSave({ lines, refund: toNumber(refund) }))}
      className="w-full bg-orange-600 hover:bg-orange-700 disabled:opacity-50 text-white px-4 py-3 rounded-xl font-bold shadow-md transition-all"
    >
      تسجيل المرتجع
    </button>
  );

  return (
    <TailwindModal show onClose={onClose} title={`مرتجع من ${client.name || "العميل"}`} footer={footer}>
      <div className="space-y-5 text-gray-800 dark:text-gray-100">
        {items.length > 0 && (
          <>
            <div className="flex justify-between items-center gap-3">
              <p className="text-sm font-bold text-gray-500 dark:text-gray-400">أوردر {order.date}. اكتب الكمية اللي رجعت من كل صنف.</p>
              <button
                onClick={() => { setQuantities(items.map((i) => toNumber(i.qty) || 1)); setTypedRefund(null); }}
                className="shrink-0 bg-orange-50 dark:bg-orange-900/20 text-orange-600 dark:text-orange-400 px-4 py-2 rounded-lg text-sm font-black"
              >
                رجّع الأوردر كله
              </button>
            </div>

            <ul className="space-y-2">
              {items.map((item, index) => (
                <li key={index} className="flex items-center gap-3 bg-gray-50 dark:bg-gray-800 p-3 rounded-xl">
                  <div className="flex-1 font-bold text-sm">
                    {item.name || "صنف"}
                    <span className="block text-xs text-gray-500 dark:text-gray-400">
                      في الأوردر {item.qty || 1}، بسعر {money(item.price)}
                      {!item.productId && ". الصنف ده مش مربوط بالمخزون، فالكمية مش هترجع لوحدها"}
                    </span>
                  </div>
                  <input
                    type="number" min="0" max={toNumber(item.qty) || 1}
                    aria-label={`الكمية الراجعة من ${item.name || "الصنف"}`}
                    className="w-20 border-2 border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 p-2 rounded-lg text-center font-black outline-none focus:border-orange-500"
                    value={quantities[index]}
                    onFocus={(e) => e.target.select()}
                    onChange={(e) => setQty(index, e.target.value)}
                  />
                </li>
              ))}
            </ul>

            <div className="bg-orange-50 dark:bg-orange-900/10 border border-orange-100 dark:border-orange-900/30 p-4 rounded-2xl space-y-3 font-bold text-sm">
              <div className="flex justify-between"><span>قيمة المرتجع بعد الخصم</span><span className="font-black">{money(total)}</span></div>
              <label className="flex justify-between items-center gap-3">
                <span>هترجّع للعميل كاش كام؟</span>
                <input
                  type="number" min="0" max={paid}
                  className="w-28 border-2 border-orange-200 dark:border-orange-800/50 bg-white dark:bg-gray-900 p-2 rounded-lg text-center font-black outline-none focus:border-orange-500"
                  value={refund}
                  onChange={(e) => setTypedRefund(e.target.value)}
                />
              </label>
              <div className="flex justify-between border-t border-orange-100 dark:border-orange-900/30 pt-3">
                <span>{balance < 0 ? "رصيد هيفضل للعميل عندك" : "الباقي على العميل بعد المرتجع"}</span>
                <span className="font-black">{money(Math.abs(balance))}</span>
              </div>
            </div>
          </>
        )}

        {error && <p role="alert" className="text-sm font-bold text-red-600 dark:text-red-400">{error}</p>}

        {returns.length > 0 && (
          <div>
            <h3 className="font-black mb-2">مرتجعات اتسجلت على الأوردر</h3>
            <ul className="space-y-2">
              {returns.map((record) => (
                <li key={record.id} className="flex items-center justify-between gap-3 bg-gray-50 dark:bg-gray-800 p-3 rounded-xl text-sm font-bold">
                  <span>
                    {record.date}: {record.items.map((i) => `${i.name} (x${i.qty})`).join(" + ")}
                    <span className="block text-xs text-gray-500 dark:text-gray-400">قيمته {money(record.total)}، ورجع كاش {money(record.refund)}</span>
                  </span>
                  <button disabled={busy} onClick={() => cancel(record)} className="shrink-0 text-red-500 text-xs font-bold px-2 py-1.5">إلغاء المرتجع</button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </TailwindModal>
  );
}
