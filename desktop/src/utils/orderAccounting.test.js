import {
  buildOrderAccounting, createProductLookup, expandLedgerPayments, findOrderIndex, getOrderFinancials, getOrderPayments,
  getStockChanges, ledgerEntryForOrder, reconcilePayments, stockShortageMessage, withLedgerIds,
} from "./orderAccounting";
import { localDate } from "./localDate";
import { applyStockEdit } from "./stockEdit";

const find = createProductLookup([{ id: "p1", name: "قميص", wholesalePrice: 60 }]);
const item = (qty, extra = {}) => ({ productId: "p1", name: "قميص", qty, price: 100 * qty, ...extra });

test("التكلفة والخصم والمكسب بيتحسبوا على الكمية", () => {
  expect(buildOrderAccounting({ items: [item(3)], discountPercentage: 10 }, find)).toMatchObject({
    total: "270.00", discount: 30, cost: 180, profit: 90, costIncomplete: false,
  });
});

test("نسبة خصم فاضية ماتبوظش الإجمالي", () => {
  expect(buildOrderAccounting({ items: [item(1)], discountPercentage: "" }, find).total).toBe("100.00");
});

test("تعديل الأوردر بيحافظ على تكلفة وقت البيع", () => {
  const previous = { items: [item(1, { unitCost: 50 })], cost: 50 };
  expect(buildOrderAccounting({ items: [item(2)] }, find, previous).cost).toBe(100);
  expect(buildOrderAccounting({ items: [item(1)] }, find, { items: [item(1)], cost: 45 }).cost).toBe(45);
});

test("تغيير الصنف مايورثش تكلفة الصنف القديم", () => {
  const previous = { items: [{ productId: "p2", name: "بنطلون", qty: 1, unitCost: 500 }], cost: 500 };
  expect(buildOrderAccounting({ items: [item(1, { unitCost: 500 })] }, find, previous).cost).toBe(60);
});

test("الطلب القديم بيتحسب تقديري والصنف المجهول بيتعلّم", () => {
  expect(getOrderFinancials({ total: "180.00", discountPercentage: 10, items: [item(2)] }, find)).toMatchObject({
    cost: 120, discount: 20, profit: 60, estimated: true, costIncomplete: false,
  });
  expect(getOrderFinancials({ total: 50, items: [{ name: "حاجة", price: 50 }] }, find).costIncomplete).toBe(true);
  expect(getOrderFinancials({ total: 50, cost: 20, profit: 30 }, find)).toMatchObject({ cost: 20, profit: 30, estimated: false });
});

test("فرق المخزون بين القديم والجديد", () => {
  expect([...getStockChanges([item(2)], [item(5)])]).toEqual([["p1", -3]]);
  expect([...getStockChanges([item(2)], [item(1), item(1)])]).toEqual([]);
  expect([...getStockChanges([item(2)], [{ productId: "p2", qty: 1 }])]).toEqual([["p1", 2], ["p2", -1]]);
});

test("مفتاح الدفتر ثابت ومابيتكررش", () => {
  const stamped = withLedgerIds("c", [{ n: 1 }, { n: 2 }]);
  expect(stamped.map((o) => o.ledgerId)).toEqual(["order_c_0", "order_c_1"]);
  expect(withLedgerIds("c", [stamped[1], { n: 3 }]).map((o) => o.ledgerId)).toEqual(["order_c_1", "order_c_1_2"]);
});

test("الأوردر بيتلاقى بعد ما ترتيبه يتغير", () => {
  const a = { date: "1", items: [item(1)], ledgerId: "a" };
  const b = { date: "2", items: [item(2)], ledgerId: "b" };
  expect(findOrderIndex([b], b, 1)).toBe(0);
  expect(findOrderIndex([b], { date: "2", items: [item(2)] }, 1)).toBe(0);
  expect(findOrderIndex([b], a, 0)).toBe(-1);
});

const JAN = "2026-01-10T10:00:00.000Z";
const FEB = "2026-02-10T10:00:00.000Z";

test("كل دفعة بتفضل في شهرها", () => {
  const first = { paidAmount: 500, ledgerId: "x" };
  first.payments = getOrderPayments(first, null, null, JAN);
  const entry = ledgerEntryForOrder(first, "أحمد", null, JAN);
  const second = { ...first, paidAmount: 1000 };
  second.payments = getOrderPayments(second, first, entry, FEB);
  const updated = { id: "x", ...ledgerEntryForOrder(second, "أحمد", entry, FEB) };
  expect(updated.amount).toBe(1000);
  expect(expandLedgerPayments([updated]).map((e) => [e.amount, e.createdAt])).toEqual([[500, JAN], [500, FEB]]);
});

test("الأوردر القديم بياخد تاريخ حركته في الدفتر، أو تاريخ الأوردر لو مالوش حركة", () => {
  const old = { paidAmount: 50, date: "2026-01-05" };
  expect(getOrderPayments({ ...old, paidAmount: 80 }, old, { createdAt: JAN }, FEB))
    .toEqual([{ amount: 50, date: JAN }, { amount: 30, date: FEB }]);
  expect(getOrderPayments(old, old, null, FEB)).toEqual([{ amount: 50, date: "2026-01-05T12:00:00.000Z" }]);
});

test("تقليل المدفوع بيتشال من آخر دفعة", () => {
  const payments = [{ amount: 100, date: JAN }, { amount: 50, date: FEB }];
  expect(reconcilePayments(payments, 120, FEB)).toEqual([{ amount: 100, date: JAN }, { amount: 20, date: FEB }]);
  expect(reconcilePayments(payments, 40, FEB)).toEqual([{ amount: 40, date: JAN }]);
  expect(reconcilePayments(payments, 0, FEB)).toEqual([]);
});

test("مبلغ غيّرته نسخة قديمة من البرنامج بيتحسب صح في الدفتر", () => {
  const entry = { id: "x", source: "order", amount: 150, createdAt: FEB, payments: [{ amount: 100, date: JAN }] };
  expect(expandLedgerPayments([entry]).map((e) => [e.amount, e.createdAt])).toEqual([[100, JAN], [50, FEB]]);
  const manual = { id: "m", source: "manual", amount: 5 };
  expect(expandLedgerPayments([manual])).toEqual([manual]);
});

test("البيع بأكتر من المتاح بيترفض، والتقليل مسموح حتى لو المخزون بالسالب", () => {
  const product = { id: "p1", name: "شاحن", stock: 1 };
  expect(stockShortageMessage([product], new Map([["p1", -5]]))).toContain("شاحن (ناقص 4)");
  expect(stockShortageMessage([product], new Map([["p1", -1]]))).toBe(null);
  expect(stockShortageMessage([{ ...product, stock: -3 }], new Map([["p1", 1]]))).toBe(null);
});

test("تعديل المنتج بيتحسب على المخزون الحالي", () => {
  expect(applyStockEdit(7, 10, 10)).toBe(7);
  expect(applyStockEdit(7, 10, 15)).toBe(12);
  expect(applyStockEdit(-4, -4, -4)).toBe(-4);
  expect(applyStockEdit(9, 10, 0)).toBe(0);
});

test("تاريخ اليوم بتوقيت الجهاز مش جرينتش", () => {
  expect(localDate(new Date(2026, 11, 28, 0, 30))).toBe("2026-12-28");
});
