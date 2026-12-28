import React from "react";
import { formatAmount } from "../LedgerTotals";
import { formatMonth } from "./PeriodFilter";

export default function MonthlyProfits({ months, visible, onPick }) {
  if (months.length === 0) return null;
  return (
    <div className="bg-white dark:bg-gray-800 rounded-3xl shadow-sm border border-gray-100 dark:border-gray-700 overflow-hidden mb-8">
      <h3 className="p-4 md:p-6 text-lg font-black text-gray-800 dark:text-white border-b border-gray-100 dark:border-gray-700">الأرباح شهر بشهر</h3>
      <div className="overflow-x-auto max-h-80 custom-scrollbar">
        <table className="mobile-cards min-w-full text-center whitespace-nowrap text-sm font-bold">
          <thead className="bg-gray-50 dark:bg-gray-900 text-gray-500 dark:text-gray-400 text-[11px] sticky top-0">
            <tr>{["الشهر", "المبيعات", "المرتجعات", "تكلفة البضاعة", "ربح المبيعات", "المصاريف", "الصافي"].map((title) => <th key={title} className="px-4 py-3">{title}</th>)}</tr>
          </thead>
          <tbody className="divide-y divide-gray-100 dark:divide-gray-700 text-gray-700 dark:text-gray-200">
            {months.map((m) => (
              <tr key={m.month}>
                <td className="px-4 py-3"><button onClick={() => onPick(m.month)} className="text-blue-600 dark:text-blue-400 hover:underline">{formatMonth(m.month)}</button></td>
                <td data-label="المبيعات" className="max-md:col-span-2 px-4 py-3">{m.revenue.toLocaleString()}</td>
                <td data-label="المرتجعات" className="max-md:col-span-2 px-4 py-3 text-orange-600 dark:text-orange-400">{m.returned.toLocaleString()}</td>
                <td data-label="تكلفة البضاعة" className="max-md:col-span-2 px-4 py-3">{m.cost.toLocaleString()}</td>
                <td data-label="ربح المبيعات" className="max-md:col-span-2 px-4 py-3">{m.profit.toLocaleString()}</td>
                <td data-label="المصاريف" className="max-md:col-span-2 px-4 py-3 text-red-600 dark:text-red-400">{formatAmount(m.expenses, visible)}</td>
                <td data-label="الصافي" className={`max-md:col-span-2 px-4 py-3 font-black ${visible && m.net < 0 ? "text-red-600 dark:text-red-400" : "text-green-600 dark:text-green-400"}`}>{formatAmount(m.net, visible)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
