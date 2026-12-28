import React from "react";
import { Link } from "react-router-dom";

const Card = ({ label, value, unit, note, color }) => (
  <>
    <p className="text-sm font-bold text-gray-600 dark:text-gray-300">{label}</p>
    <p className={`mt-1 text-2xl md:text-3xl font-black ${color}`}>{value.toLocaleString()} <span className="text-sm">{unit}</span></p>
    <p className="mt-1 text-xs font-bold text-gray-500 dark:text-gray-400">{note}</p>
  </>
);

const box = "block bg-white dark:bg-gray-800 p-4 md:p-6 rounded-2xl shadow-sm border border-gray-100 dark:border-gray-700";

export default function TodayCards({ summary }) {
  return (
    <section className="mb-4 md:mb-8">
      <h3 className="mb-3 text-lg font-black text-gray-800 dark:text-white">النهاردة</h3>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 md:gap-4">
        <div className={box}>
          <Card label="مبيعات النهاردة" value={summary.sales} unit="ج" note={`${summary.salesCount} فاتورة، بعد خصم المرتجعات`} color="text-gray-800 dark:text-white" />
        </div>
        <div className={box}>
          <Card label="اتحصّل النهاردة" value={summary.collected} unit="ج" note="كل الدفعات، حتى لأوردرات قديمة" color="text-green-700 dark:text-green-400" />
        </div>
        <Link to="/orders" className={`${box} hover:border-blue-400 dark:hover:border-blue-500 transition-colors`}>
          <Card label="أوردرات لسه ماتسلمتش" value={summary.openOrders} unit="أوردر" note="اضغط لفتح الطلبات" color="text-blue-700 dark:text-blue-400" />
        </Link>
      </div>
    </section>
  );
}
