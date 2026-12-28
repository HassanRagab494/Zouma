import React from "react";
import { monthOf, monthPeriod } from "../../utils/profitReport";

export const formatMonth = (month) => {
  const [year, number] = month.split("-").map(Number);
  return new Date(year, number - 1, 1).toLocaleDateString("ar-EG", { month: "long", year: "numeric" });
};

const samePeriod = (a, b) => a.from === b.from && a.to === b.to;
const inputClass = "bg-gray-50 dark:bg-gray-900 border-2 border-gray-200 dark:border-gray-700 text-gray-800 dark:text-white rounded-xl px-3 py-2 outline-none focus:border-blue-500 transition-colors font-bold";

export default function PeriodFilter({ period, setPeriod, months }) {
  const selectedMonth = monthOf(period.from);
  const isMonth = selectedMonth && samePeriod(period, monthPeriod(selectedMonth));
  const value = !period.from && !period.to ? "ALL" : isMonth ? selectedMonth : "CUSTOM";
  const options = isMonth && !months.includes(selectedMonth) ? [selectedMonth, ...months] : months;

  const pick = (choice) => {
    if (choice === "ALL") setPeriod({ from: "", to: "" });
    else if (choice !== "CUSTOM") setPeriod(monthPeriod(choice));
  };

  return (
    <div className="bg-white dark:bg-gray-800 p-3 rounded-2xl shadow-sm border border-gray-100 dark:border-gray-700 flex flex-wrap items-center gap-3 w-full lg:w-auto transition-colors duration-300 font-bold text-sm text-gray-500 dark:text-gray-400">
      <select aria-label="الشهر" value={value} onChange={(e) => pick(e.target.value)} className={inputClass}>
        <option value="ALL">كل الفترات</option>
        {value === "CUSTOM" && <option value="CUSTOM">فترة محددة</option>}
        {options.map((month) => <option key={month} value={month}>{formatMonth(month)}</option>)}
      </select>
      <label className="flex items-center gap-2">من
        <input type="date" value={period.from} max={period.to || undefined} onChange={(e) => setPeriod({ ...period, from: e.target.value })} className={inputClass} />
      </label>
      <label className="flex items-center gap-2">إلى
        <input type="date" value={period.to} min={period.from || undefined} onChange={(e) => setPeriod({ ...period, to: e.target.value })} className={inputClass} />
      </label>
    </div>
  );
}
