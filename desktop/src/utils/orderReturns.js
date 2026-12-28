import { costItems, getOrderFinancials, isNumeric, itemsKey, round2, toNumber } from "./orderAccounting";
import { localDate } from "./localDate";

// المرتجع بيقلل أصناف الأوردر وإجماليه، وبيتسجل جوه order.returns بتاريخه وقيمته.
// كده كل الصفحات بتشوف الصافي، وتقرير الأرباح بيعرف يحط المرتجع في شهره.

const itemQty = (item) => toNumber(item.qty) || 1;

export const sameOrderContent = (a, b) =>
  itemsKey(a.items) === itemsKey(b.items) && toNumber(a.total) === toNumber(b.total)
  && toNumber(a.paidAmount) === toNumber(b.paidAmount);

// الفلوس اللي العميل دفعها زيادة عن إجمالي الأوردر الجديد
export const suggestedRefund = (order, returnTotal) =>
  Math.max(round2(toNumber(order.paidAmount) - (toNumber(order.total) - returnTotal)), 0);

// قيمة وتكلفة الأصناف الراجعة، من غير أي تعديل على الأوردر
export function previewReturn(order, lines, findProduct = () => undefined) {
  const items = order.items || [];
  const quantities = new Map();
  lines.forEach(({ index, qty }) => {
    const value = toNumber(qty);
    if (value === 0) return;
    if (!items[index] || value < 0 || value > itemQty(items[index])) throw new Error("كمية المرتجع أكبر من الموجود في الأوردر.");
    quantities.set(index, value);
  });

  const returned = [];
  const remaining = [];
  items.forEach((item, index) => {
    const qty = itemQty(item);
    const back = quantities.get(index) || 0;
    const price = back === qty ? toNumber(item.price) : round2((toNumber(item.price) * back) / qty);
    if (back > 0) returned.push({ ...item, qty: back, price });
    if (back < qty) remaining.push(back > 0 ? { ...item, qty: qty - back, price: round2(toNumber(item.price) - price) } : item);
  });

  // لو الأوردر كله رجع، بنرجّع أرقامه المسجلة بالظبط من غير فروق تقريب
  const everything = remaining.length === 0;
  const before = getOrderFinancials(order, findProduct);
  const gross = returned.reduce((sum, item) => sum + item.price, 0);
  const total = everything ? before.total
    : Math.min(round2(gross * (1 - toNumber(order.discountPercentage) / 100)), before.total);
  const costed = costItems(returned, findProduct, items);
  return {
    returned, remaining, total,
    discount: everything ? before.discount : Math.min(Math.max(round2(gross - total), 0), before.discount),
    cost: everything ? before.cost : Math.min(costed.cost, before.cost),
    estimated: before.estimated,
    costIncomplete: costed.costIncomplete,
  };
}

export function applyReturn(order, { id, lines, refund, now = new Date() }, findProduct) {
  const { returned, remaining, total, discount, cost, estimated, costIncomplete } = previewReturn(order, lines, findProduct);
  if (returned.length === 0) throw new Error("اختار الصنف والكمية اللي رجعت.");
  const refunded = toNumber(refund);
  if (refunded < 0 || refunded > toNumber(order.paidAmount)) throw new Error("المبلغ اللي هيرجع للعميل أكبر من اللي دفعه.");

  const nextTotal = round2(toNumber(order.total) - total);
  const next = {
    ...order,
    items: remaining,
    total: nextTotal.toFixed(2),
    paidAmount: round2(toNumber(order.paidAmount) - refunded),
    returns: [...(order.returns || []), {
      id, date: localDate(now), createdAt: now.toISOString(),
      items: returned, total, discount, cost, refund: refunded, estimated, costIncomplete,
    }],
  };
  if (isNumeric(order.discount) || remaining.length === 0) next.discount = round2(toNumber(order.discount || discount) - discount);
  // الأوردر القديم تكلفته بتفضل تقديرية، إلا لو رجع كله
  if (!estimated || remaining.length === 0) {
    next.cost = estimated ? 0 : round2(toNumber(order.cost) - cost);
    next.profit = round2(nextTotal - next.cost);
  }
  if (remaining.length === 0) next.costIncomplete = false;
  return next;
}

export function undoReturn(order, returnId) {
  const record = (order.returns || []).find((r) => r.id === returnId);
  if (!record) throw new Error("المرتجع ده اتلغى قبل كده.");

  const items = [...(order.items || [])];
  record.items.forEach((back) => {
    const index = items.findIndex((i) => (i.productId || "") === (back.productId || "") && i.name === back.name);
    if (index === -1) items.push(back);
    else items[index] = {
      ...items[index], qty: itemQty(items[index]) + itemQty(back), price: round2(toNumber(items[index].price) + toNumber(back.price)),
    };
  });

  const total = round2(toNumber(order.total) + toNumber(record.total));
  const next = {
    ...order,
    items,
    total: total.toFixed(2),
    paidAmount: round2(toNumber(order.paidAmount) + toNumber(record.refund)),
    payments: (order.payments || []).filter((p) => p.returnId !== returnId),
    returns: order.returns.filter((r) => r.id !== returnId),
  };
  if (isNumeric(order.discount)) next.discount = round2(toNumber(order.discount) + toNumber(record.discount));
  if (record.estimated) {
    delete next.cost;
    delete next.profit;
    delete next.costIncomplete;
  } else {
    next.cost = round2(toNumber(order.cost) + toNumber(record.cost));
    next.profit = round2(total - next.cost);
    next.costIncomplete = Boolean(order.costIncomplete || record.costIncomplete);
  }
  return next;
}
