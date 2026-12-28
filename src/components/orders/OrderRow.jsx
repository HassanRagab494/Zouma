import React from "react";
import { ORDER_STATUSES } from "../../constants/orderStatuses";

const OrderRow = ({ order, originalIndex, client, onEditOrder, onDeleteOrder, onUpdateStatus, onShowNotes, onReturnOrder, onSendInvoice }) => {
  const statusInfo = ORDER_STATUSES[order.status || "NEW"];
  const total = parseFloat(order.total || 0);
  const paid = parseFloat(order.paidAmount || 0);
  const remaining = (total - paid).toFixed(2);
  const returns = order.returns || [];
  const returnedTotal = returns.reduce((sum, r) => sum + (parseFloat(r.total) || 0), 0);
  const hasItems = (order.items || []).length > 0;
  const hasNotes = order.notes && order.notes.trim() !== "";

  return (
    <tr className="hover:bg-blue-50/50 dark:hover:bg-gray-700/50 transition-colors">
      <td data-label="التاريخ" className="max-md:col-span-2 px-5 py-4 text-xs text-gray-500 dark:text-gray-400 font-sans tracking-wide">{order.date}</td>
      <td data-label="الأصناف" className="max-md:order-1 px-5 py-4 text-xs max-md:text-sm text-gray-700 dark:text-gray-300 font-bold max-w-[200px] truncate">
        {hasItems
          ? order.items.map((i) => `${i.name} (x${i.qty || 1})`).filter(Boolean).join(" + ")
          : returns.length > 0 ? "رجع بالكامل" : "أوردر"}
        {returns.length > 0 && (
          <span className="block mt-1 text-[10px] font-black text-orange-600 dark:text-orange-400">↩ مرتجع: {returnedTotal.toLocaleString()} ج</span>
        )}
      </td>

      {/* الملاحظات */}
      <td data-label="ملاحظات" className="max-md:col-span-2 px-5 py-4 text-center">
        {hasNotes ? (
          <button
            onClick={() => onShowNotes({ notes: order.notes, clientName: client.name, orderDate: order.date })}
            className="w-8 h-8 rounded-full bg-blue-100 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400 hover:bg-blue-200 dark:hover:bg-blue-900/50 flex items-center justify-center mx-auto max-md:mx-0 transition-all text-sm"
            title="عرض الملاحظات"
          >
            📝
          </button>
        ) : (
          <div className="w-8 h-8 rounded-full bg-gray-100 dark:bg-gray-800 flex items-center justify-center mx-auto max-md:mx-0 opacity-30">
            📝
          </div>
        )}
      </td>

      <td data-label="الحالة" className={`max-md:col-span-2 px-5 py-4 text-[11px] font-black ${statusInfo.text}`}>{statusInfo.label}</td>

      {/* تغيير سريع للحالة */}
      <td data-label="تغيير سريع" className="max-md:order-3 px-5 py-4">
        <div className="flex justify-center gap-1.5 bg-gray-100 dark:bg-gray-900 p-1 rounded-lg w-fit max-md:w-full mx-auto border dark:border-gray-700">
          {Object.entries(ORDER_STATUSES).map(([key, info]) => (
            <button
              key={key}
              onClick={() => onUpdateStatus(client.id, originalIndex, key)}
              className={`max-md:flex-1 px-2.5 max-md:px-1 py-1 max-md:py-2.5 rounded-md text-[9px] max-md:text-[11px] font-black transition-all ${
                order.status === key
                  ? `${info.color} text-white shadow-sm scale-105`
                  : "text-gray-400 dark:text-gray-500 hover:bg-white dark:hover:bg-gray-800"
              }`}
            >
              {info.label}
            </button>
          ))}
        </div>
      </td>

      <td data-label="الإجمالي" className="max-md:order-2 max-md:col-span-2 px-5 py-4 text-center font-black text-gray-800 dark:text-gray-200">{Number(order.total).toLocaleString()} ج</td>
      <td data-label="المدفوع" className="max-md:order-2 max-md:col-span-2 px-5 py-4 text-center font-black text-green-600 dark:text-green-400">{Number(order.paidAmount || 0).toLocaleString()} ج</td>
      <td data-label="المتبقي" className={`max-md:order-2 max-md:col-span-2 px-5 py-4 text-center font-black ${parseFloat(remaining) > 0 ? "text-red-500 dark:text-red-400" : "text-gray-400 dark:text-gray-500"}`}>
        {Number(remaining).toLocaleString()} ج
      </td>

      <td className="max-md:order-4 px-5 py-4 text-center">
        <div className="flex max-md:flex-wrap justify-center gap-2">
          <button
            onClick={() => onEditOrder(client.id, order, originalIndex)}
            className="bg-blue-50 dark:bg-blue-900/20 text-blue-600 dark:text-blue-400 hover:bg-blue-100 dark:hover:bg-blue-900/40 max-md:flex-1 px-3 py-1.5 max-md:py-2.5 rounded-lg text-xs font-bold transition-colors"
          >
            تعديل / عرض
          </button>
          {(hasItems || returns.length > 0) && (
            <button
              onClick={() => onReturnOrder(client, order, originalIndex)}
              className="bg-orange-50 dark:bg-orange-900/20 text-orange-600 dark:text-orange-400 hover:bg-orange-100 dark:hover:bg-orange-900/40 max-md:flex-1 px-3 py-1.5 max-md:py-2.5 rounded-lg text-xs font-bold transition-colors"
            >
              مرتجع
            </button>
          )}
          <button
            onClick={() => onSendInvoice(client, order)}
            className="bg-green-50 dark:bg-green-900/20 text-green-600 dark:text-green-400 hover:bg-green-100 dark:hover:bg-green-900/40 max-md:flex-1 px-3 py-1.5 max-md:py-2.5 rounded-lg text-xs font-bold transition-colors"
            title="إرسال الفاتورة على واتساب"
          >
            واتساب
          </button>
          <button
            onClick={() => onDeleteOrder(client.id, originalIndex)}
            className="text-red-400 dark:text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20 px-2 max-md:px-4 py-1.5 max-md:py-2.5 rounded-lg text-xs font-bold transition-colors"
          >
            حذف
          </button>
        </div>
      </td>
    </tr>
  );
};

export default OrderRow;