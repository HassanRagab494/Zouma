import { createProductLookup, expandLedgerPayments, getOrderPayments, ledgerEntryForOrder, reconcilePayments } from "./orderAccounting";
import { applyReturn, previewReturn, sameOrderContent, suggestedRefund, undoReturn } from "./orderReturns";
import { expensesByTitle, getExpenses, getOrderEvents, inPeriod, monthlySummaries, monthPeriod, summarize } from "./profitReport";
import { clientBalance, invoiceMessage, reminderMessage, whatsAppNumber } from "./whatsapp";
import { createBarcode, findByBarcode, isEan13, normalizeBarcode } from "./barcode";
import { labelsHtml } from "./printLabels";

const find = createProductLookup([{ id: "p1", name: "شاحن", wholesalePrice: 60 }]);
const JAN = "2026-01-10T10:00:00.000Z";
const FEB = new Date(2026, 1, 10, 12);
const order = (extra = {}) => ({
  date: "2026-01-10", ledgerId: "x", status: "DELIVERED", discountPercentage: 10,
  items: [
    { productId: "p1", name: "شاحن", qty: 3, unitPrice: 100, price: 300, unitCost: 60 },
    { productId: "p2", name: "سماعة", qty: 1, unitPrice: 200, price: 200, unitCost: 150 },
  ],
  total: "450.00", discount: 50, cost: 330, profit: 120, costIncomplete: false,
  paidAmount: 450, payments: [{ amount: 450, date: JAN }], ...extra,
});
const back = (o, lines, refund) => applyReturn(o, { id: "r1", lines, refund, now: FEB }, find);

test("مرتجع جزئي بيقلل الكمية والإجمالي والتكلفة بعد الخصم", () => {
  const next = back(order(), [{ index: 0, qty: 1 }], 90);
  expect(next).toMatchObject({ total: "360.00", discount: 40, cost: 270, profit: 90, paidAmount: 360 });
  expect(next.items[0]).toMatchObject({ qty: 2, price: 200 });
  expect(next.returns[0]).toMatchObject({ id: "r1", date: "2026-02-10", total: 90, discount: 10, cost: 60, refund: 90 });
  expect(JSON.stringify(next)).toBe(JSON.stringify(JSON.parse(JSON.stringify(next))));
});

test("إلغاء المرتجع بيرجّع الأوردر زي ما كان", () => {
  const all = [{ index: 0, qty: 3 }, { index: 1, qty: 1 }];
  [[[{ index: 0, qty: 1 }], 90], [[{ index: 1, qty: 1 }], 0], [all, 450]].forEach(([lines, refund]) => {
    const undone = undoReturn(back(order(), lines, refund), "r1");
    expect(sameOrderContent({ ...undone, items: [...undone.items].sort((a, b) => a.price < b.price) }, order())).toBe(true);
    expect(undone).toMatchObject({ total: "450.00", discount: 50, cost: 330, profit: 120, paidAmount: 450, returns: [] });
  });
});

test("رجوع الأوردر كله بيصفّره من غير كسور", () => {
  const odd = order({ items: [{ productId: "p1", name: "شاحن", qty: 3, price: 100, unitCost: 33.33 }], total: "66.67", discountPercentage: 33.33, discount: 33.33, cost: 99.99, paidAmount: 66.67 });
  expect(back(odd, [{ index: 0, qty: 3 }], 66.67)).toMatchObject({ items: [], total: "0.00", discount: 0, cost: 0, profit: 0, paidAmount: 0 });
});

test("المبلغ المقترح هو الزيادة اللي دفعها العميل بس", () => {
  expect(suggestedRefund(order(), 90)).toBe(90);
  expect(suggestedRefund(order({ paidAmount: 400 }), 90)).toBe(40);
  expect(suggestedRefund(order({ paidAmount: 100 }), 90)).toBe(0);
});

test("مرتجع أكبر من الموجود أو فلوس أكتر من المدفوع بيترفض", () => {
  expect(() => previewReturn(order(), [{ index: 0, qty: 4 }], find)).toThrow();
  expect(() => previewReturn(order(), [{ index: 7, qty: 1 }], find)).toThrow();
  expect(() => back(order({ paidAmount: 50 }), [{ index: 0, qty: 1 }], 60)).toThrow();
  expect(() => back(order(), [], 0)).toThrow();
});

test("الأوردر القديم من غير تكلفة بيفضل تقديري", () => {
  const old = order({ items: [{ productId: "p1", name: "شاحن", qty: 2, price: 200 }], total: "180.00", cost: undefined, profit: undefined, discount: undefined });
  const next = back(old, [{ index: 0, qty: 1 }], 0);
  expect(next).toMatchObject({ total: "90.00" });
  expect(next.cost).toBe(undefined);
  expect(next.returns[0]).toMatchObject({ cost: 60, discount: 10, estimated: true });
  expect(getOrderEvents(next, find)[0]).toMatchObject({ total: 180, cost: 120, discount: 20, estimated: true });
});

