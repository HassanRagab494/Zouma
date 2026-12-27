import {
  buildOrderAccounting, createProductLookup, findOrderIndex, getOrderFinancials, getStockChanges, withLedgerIds,
} from "./orderAccounting";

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
  const stamped = withLedgerIds("c", [{ n: 1 }, { n: 2 }], () => "x");
  expect(stamped.map((o) => o.ledgerId)).toEqual(["order_c_0", "order_c_1"]);
  expect(withLedgerIds("c", [stamped[1], { n: 3 }], () => "x").map((o) => o.ledgerId)).toEqual(["order_c_1", "order_c_x"]);
});

test("الأوردر بيتلاقى بعد ما ترتيبه يتغير", () => {
  const a = { date: "1", items: [item(1)], ledgerId: "a" };
  const b = { date: "2", items: [item(2)], ledgerId: "b" };
  expect(findOrderIndex([b], b, 1)).toBe(0);
  expect(findOrderIndex([b], { date: "2", items: [item(2)] }, 1)).toBe(0);
  expect(findOrderIndex([b], a, 0)).toBe(-1);
});
