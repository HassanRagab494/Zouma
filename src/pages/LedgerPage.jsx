import React, { useEffect, useMemo, useState } from "react";
import { addDoc, collection, deleteDoc, doc, onSnapshot, orderBy, query, serverTimestamp, updateDoc } from "firebase/firestore";
import { db } from "../firebaseConfig";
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

  useEffect(() => {
    const q = query(collection(db, "ledger"), orderBy("createdAt", "desc"));
    return onSnapshot(q, (snapshot) => {
      // createdAt is a Timestamp for manual entries but an ISO string for product/order entries, so sort here rather than trust Firestore's mixed-type ordering
      const rows = expandLedgerPayments(snapshot.docs.map((item) => ({ id: item.id, ...item.data({ serverTimestamps: "estimate" }) })));
      rows.sort((a, b) => (getEntryDate(b.createdAt)?.getTime() || 0) - (getEntryDate(a.createdAt)?.getTime() || 0));
      setEntries(rows);
      setLoading(false);
    }, () => setLoading(false));
  }, []);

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
      await updateDoc(doc(db, "ledger", editingId), { ...entryData, updatedAt: serverTimestamp() });
    } else {
      await addDoc(collection(db, "ledger"), { ...entryData, source: "manual", createdAt: serverTimestamp() });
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
    await deleteDoc(doc(db, "ledger", entry.id));
    if (editingId === entry.id) cancelEdit();
    notify("الحركة اتحذفت");
  };

  return <div className="p-4 md:p-8 min-h-screen bg-gray-50/50 dark:bg-gray-900 text-right" dir="rtl">
    <div className="flex flex-wrap justify-between items-center gap-3 mb-4 md:mb-8">
      <div><h1 className="text-3xl font-black text-gray-800 dark:text-white">الدفتر</h1><p className="text-sm text-gray-500 dark:text-gray-400 font-bold mt-1">كل حركة دخل أو مصروف بالتاريخ والوقت</p></div>
      <div className="flex gap-2 w-full md:w-auto">
        <select value={monthFilter} onChange={(e) => setMonthFilter(e.target.value)} className="flex-1 min-w-0 border-2 border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 rounded-xl p-3 font-bold text-gray-700 dark:text-gray-200">
          <option value="ALL">كل الشهور</option>{months.map((month) => <option key={month} value={month}>{formatMonth(month)}</option>)}
        </select>
        <select value={filter} onChange={(e) => setFilter(e.target.value)} className="flex-1 min-w-0 border-2 border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 rounded-xl p-3 font-bold text-gray-700 dark:text-gray-200">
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
    <form onSubmit={saveEntry} className="bg-white dark:bg-gray-800 p-4 md:p-5 rounded-2xl border border-gray-100 dark:border-gray-700 mb-6 grid grid-cols-1 md:grid-cols-5 gap-3">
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
      {loading ? <p className="p-8 text-center font-bold">جاري تحميل الدفتر...</p> : visibleEntries.length === 0 ? <p className="p-8 text-center font-bold text-gray-400">لا توجد حركات مطابقة للفلاتر</p> : <table className="mobile-cards w-full min-w-[760px] text-center"><thead className="bg-gray-50 dark:bg-gray-900/50"><tr><th className="p-4">البند</th><th>النوع</th><th>المبلغ</th><th>التاريخ والوقت</th><th>ملاحظات</th><th></th></tr></thead><tbody className="divide-y dark:divide-gray-700">{visibleEntries.map((entry) => <tr key={entry.rowId || entry.id}><td className="max-md:col-span-4 p-4 font-black">{entry.title}</td><td className={`max-md:col-span-2 font-bold ${entry.type === "income" ? "text-green-600" : "text-red-600"}`}>{entry.type === "income" ? "داخل" : "خارج"}</td><td data-label="المبلغ" className="max-md:col-span-2 font-black">{formatAmount(Number(entry.amount || 0), amountsVisible)}</td><td data-label="التاريخ والوقت" className="max-md:col-span-4 text-sm">{formatDate(entry.createdAt)}</td><td data-label="ملاحظات" className={entry.note ? "" : "max-md:!hidden"}>{entry.note || "—"}</td><td>{entry.source === "order" ? <span className="text-xs text-gray-400 font-bold">تلقائي من الطلبات</span> : <div className="flex justify-center max-md:justify-start gap-3"><button onClick={() => startEdit(entry)} className="max-md:py-2 max-md:pl-4 text-blue-600 font-bold">تعديل</button><button onClick={() => removeEntry(entry)} className="max-md:py-2 max-md:px-4 text-red-500 font-bold">حذف</button></div>}</td></tr>)}</tbody></table>}
    </div>
  </div>;
}
