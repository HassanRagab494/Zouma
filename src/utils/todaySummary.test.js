import { summarizeToday } from "./todaySummary";

const TODAY = "2026-12-28";
const noon = new Date(2026, 11, 28, 12).toISOString();
const yesterday = new Date(2026, 11, 27, 12).toISOString();
const item = { productId: "p", name: "p", qty: 1, price: 100 };

test("مبيعات وتحصيل النهاردة بس", () => {
  const result = summarizeToday([
    { date: TODAY, total: 300, paidAmount: 100, items: [item], status: "NEW", payments: [{ amount: 100, date: noon }] },
    { date: "2026-12-20", total: 500, paidAmount: 500, items: [item], status: "DELIVERED", payments: [{ amount: 300, date: yesterday }, { amount: 200, date: noon }] },
  ], TODAY);
  expect(result).toEqual({ sales: 300, salesCount: 1, collected: 300, openOrders: 1 });
});

test("المرتجع بيتخصم في يومه، والأوردر اللي رجع كله مش مستني تسليم", () => {
  const result = summarizeToday([{
    date: "2026-12-20", total: 0, paidAmount: 0, items: [], status: "NEW",
    returns: [{ date: TODAY, total: 200, items: [item] }],
    payments: [{ amount: 200, date: yesterday }, { amount: -200, date: noon }],
  }], TODAY);
  expect(result).toEqual({ sales: -200, salesCount: 0, collected: -200, openOrders: 0 });
});

test("أوردر قديم من غير دفعات ولا حالة", () => {
  expect(summarizeToday([{ date: TODAY, total: 80, paidAmount: 50, items: [item] }], TODAY))
    .toEqual({ sales: 80, salesCount: 1, collected: 50, openOrders: 1 });
});
