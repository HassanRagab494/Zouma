import React, { useEffect, useRef, useState } from "react";
import { FaCheckCircle, FaExclamationCircle, FaTimes } from "react-icons/fa";

// رسايل السيستم بدل نوافذ المتصفح. Feedback بيتحط مرة واحدة في App
let listener = null;
let nextId = 1;

export const notify = (text) => listener?.addToast({ id: nextId++, text, type: "success" });
export const notifyError = (text) => listener?.addToast({ id: nextId++, text, type: "error" });

// بترجع true لو المستخدم وافق
export const confirmAction = ({ title, text, confirmLabel = "حذف" }) =>
  new Promise((resolve) => {
    if (!listener) return resolve(false);
    return listener.ask({ title, text, confirmLabel, resolve });
  });

function Toast({ toast, onClose }) {
  const isError = toast.type === "error";
  const close = useRef(onClose);
  close.current = onClose;

  useEffect(() => {
    // رسالة الخطأ بتفضل أطول عشان تتقري
    const timer = setTimeout(() => close.current(), isError ? 8000 : 3000);
    return () => clearTimeout(timer);
  }, [isError]);

  return (
    <div
      role={isError ? "alert" : "status"}
      className={`pointer-events-auto flex items-center gap-3 w-full rounded-xl px-4 py-3 shadow-lg text-white text-sm font-bold ${isError ? "bg-red-600" : "bg-green-700"}`}
    >
      {isError ? <FaExclamationCircle size={20} className="shrink-0" /> : <FaCheckCircle size={20} className="shrink-0" />}
      <span className="flex-1 leading-relaxed">{toast.text}</span>
      <button onClick={onClose} aria-label="إغلاق الرسالة" className="shrink-0 p-1.5 rounded-lg hover:bg-white/20 transition-colors">
        <FaTimes size={14} />
      </button>
    </div>
  );
}

export default function Feedback() {
  const [toasts, setToasts] = useState([]);
  const [question, setQuestion] = useState(null);
  const pending = useRef(null);

  const answer = (value) => {
    pending.current?.resolve(value);
    pending.current = null;
    setQuestion(null);
  };
  const answerRef = useRef(answer);
  answerRef.current = answer;

  useEffect(() => {
    const own = {
      addToast: (toast) => setToasts((list) => [...list.slice(-2), toast]),
      ask: (next) => {
        // سؤال جديد فوق سؤال مفتوح معناه إن القديم اتساب
        pending.current?.resolve(false);
        pending.current = next;
        setQuestion(next);
      },
    };
    listener = own;
    return () => {
      if (listener === own) listener = null;
      pending.current?.resolve(false);
      pending.current = null;
    };
  }, []);

  useEffect(() => {
    if (!question) return undefined;
    const onKeyDown = (event) => { if (event.key === "Escape") answerRef.current(false); };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [question]);

  return (
    <>
      <div className="fixed bottom-4 max-md:bottom-20 inset-x-4 sm:right-auto sm:w-96 z-[4000] flex flex-col gap-2 pointer-events-none" dir="rtl">
        {toasts.map((toast) => (
          <Toast key={toast.id} toast={toast} onClose={() => setToasts((list) => list.filter((t) => t.id !== toast.id))} />
        ))}
      </div>

      {question && (
        <div className="fixed inset-0 z-[3500] bg-black/60 flex items-center justify-center p-4" dir="rtl">
          <div role="alertdialog" aria-modal="true" aria-labelledby="confirm-title" className="bg-white dark:bg-gray-900 border border-transparent dark:border-gray-700 rounded-2xl shadow-2xl w-full max-w-md p-6 text-right">
            <h2 id="confirm-title" className="text-lg font-black text-gray-800 dark:text-white">{question.title}</h2>
            {question.text && <p className="mt-2 text-sm leading-relaxed text-gray-600 dark:text-gray-300">{question.text}</p>}
            <div className="flex gap-3 mt-6">
              <button onClick={() => answer(true)} className="flex-1 bg-red-600 hover:bg-red-700 text-white py-3 rounded-xl text-sm font-bold transition-colors">{question.confirmLabel}</button>
              <button autoFocus onClick={() => answer(false)} className="flex-1 bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 text-gray-800 dark:text-gray-100 py-3 rounded-xl text-sm font-bold transition-colors">رجوع</button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
