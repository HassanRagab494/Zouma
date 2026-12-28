import React, { useMemo, useState } from "react";
import TailwindModal from "../orders/TailwindModal";
import { barcodeSvg, printLabels } from "../../utils/printLabels";

export default function LabelModal({ product, onClose }) {
  const [copies, setCopies] = useState(1);
  const [paper, setPaper] = useState("label");
  const [error, setError] = useState("");
  const image = useMemo(() => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(barcodeSvg(product.barcode))}`, [product.barcode]);

  const print = () => {
    setError("");
    try {
      printLabels(product, Math.min(Math.max(parseInt(copies, 10) || 1, 1), 500), paper);
    } catch (err) {
      setError(err.message);
    }
  };

  const inputClass = "border-2 border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 p-3 rounded-xl font-bold outline-none focus:border-blue-500";
  return (
    <TailwindModal
      show onClose={onClose} title="طباعة ملصق الباركود"
      footer={<button onClick={print} className="w-full bg-blue-600 hover:bg-blue-700 text-white py-3 rounded-xl font-bold">طباعة</button>}
    >
      <div className="space-y-5 text-gray-800 dark:text-gray-100 font-bold">
        <div className="bg-white text-black border border-gray-200 rounded-xl p-4 text-center w-64 mx-auto">
          <p className="truncate">{product.name}</p>
          <img src={image} alt={`باركود ${product.barcode}`} className="mx-auto h-24" />
          <p>{product.sellingPrice} ج</p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
          <label className="flex flex-col gap-2">عدد الملصقات
            <input type="number" min="1" max="500" value={copies} onChange={(e) => setCopies(e.target.value)} className={inputClass} />
          </label>
          <label className="flex flex-col gap-2">نوع الورق
            <select value={paper} onChange={(e) => setPaper(e.target.value)} className={inputClass}>
              <option value="label">طابعة ملصقات (5 × 2.5 سم)</option>
              <option value="a4">ورق A4</option>
            </select>
          </label>
        </div>
        {error && <p role="alert" className="text-sm text-red-600 dark:text-red-400">{error}</p>}
      </div>
    </TailwindModal>
  );
}
