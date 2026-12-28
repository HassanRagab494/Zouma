import React, { useEffect, useMemo, useState } from "react";
import { collection, onSnapshot } from "firebase/firestore";
import { db } from "../firebaseConfig";
import { listenToExpenses } from "../services/liveData";
import { createProductLookup } from "../utils/orderAccounting";
import { localDate } from "../utils/localDate";
import {
  expensesByTitle, getExpenses, getOrderEvents, inPeriod, monthlySummaries, monthOf, monthPeriod, summarize,
} from "../utils/profitReport";
import PeriodFilter from "../components/profits/PeriodFilter";
import NetProfit from "../components/profits/NetProfit";
import MonthlyProfits from "../components/profits/MonthlyProfits";

function ProfitsPage() {
  const [clients, setClients] = useState([]);
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [period, setPeriod] = useState(() => monthPeriod(monthOf(localDate())));
  const [ledgerExpenses, setLedgerExpenses] = useState([]);
  // في الذاكرة بس، فالخروج من الصفحة بيخفي الأرقام تاني
  const [expensesVisible, setExpensesVisible] = useState(false);

  useEffect(() => {
    setLoading(true);
    const unsubscribe = onSnapshot(
      collection(db, "clients"),
      (snapshot) => {
        const clientsList = snapshot.docs
          .map((doc) => ({ id: doc.id, ...doc.data() }))
          .filter((item) => !item.isDeleted);
        setClients(clientsList);
        setLoading(false);
      },
      (err) => {
        console.error(err);
        setError(err.message);
        setLoading(false);
      }
    );

    return () => unsubscribe();
  }, []);

  // المنتجات المحذوفة داخلة هنا عشان تكلفة الطلبات القديمة
  useEffect(() => onSnapshot(
    collection(db, "products"),
    (snapshot) => setProducts(snapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() }))),
    (err) => console.error(err)
  ), []);

  // المصاريف مابتتقراش من الدفتر غير بعد الباسورد
  useEffect(() => {
    if (!expensesVisible) return undefined;
    return listenToExpenses((list) => setLedgerExpenses(getExpenses(list)));
  }, [expensesVisible]);

  const allEvents = useMemo(() => {
    const findProduct = createProductLookup(products);
    return clients
      .flatMap((client) => (client.orders || []).flatMap((order) =>
        getOrderEvents(order, findProduct).map((event) => ({ ...event, name: order.name, clientName: client.name }))
      ))
      .sort((a, b) => String(b.date).localeCompare(String(a.date)));
  }, [clients, products]);
  const months = useMemo(() => monthlySummaries(allEvents, ledgerExpenses), [allEvents, ledgerExpenses]);

  const events = allEvents.filter((event) => inPeriod(event, period));
  const expenses = ledgerExpenses.filter((expense) => inPeriod(expense, period));
  const summary = summarize(events, expenses);

  const estimatedCount = events.filter((e) => e.estimated && e.kind === "sale").length;
  const incompleteCount = events.filter((e) => e.costIncomplete && e.kind === "sale").length;

  if (loading) return (
    <div className="flex flex-col justify-center items-center h-[calc(100vh-100px)] transition-colors duration-300">
        <div className="w-12 h-12 border-4 border-blue-200 dark:border-gray-700 border-t-blue-600 dark:border-t-blue-500 rounded-full animate-spin mb-4"></div>
        <p className="text-xl font-bold animate-pulse text-blue-600 dark:text-blue-400">جارٍ تجميع الحسابات...</p>
    </div>
  );

  if (error) return <p className="text-center mt-20 text-red-500 font-bold bg-red-50 p-4 rounded-xl">{error}</p>;

  return (
    <div className="p-4 md:p-8 min-h-screen transition-colors duration-300 bg-gray-50/50 dark:bg-gray-900 text-right" dir="rtl">
      
      {/* ----------------- الهيدر وفلتر التاريخ ----------------- */}
      <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center mb-4 md:mb-8 gap-4 md:gap-6 mt-2">
          <div>
            <h1 className="text-3xl font-black text-gray-800 dark:text-white tracking-tight">التقارير <span className="text-green-600 dark:text-green-500">والأرباح</span></h1>
            <p className="text-sm text-gray-500 dark:text-gray-400 font-bold mt-1">تحليل مالي مفصل لحركة المبيعات</p>
          </div>

          <PeriodFilter period={period} setPeriod={setPeriod} months={months.map((m) => m.month)} />
      </div>

      {/* ----------------- كروت الملخص المالي ----------------- */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 md:gap-6 mb-4 md:mb-8">
        
        {/* إجمالي الإيرادات */}
        <div className="bg-white dark:bg-gray-800 p-4 md:p-6 rounded-2xl shadow-sm border border-gray-100 dark:border-gray-700 border-r-4 border-r-blue-500 hover:-translate-y-1 transition-all duration-300">
          <div className="flex justify-between items-start">
              <div>
                  <h5 className="text-gray-500 dark:text-gray-400 font-bold text-xs uppercase tracking-wider mb-2">إجمالي الإيرادات (المبيعات)</h5>
                  <p className="text-lg md:text-2xl font-black text-blue-600 dark:text-blue-400">{summary.revenue.toLocaleString()} <span className="text-sm text-blue-400/70">ج</span></p>
                  {summary.returned > 0 && <p className="text-xs font-bold text-orange-600 dark:text-orange-400 mt-1">بعد خصم مرتجعات {summary.returned.toLocaleString()} ج</p>}
              </div>
          </div>
        </div>

        {/* إجمالي التكلفة */}
        <div className="bg-white dark:bg-gray-800 p-4 md:p-6 rounded-2xl shadow-sm border border-gray-100 dark:border-gray-700 border-r-4 border-r-orange-500 hover:-translate-y-1 transition-all duration-300">
          <div className="flex justify-between items-start">
              <div>
                  <h5 className="text-gray-500 dark:text-gray-400 font-bold text-xs uppercase tracking-wider mb-2">إجمالي تكلفة البضاعة (رأس المال)</h5>
                  <p className="text-lg md:text-2xl font-black text-orange-600 dark:text-orange-400">{summary.cost.toLocaleString()} <span className="text-sm text-orange-400/70">ج</span></p>
              </div>
          </div>
        </div>

        {/* إجمالي الخصومات */}
        <div className="bg-white dark:bg-gray-800 p-4 md:p-6 rounded-2xl shadow-sm border border-gray-100 dark:border-gray-700 border-r-4 border-r-red-500 hover:-translate-y-1 transition-all duration-300">
          <div className="flex justify-between items-start">
              <div>
                  <h5 className="text-gray-500 dark:text-gray-400 font-bold text-xs uppercase tracking-wider mb-2">إجمالي الخصومات للعملاء</h5>
                  <p className="text-lg md:text-2xl font-black text-red-600 dark:text-red-400">{summary.discount.toLocaleString()} <span className="text-sm text-red-400/70">ج</span></p>
              </div>
          </div>
        </div>

        {/* الصافي (الربح) */}
        <div className="bg-white dark:bg-gray-800 p-4 md:p-6 rounded-2xl shadow-sm border border-gray-100 dark:border-gray-700 border-r-4 border-r-green-500 hover:-translate-y-1 transition-all duration-300 relative overflow-hidden">
          <div className="absolute top-0 left-0 w-16 h-16 bg-green-500/10 dark:bg-green-500/5 rounded-br-full"></div>
          <div className="flex justify-between items-start relative z-10">
              <div>
                  <h5 className="text-gray-500 dark:text-gray-400 font-bold text-xs uppercase tracking-wider mb-2">ربح المبيعات (قبل المصاريف)</h5>
                  <p className="text-lg md:text-2xl font-black text-green-600 dark:text-green-400">{summary.profit.toLocaleString()} <span className="text-sm text-green-400/70">ج</span></p>
              </div>
          </div>
        </div>

      </div>

      <NetProfit summary={summary} expenseTitles={expensesByTitle(expenses)} visible={expensesVisible} setVisible={setExpensesVisible} />

      {(estimatedCount > 0 || incompleteCount > 0) && (
        <div className="bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800/50 rounded-2xl p-4 mb-8 text-sm font-bold text-amber-800 dark:text-amber-400 space-y-1">
          {estimatedCount > 0 && <p>≈ {estimatedCount} طلب قديم تكلفته محسوبة بسعر الجملة الحالي، لأن التكلفة ماكانتش بتتسجل وقت البيع.</p>}
          {incompleteCount > 0 && <p>⚠️ {incompleteCount} طلب فيه أصناف مالهاش سعر جملة، فالمكسب الظاهر فيه أعلى من الحقيقي.</p>}
        </div>
      )}

      <MonthlyProfits months={months} visible={expensesVisible} onPick={(month) => setPeriod(monthPeriod(month))} />

      {/* ----------------- جدول الأوردرات والتفاصيل ----------------- */}
      <div className="bg-white dark:bg-gray-800 rounded-3xl shadow-sm border border-gray-100 dark:border-gray-700 overflow-hidden transition-colors duration-300">
        <div className="p-4 md:p-6 border-b border-gray-100 dark:border-gray-700 flex justify-between items-center">
            <h3 className="text-lg font-black text-gray-800 dark:text-white">سجل العمليات التفصيلي</h3>
            <span className="bg-blue-50 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400 px-3 py-1 rounded-full text-xs font-bold border border-blue-100 dark:border-blue-800/50">
                {events.length} عملية
            </span>
        </div>
        
        <div className="overflow-x-auto custom-scrollbar">
          <table className="mobile-cards min-w-full text-center whitespace-nowrap">
            <thead className="bg-gray-50 dark:bg-gray-900/50 text-gray-500 dark:text-gray-400 text-[11px] uppercase tracking-wider">
              <tr>
                <th className="px-4 py-4 font-bold">تاريخ العملية</th>
                <th className="px-4 py-4 font-bold">اسم العميل</th>
                <th className="px-4 py-4 font-bold text-right">تفاصيل الطلب</th>
                <th className="px-4 py-4 font-bold">التكلفة</th>
                <th className="px-4 py-4 font-bold">الخصم</th>
                <th className="px-4 py-4 font-bold text-blue-600 dark:text-blue-400">الإجمالي</th>
                <th className="px-4 py-4 font-bold text-green-600 dark:text-green-400">المكسب</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-gray-700 text-sm">
              {events.length > 0 ? (
                events.map((order, idx) => {
                  const orderDetails = order.items.length > 0 ? order.items.map(i => i.name).join(" + ") : (order.name || "أوردر");
                  
                  return (
                    <tr key={idx} className="hover:bg-gray-50 dark:hover:bg-gray-700/50 transition-colors">
                      <td className="max-md:col-span-2 max-md:order-1 px-4 py-4 font-sans text-xs text-gray-500 dark:text-gray-400">{order.date}</td>
                      <td className="max-md:col-span-4 px-4 py-4 font-bold text-gray-800 dark:text-gray-200">{order.clientName || <span className="text-gray-400 italic">عميل طياري</span>}</td>
                      <td className="max-md:order-2 px-4 py-4 text-right text-gray-600 dark:text-gray-300 font-medium max-w-[200px] truncate" title={orderDetails}>
                          {order.kind === "return" && <span className="text-orange-600 dark:text-orange-400 font-black">مرتجع: </span>}{orderDetails}
                      </td>
                      <td data-label="التكلفة" className="max-md:order-3 max-md:col-span-3 px-4 py-4 text-orange-600 dark:text-orange-400 font-bold">{order.costIncomplete ? "⚠️ " : order.estimated ? "≈ " : ""}{order.cost.toLocaleString()}</td>
                      <td data-label="الخصم" className="max-md:order-3 max-md:col-span-3 px-4 py-4 text-red-500 dark:text-red-400 font-bold">{order.discount.toLocaleString()}</td>
                      <td data-label="الإجمالي" className="max-md:order-3 max-md:col-span-3 px-4 py-4 text-blue-600 dark:text-blue-400 font-black">{order.total.toLocaleString()}</td>
                      <td data-label="المكسب" className="max-md:order-3 max-md:col-span-3 px-4 py-4 text-green-600 dark:text-green-400 font-black">{order.profit.toLocaleString()}</td>
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td colSpan="7" className="text-center text-gray-400 dark:text-gray-500 py-10 font-bold">
                    <span className="text-3xl block mb-2">📭</span>
                    لا توجد مبيعات في الفترة دي
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

    </div>
  );
}

export default ProfitsPage;
