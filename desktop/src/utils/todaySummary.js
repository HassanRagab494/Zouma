import { round2, toNumber } from "./orderAccounting";
import { localDate } from "./localDate";
import { getOrderEvents } from "./profitReport";

// تاريخ الدفعة وقت كامل، وتاريخ الأوردر يوم بس ومايتحولش عشان مايتغيرش مع فرق التوقيت
const dayOf = (value) => {
  if (typeof value === "string" && value.length === 10) return value;
  const date = value?.toDate ? value.toDate() : new Date(value || NaN);
  return Number.isNaN(date.getTime()) ? "" : localDate(date);
};

export const isOpenOrder = (order) => {
  const returnedInFull = (order.returns || []).length > 0 && (order.items || []).length === 0;
  return (order.status || "NEW") !== "DELIVERED" && !returnedInFull;
};

export function summarizeToday(orders, today) {
  const events = orders.flatMap((order) => getOrderEvents(order, () => undefined)).filter((event) => event.date === today);
  // الأوردرات القديمة مالهاش تفصيل دفعات، فالمدفوع فيها بيتحسب على تاريخ الأوردر
  const payments = orders.flatMap((order) => (
    Array.isArray(order.payments) ? order.payments : [{ amount: order.paidAmount, date: order.date }]
  ));
  return {
    sales: round2(events.reduce((sum, event) => sum + toNumber(event.total), 0)),
    salesCount: events.filter((event) => event.kind === "sale").length,
    collected: round2(payments.filter((p) => dayOf(p.date) === today).reduce((sum, p) => sum + toNumber(p.amount), 0)),
    openOrders: orders.filter(isOpenOrder).length,
  };
}
