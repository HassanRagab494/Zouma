import React, { useState } from "react";
import TailwindModal from "./orders/TailwindModal";
import { LEDGER_LOCK } from "../constants/ledgerLock";
import { verifyPassword } from "../utils/passwordHash";

// نفس باسورد أرقام الدفتر، في كل مكان بيعرض أرقام منه
export default function AmountsPasswordModal({ show, onUnlock, onCancel }) {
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

  return (
    <TailwindModal show={show} onClose={closeModal} title="إظهار الأرقام">
      <form onSubmit={submit} className="space-y-4">
        <input autoFocus required type="password" autoComplete="new-password" placeholder="باسورد الأرقام" value={password} onChange={(e) => setPassword(e.target.value)} className="w-full border-2 border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800 text-gray-800 dark:text-gray-100 rounded-xl p-3 font-bold" />
        {error && <p role="alert" className="text-sm font-bold text-red-600 dark:text-red-400">{error}</p>}
        <button disabled={busy} className="w-full bg-blue-600 text-white rounded-xl font-black p-3 hover:bg-blue-700 disabled:opacity-60">إظهار</button>
      </form>
    </TailwindModal>
  );
}
