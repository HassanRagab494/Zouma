import { getOrderFinancials, round2, toNumber } from "./orderAccounting";
import { localDate } from "./localDate";

const negative = (value) => round2(-toNumber(value));
const sumOf = (list, key) => list.reduce((sum, item) => sum + toNumber(item[key]), 0);

// البيع بيتحسب في تاريخ الأوردر بقيمته الأصلية، وكل مرتجع بالسالب في تاريخه هو،
// عشان مرتجع النهاردة مايغيرش أرباح شهر فات
export function getOrderEvents(order, findProduct) {
  const net = getOrderFinancials(order, findProduct);
  const returns = order.returns || [];
  const total = round2(net.total + sumOf(returns, "total"));
  const cost = round2(net.cost + sumOf(returns, "cost"));
  const sale = {
    kind: "sale", date: order.date || "", total, cost, profit: round2(total - cost),
    discount: round2(net.discount + sumOf(returns, "discount")),
    items: [...(order.items || []), ...returns.flatMap((r) => r.items || [])],
    estimated: net.estimated || returns.some((r) => r.estimated),
    costIncomplete: net.costIncomplete || returns.some((r) => r.costIncomplete),
  };
  return [sale, ...returns.map((r) => ({
    kind: "return", date: r.date, items: r.items || [],
    total: negative(r.total), cost: negative(r.cost), discount: negative(r.discount),
    profit: round2(toNumber(r.cost) - toNumber(r.total)),
    estimated: Boolean(r.estimated), costIncomplete: Boolean(r.costIncomplete),
  }))];
}

// ثمن البضاعة محسوب أصلاً في تكلفة كل بيعة، فمابيتخصمش تاني كمصروف
const isGoods = (entry) => entry.source === "product" || ["بضاعة", "بضاعه"].includes(String(entry.title || "").trim());

const entryDate = (value) => {
  const date = value?.toDate ? value.toDate() : new Date(value || NaN);
  return Number.isNaN(date.getTime()) ? "" : localDate(date);
};

export const getExpenses = (ledgerEntries) => ledgerEntries
  .filter((entry) => entry.type === "expense" && entry.source !== "order")
  .map((entry) => ({ title: entry.title || "مصروف", amount: toNumber(entry.amount), date: entryDate(entry.createdAt), goods: isGoods(entry) }));

export const inPeriod = ({ date }, { from, to }) => (!from || date >= from) && (!to || (date !== "" && date <= to));

export const monthOf = (date) => String(date || "").slice(0, 7);

export function monthPeriod(month) {
  const [year, number] = month.split("-").map(Number);
  return { from: `${month}-01`, to: localDate(new Date(year, number, 0)) };
}

export function summarize(events, expenses = []) {
  const profit = round2(sumOf(events, "profit"));
  const running = round2(sumOf(expenses.filter((e) => !e.goods), "amount"));
  return {
    revenue: round2(sumOf(events, "total")), cost: round2(sumOf(events, "cost")),
    discount: round2(sumOf(events, "discount")), profit,
    returned: round2(-sumOf(events.filter((e) => e.kind === "return"), "total")),
    expenses: running, goods: round2(sumOf(expenses.filter((e) => e.goods), "amount")),
    net: round2(profit - running),
  };
}

export function monthlySummaries(events, expenses = []) {
  const months = [...new Set([...events, ...expenses.filter((e) => !e.goods)].map((e) => monthOf(e.date)))];
  return months.filter(Boolean).sort().reverse().map((month) => ({
    month,
    ...summarize(events.filter((e) => monthOf(e.date) === month), expenses.filter((e) => monthOf(e.date) === month)),
  }));
}

export function expensesByTitle(expenses) {
  const totals = new Map();
  expenses.filter((e) => !e.goods).forEach((e) => totals.set(e.title, round2((totals.get(e.title) || 0) + e.amount)));
  return [...totals].map(([title, amount]) => ({ title, amount })).sort((a, b) => b.amount - a.amount);
}
