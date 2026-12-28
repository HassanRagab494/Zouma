import React, { useState } from "react";
import TailwindModal from "./orders/TailwindModal";
import { LEDGER_LOCK } from "../constants/ledgerLock";
import { verifyPassword } from "../utils/passwordHash";

const HIDDEN = "••••••";

export const formatAmount = (amount, visible) => (visible ? `${amount.toLocaleString()} ج` : HIDDEN);

export default function LedgerTotals({ income, expenses, visible, asking, onAsk, onCancel, onUnlock, onHide }) {
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const resetForm = () => {
    setPassword("");
    setError("");
  };

  const submit = async (event) => {
    event.preventDefault();
    setError("");
    setBusy(true);
    try {
      if (await verifyPassword(password, LEDGER_LOCK)) {
        resetForm();
        onUnlock();
      } else {
        setPassword("");
        setError("الباسورد غلط");
      }
    } catch (err) {
      console.error(err);
      setError("تعذر التحقق من الباسورد. افتح الموقع من رابط https وحاول تاني.");
    } finally {
      setBusy(false);
    }
  };

  const closeModal = () => {
    resetForm();
    onCancel();
  };

  const show = (amount) => formatAmount(amount, visible);

  return <div className="mb-6">
    <div className="flex flex-wrap items-center gap-3 mb-3">
      <button type="button" onClick={visible ? onHide : onAsk} className="bg-gray-200 dark:bg-gray-700 text-gray-700 dark:text-gray-200 rounded-xl font-black px-4 py-3 md:py-2">{visible ? "إخفاء الأرقام" : "إظهار الأرقام"}</button>
    </div>
    <div className="grid grid-cols-2 md:grid-cols-3 gap-3 md:gap-4">
      <div className="bg-green-50 dark:bg-green-900/20 p-4 md:p-5 rounded-2xl border border-green-100 dark:border-green-800"><span className="text-sm font-bold text-green-700 dark:text-green-400">إجمالي الداخل</span><strong className="block text-xl md:text-2xl text-green-700 dark:text-green-300">{show(income)}</strong></div>
      <div className="bg-red-50 dark:bg-red-900/20 p-4 md:p-5 rounded-2xl border border-red-100 dark:border-red-800"><span className="text-sm font-bold text-red-700 dark:text-red-400">إجمالي الخارج</span><strong className="block text-xl md:text-2xl text-red-700 dark:text-red-300">{show(expenses)}</strong></div>
      <div className="max-md:col-span-2 bg-blue-50 dark:bg-blue-900/20 p-4 md:p-5 rounded-2xl border border-blue-100 dark:border-blue-800"><span className="text-sm font-bold text-blue-700 dark:text-blue-400">الرصيد</span><strong className="block text-xl md:text-2xl text-blue-700 dark:text-blue-300">{show(income - expenses)}</strong></div>
    </div>
    <TailwindModal show={asking} onClose={closeModal} title="إظهار الأرقام">
      <form onSubmit={submit} className="space-y-4">
        <input autoFocus required type="password" autoComplete="new-password" placeholder="باسورد الأرقام" value={password} onChange={(e) => setPassword(e.target.value)} className="w-full border-2 border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800 text-gray-800 dark:text-gray-100 rounded-xl p-3 font-bold" />
        {error && <p role="alert" className="text-sm font-bold text-red-600 dark:text-red-400">{error}</p>}
        <button disabled={busy} className="w-full bg-blue-600 text-white rounded-xl font-black p-3 hover:bg-blue-700 disabled:opacity-60">إظهار</button>
      </form>
    </TailwindModal>
  </div>;
}
