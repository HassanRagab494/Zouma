import React, { useState } from "react";
import { WHATS_NEW } from "../constants/whatsNew";

const SEEN_KEY = "whatsNewSeen";

// بتظهر لوحدها مرة واحدة على كل جهاز بعد كل تحديث، وبعدها من علامة الاستفهام فوق
export function useWhatsNew() {
  const [open, setOpen] = useState(() => localStorage.getItem(SEEN_KEY) !== WHATS_NEW.id);
  return {
    open,
    show: () => setOpen(true),
    close: () => {
      localStorage.setItem(SEEN_KEY, WHATS_NEW.id);
      setOpen(false);
    },
  };
}

export default function WhatsNew({ onClose }) {
  return (
    <div className="fixed inset-0 z-[2000] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4" dir="rtl">
      <div role="dialog" aria-modal="true" aria-labelledby="whats-new-title" className="bg-white dark:bg-gray-900 rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col border border-transparent dark:border-gray-700 text-right">
        <div className="p-5 border-b border-gray-100 dark:border-gray-800">
          <h2 id="whats-new-title" className="text-xl font-black text-gray-800 dark:text-white">إيه الجديد في التحديث ده؟</h2>
          <p className="text-sm font-bold text-gray-500 dark:text-gray-400 mt-1">تقدر تفتح الإرشادات دي في أي وقت من علامة الاستفهام فوق.</p>
        </div>
        <ol className="p-5 space-y-5 overflow-y-auto flex-1">
          {WHATS_NEW.items.map(({ title, change, howTo }, i) => (
            <li key={title} className="flex gap-3">
              <span className="shrink-0 w-7 h-7 rounded-full bg-blue-600 text-white font-black text-sm flex items-center justify-center">{i + 1}</span>
              <div>
                <h3 className="font-black text-gray-800 dark:text-white">{title}</h3>
                <p className="text-sm leading-relaxed text-gray-600 dark:text-gray-300 mt-1">{change}</p>
                {howTo && <p className="text-sm leading-relaxed font-bold text-blue-700 dark:text-blue-400 mt-1">{howTo}</p>}
              </div>
            </li>
          ))}
        </ol>
        <div className="p-5 border-t border-gray-100 dark:border-gray-800">
          <button autoFocus onClick={onClose} className="w-full bg-blue-600 hover:bg-blue-700 text-white py-3 rounded-xl font-bold transition-colors">تمام، فهمت</button>
        </div>
      </div>
    </div>
  );
}