test("الفلوس اللي رجعت بتتسجل في شهرها والدفعة القديمة مكانها", () => {
  const before = order();
  const all = [{ index: 0, qty: 3 }, { index: 1, qty: 1 }];
  const next = back(before, all, 450);
  next.payments = getOrderPayments(next, before, { createdAt: JAN }, FEB.toISOString(), { amount: 450, returnId: "r1" });
  const entry = { id: "x", ...ledgerEntryForOrder(next, "أحمد", null, FEB.toISOString()) };
  expect(entry.amount).toBe(0);
  expect(expandLedgerPayments([entry]).map((e) => [e.type, e.amount, e.createdAt]))
    .toEqual([["income", 450, JAN], ["expense", 450, FEB.toISOString()]]);
  expect(ledgerEntryForOrder({ paidAmount: 0 }, "أحمد", null, JAN)).toBe(null);
});

test("تصحيح المدفوع بعد مرتجع مابيمسش المرتجع", () => {
  const payments = [{ amount: 500, date: JAN }, { amount: -100, date: "f", returnId: "r1" }];
  expect(reconcilePayments(payments, 300, "now")).toEqual([{ amount: 400, date: JAN }, payments[1]]);
  expect(reconcilePayments(payments, 450, "now")).toEqual([...payments, { amount: 50, date: "now" }]);
});

test("المرتجع بيتخصم من أرباح شهره مش شهر البيع", () => {
  const events = getOrderEvents(back(order(), [{ index: 0, qty: 1 }], 90), find);
  const expenses = getExpenses([
    { type: "expense", title: "إيجار", amount: 50, createdAt: FEB.toISOString() },
    { type: "expense", title: "بضاعة", amount: 1000, createdAt: FEB.toISOString() },
    { type: "expense", title: "أي حاجة", amount: 700, source: "product", createdAt: FEB.toISOString() },
    { type: "income", title: "دخل", amount: 9, createdAt: FEB.toISOString() },
  ]);
  const [feb, jan] = monthlySummaries(events, expenses);
  expect(jan).toMatchObject({ month: "2026-01", revenue: 450, cost: 330, discount: 50, profit: 120, expenses: 0, net: 120 });
  expect(feb).toMatchObject({ month: "2026-02", revenue: -90, cost: -60, profit: -30, returned: 90, expenses: 50, goods: 1700, net: -80 });
  expect(expensesByTitle(expenses)).toEqual([{ title: "إيجار", amount: 50 }]);
  expect(summarize(events.filter((e) => inPeriod(e, monthPeriod("2026-01")))).revenue).toBe(450);
  expect(monthPeriod("2024-02")).toEqual({ from: "2024-02-01", to: "2024-02-29" });
});

test("رسائل واتساب فيها الأرقام الصح", () => {
  expect(["01012345678", "+20 101 234 5678", "00201012345678", "1012345678", "٠١٠١٢٣٤٥٦٧٨"].map(whatsAppNumber)).toEqual(Array(5).fill("201012345678"));
  expect(whatsAppNumber(undefined)).toBe("");
  const text = invoiceMessage({ name: "أحمد" }, order({ paidAmount: 100 }));
  expect(text).toContain("- شاحن × 3: 300 ج");
  expect(text).toContain("الخصم (10%): 50 ج");
  expect(text).toContain("الباقي: 350 ج");
  const client = { name: "أحمد", orders: [order({ paidAmount: 100 }), order({ paidAmount: 480 })] };
  expect(clientBalance(client)).toBe(320);
  expect(reminderMessage(client)).toContain("رصيد ليك اتخصم: 30 ج");
});

test("الباركود الجديد صحيح ومابيتكررش، والأرقام العربي بتتقرا", () => {
  const taken = createBarcode([], () => 0);
  expect(isEan13(taken)).toBe(true);
  expect(isEan13("4006381333931")).toBe(true);
  expect(isEan13("4006381333932")).toBe(false);
  let calls = 0;
  expect(createBarcode([{ barcode: taken }], () => (calls++ < 10 ? 0 : 0.55))).not.toBe(taken);
  expect(normalizeBarcode(" ٤٠٠ ")).toBe("400");
  expect(findByBarcode([{ id: 1, barcode: "400" }], "٤٠٠").id).toBe(1);
  expect(findByBarcode([{ id: 1 }], "")).toBe(undefined);
});

test("الملصق بيتطبع بعدد النسخ واسم المنتج مابيتنفذش ككود", () => {
  // jsdom مابيرسمش، والمكتبة بتقيس عرض النص بس
  jest.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({ measureText: () => ({ width: 50 }) });
  const html = labelsHtml({ name: "<img src=x>", sellingPrice: 50, barcode: "ABC-1" }, 3, "label");
  expect(html.match(/class="label"/g)).toHaveLength(3);
  expect(html).not.toContain("<img");
});
