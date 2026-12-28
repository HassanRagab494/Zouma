import React, { useCallback, useEffect, useMemo, useState } from "react";
import { repositories } from "../repositories";
import { useLocalDatabaseChange } from "../hooks/useLocalDatabaseChange";
import { expandLedgerPayments } from "../utils/orderAccounting";
import LedgerTotals, { formatAmount } from "../components/LedgerTotals";
import { confirmAction, notify } from "../components/Feedback";

const emptyForm = { title: "", type: "expense", amount: "", note: "" };

function getEntryDate(value) {
  if (!value) return null;
  const date = value?.toDate ? value.toDate() : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function formatDate(value) {
  const date = getEntryDate(value);
  return date ? date.toLocaleString("ar-EG") : "—";
}

function getMonthKey(value) {
  const date = getEntryDate(value);
  if (!date) return "UNKNOWN";
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

function formatMonth(key) {
  if (key === "UNKNOWN") return "بدون تاريخ";
  const [year, month] = key.split("-").map(Number);
  return new Date(year, month - 1, 1).toLocaleDateString("ar-EG", { month: "long", year: "numeric" });
}

export default function LedgerPage() {
  const [entries, setEntries] = useState([]);
  const [form, setForm] = useState(emptyForm);
  const [filter, setFilter] = useState("ALL");
  const [monthFilter, setMonthFilter] = useState(() => getMonthKey(new Date()));
  const [editingId, setEditingId] = useState(null);
  const [loading, setLoading] = useState(true);
  // kept in memory only, so leaving or refreshing the page hides the amounts again
  const [amountsVisible, setAmountsVisible] = useState(false);
  const [askingPassword, setAskingPassword] = useState(false);

  const fetchEntries = useCallback(async () => {
    try {
      const rows = expandLedgerPayments(await repositories.ledger.getAll());
      rows.sort((x, y) => (getEntryDate(y.createdAt)?.getTime() || 0) - (getEntryDate(x.createdAt)?.getTime() || 0));
      setEntries(rows);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchEntries(); }, [fetchEntries]);
  useLocalDatabaseChange("ledger", fetchEntries);

  const titles = useMemo(() => [...new Set(entries.map((entry) => entry.title).filter(Boolean))], [entries]);
  // always list the current month so the default selection exists even before its first entry
  const months = useMemo(() => [...new Set([getMonthKey(new Date()), ...entries.map((entry) => getMonthKey(entry.createdAt))])].sort().reverse(), [entries]);
  const visibleEntries = entries.filter((entry) =>
    (filter === "ALL" || entry.title === filter) &&
    (monthFilter === "ALL" || getMonthKey(entry.createdAt) === monthFilter)
  );
  const income = visibleEntries.filter((entry) => entry.type === "income").reduce((sum, entry) => sum + Number(entry.amount || 0), 0);
  const expenses = visibleEntries.filter((entry) => entry.type === "expense").reduce((sum, entry) => sum + Number(entry.amount || 0), 0);

  const saveEntry = async (event) => {
    event.preventDefault();
    if (!form.title.trim() || Number(form.amount) <= 0) return;
    const entryData = { title: form.title.trim(), type: form.type, amount: Number(form.amount), note: form.note.trim() };
    if (editingId) {
      await repositories.ledger.update(editingId, entryData);
    } else {
      await repositories.ledger.insert({ ...entryData, source: "manual" });
    }
    setForm(emptyForm);
    setEditingId(null);
    notify("الحركة اتحفظت");
  };

  const startEdit = (entry) => {
    // the edit form shows the amount, so it needs the password too
    if (!amountsVisible) return setAskingPassword(true);
    setEditingId(entry.id);
    setForm({ title: entry.title || "", type: entry.type || "expense", amount: entry.amount || "", note: entry.note || "" });
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const cancelEdit = () => { setEditingId(null); setForm(emptyForm); };

  const hideAmounts = () => {
    setAmountsVisible(false);
    if (editingId) cancelEdit();
  };

  const removeEntry = async (entry) => {
    if (!(await confirmAction({ title: `حذف حركة "${entry.title}"؟` }))) return;
    await repositories.ledger.delete(entry.id);
    if (editingId === entry.id) cancelEdit();
    notify("الحركة اتحذفت");
  };

  return <div className="p-4 md:p-8 min-h-screen bg-gray-50/50 dark:bg-gray-900 text-right" dir="rtl">
    <div className="flex flex-wrap justify-between items-center gap-3 mb-8">
      <div><h1 className="text-3xl font-black text-gray-800 dark:text-white">الدفتر</h1><p className="text-sm text-gray-500 dark:text-gray-400 font-bold mt-1">كل حركة دخل أو مصروف بالتاريخ والوقت</p></div>
      <div className="flex flex-wrap gap-2">
        <select value={monthFilter} onChange={(e) => setMonthFilter(e.target.value)} className="border-2 border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 rounded-xl p-3 font-bold text-gray-700 dark:text-gray-200">
          <option value="ALL">كل الشهور</option>{months.map((month) => <option key={month} value={month}>{formatMonth(month)}</option>)}
        </select>
        <select value={filter} onChange={(e) => setFilter(e.target.value)} className="border-2 border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 rounded-xl p-3 font-bold text-gray-700 dark:text-gray-200">
          <option value="ALL">كل البنود</option>{titles.map((title) => <option key={title} value={title}>{title}</option>)}
        </select>
      </div>
    </div>
    <LedgerTotals
      income={income}
      expenses={expenses}
      visible={amountsVisible}
      asking={askingPassword}
      onAsk={() => setAskingPassword(true)}
      onCancel={() => setAskingPassword(false)}
      onUnlock={() => { setAmountsVisible(true); setAskingPassword(false); }}
      onHide={hideAmounts}
    />
    <form onSubmit={saveEntry} className="bg-white dark:bg-gray-800 p-5 rounded-2xl border border-gray-100 dark:border-gray-700 mb-6 grid grid-cols-1 md:grid-cols-5 gap-3">
      <input required placeholder="البند (مثال: بضاعة)" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} className="border-2 border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-900 rounded-xl p-3 font-bold" />
      <select value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })} className="border-2 border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-900 rounded-xl p-3 font-bold"><option value="expense">مصروف / خارج</option><option value="income">دخل / داخل</option></select>
      <input required min="0.01" step="0.01" type="number" placeholder="المبلغ" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} className="border-2 border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-900 rounded-xl p-3 font-bold" />
      <input placeholder="ملاحظات" value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} className="border-2 border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-900 rounded-xl p-3 font-bold" />
      <div className="flex gap-2">
        <button className="flex-1 bg-blue-600 text-white rounded-xl font-black p-3 hover:bg-blue-700">{editingId ? "حفظ التعديل" : "إضافة للدفتر"}</button>
        {editingId && <button type="button" onClick={cancelEdit} className="bg-gray-200 dark:bg-gray-700 text-gray-700 dark:text-gray-200 rounded-xl font-black px-4">إلغاء</button>}
      </div>
    </form>
    <div className="bg-white dark:bg-gray-800 rounded-2xl border border-gray-100 dark:border-gray-700 overflow-x-auto">
      {loading ? <p className="p-8 text-center font-bold">جاري تحميل الدفتر...</p> : visibleEntries.length === 0 ? <p className="p-8 text-center font-bold text-gray-400">لا توجد حركات مطابقة للفلاتر</p> : <table className="w-full min-w-[760px] text-center"><thead className="bg-gray-50 dark:bg-gray-900/50"><tr><th className="p-4">البند</th><th>النوع</th><th>المبلغ</th><th>التاريخ والوقت</th><th>ملاحظات</th><th></th></tr></thead><tbody className="divide-y dark:divide-gray-700">{visibleEntries.map((entry) => <tr key={entry.rowId || entry.id}><td className="p-4 font-black">{entry.title}</td><td className={entry.type === "income" ? "text-green-600 font-bold" : "text-red-600 font-bold"}>{entry.type === "income" ? "داخل" : "خارج"}</td><td className="font-black">{formatAmount(Number(entry.amount || 0), amountsVisible)}</td><td className="text-sm">{formatDate(entry.createdAt)}</td><td>{entry.note || "—"}</td><td>{entry.source === "order" ? <span className="text-xs text-gray-400 font-bold">تلقائي من الطلبات</span> : <div className="flex justify-center gap-3"><button onClick={() => startEdit(entry)} className="text-blue-600 font-bold">تعديل</button><button onClick={() => removeEntry(entry)} className="text-red-500 font-bold">حذف</button></div>}</td></tr>)}</tbody></table>}
    </div>
  </div>;
}
