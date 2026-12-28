import React, { useState } from "react";
import AmountsPasswordModal from "../AmountsPasswordModal";
import { formatAmount } from "../LedgerTotals";

// المصاريف جاية من الدفتر، فبتظهر بنفس الباسورد بتاعه
export default function NetProfit({ summary, expenseTitles, visible, setVisible }) {
  const [asking, setAsking] = useState(false);
  const netColor = visible && summary.net < 0 ? "text-red-600 dark:text-red-400" : "text-green-600 dark:text-green-400";

  return (
    <div className="bg-white dark:bg-gray-800 p-6 rounded-2xl shadow-sm border border-gray-100 dark:border-gray-700 mb-8">
      <div className="flex flex-wrap justify-between items-center gap-3 mb-4">
        <h3 className="text-lg font-black text-gray-800 dark:text-white">صافي الربح بعد المصاريف</h3>
        <button type="button" onClick={() => (visible ? setVisible(false) : setAsking(true))} className="bg-gray-200 dark:bg-gray-700 text-gray-700 dark:text-gray-200 rounded-xl font-black px-4 py-2 text-sm">
          {visible ? "إخفاء الأرقام" : "إظهار الأرقام"}
        </button>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 font-bold text-sm text-gray-500 dark:text-gray-400">
        <p>ربح المبيعات<strong className="block text-2xl text-gray-800 dark:text-white">{summary.profit.toLocaleString()} ج</strong></p>
        <p>المصاريف من الدفتر<strong className="block text-2xl text-red-600 dark:text-red-400">{formatAmount(summary.expenses, visible)}</strong></p>
        <p>الصافي<strong className={`block text-2xl ${netColor}`}>{formatAmount(summary.net, visible)}</strong></p>
      </div>
      {visible && (
        <div className="mt-4 pt-4 border-t border-gray-100 dark:border-gray-700 text-sm font-bold text-gray-600 dark:text-gray-300 space-y-1">
          {expenseTitles.length === 0 && <p>مفيش مصاريف مسجلة في الدفتر في الفترة دي.</p>}
          {expenseTitles.map(({ title, amount }) => (
            <p key={title} className="flex justify-between max-w-md"><span>{title}</span><span>{amount.toLocaleString()} ج</span></p>
          ))}
          {summary.goods > 0 && (
            <p className="text-gray-500 dark:text-gray-400 pt-2">شراء البضاعة ({summary.goods.toLocaleString()} ج) مش مخصوم هنا، لأن تكلفة كل قطعة بتتخصم وقت بيعها.</p>
          )}
        </div>
      )}
      <AmountsPasswordModal show={asking} onCancel={() => setAsking(false)} onUnlock={() => { setVisible(true); setAsking(false); }} />
    </div>
  );
}
