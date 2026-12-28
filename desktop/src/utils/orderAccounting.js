// حسابات الأوردر: دوال صافية من غير أي اتصال بقاعدة البيانات

export const toNumber = (value) => {
  const n = parseFloat(value);
  return Number.isFinite(n) ? n : 0;
};

export const isNumeric = (value) => Number.isFinite(parseFloat(value));
export const round2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;
const normalizeName = (name) => String(name || "").trim().toLowerCase();

// بيرجع دالة تجيب المنتج بالـ id، ولو مش موجود بالاسم
export function createProductLookup(products = []) {
  const byId = new Map(products.map((p) => [p.id, p]));
  const byName = new Map();
  products.forEach((p) => {
    const key = normalizeName(p.name);
    // المنتج الحالي له الأولوية على منتج محذوف بنفس الاسم
    if (key && (!byName.has(key) || byName.get(key).isDeleted)) byName.set(key, p);
  });
  return (item) => byId.get(item.productId) || byName.get(normalizeName(item.name));
}

export const itemsKey = (items = []) =>
  JSON.stringify(items.map((i) => [i.productId || "", normalizeName(i.name), toNumber(i.qty) || 1]));

export function costItems(items, findProduct, previousItems = []) {
  const itemId = (i) => i.productId || normalizeName(i.name);
  const oldCosts = new Map(
    previousItems.filter((i) => isNumeric(i.unitCost)).map((i) => [itemId(i), toNumber(i.unitCost)])
  );
  let cost = 0;
  let costIncomplete = false;
  const costed = items.map(({ unitCost: _ignored, ...item }) => {
    const wholesale = findProduct(item)?.wholesalePrice;
    const unitCost = oldCosts.get(itemId(item)) ?? (isNumeric(wholesale) ? toNumber(wholesale) : null);
    if (unitCost === null) {
      costIncomplete = true;
      return item;
    }
    cost += unitCost * (toNumber(item.qty) || 1);
    return { ...item, unitCost };
  });
  return { items: costed, cost: round2(cost), costIncomplete };
}

// price في الصنف هو إجمالي السطر (سعر الوحدة × الكمية)
export function buildOrderAccounting(order, findProduct, previous = null) {
  const subTotal = order.items.reduce((sum, i) => sum + toNumber(i.price), 0);
  const total = round2(subTotal * (1 - toNumber(order.discountPercentage) / 100));
  const costed = costItems(order.items, findProduct, previous?.items);
  let { cost, costIncomplete } = costed;

  // لو الأصناف والكميات زي ما هي، التكلفة المسجلة وقت البيع ماتتغيرش
  if (isNumeric(previous?.cost) && itemsKey(previous.items) === itemsKey(order.items)) {
    cost = toNumber(previous.cost);
    costIncomplete = Boolean(previous.costIncomplete);
  }

  return {
    items: costed.items,
    total: total.toFixed(2),
    discount: round2(subTotal - total),
    cost,
    profit: round2(total - cost),
    costIncomplete,
  };
}

// أرقام صفحة الأرباح. الطلبات القديمة اللي مالهاش تكلفة مسجلة بتتحسب بسعر الجملة الحالي
export function getOrderFinancials(order, findProduct) {
  const total = toNumber(order.total);
  const items = order.items || [];
  const percentage = toNumber(order.discountPercentage);

  let discount = toNumber(order.discount);
  if (!isNumeric(order.discount) && percentage > 0) {
    discount = round2((items.reduce((sum, i) => sum + toNumber(i.price), 0) * percentage) / 100);
  }

  if (isNumeric(order.cost)) {
    const cost = toNumber(order.cost);
    const profit = isNumeric(order.profit) ? toNumber(order.profit) : round2(total - cost);
    return { total, discount, cost, profit, estimated: false, costIncomplete: Boolean(order.costIncomplete) };
  }

  const { cost, costIncomplete } = costItems(items, findProduct, items);
  return {
    total, discount, cost, profit: round2(total - cost),
    estimated: true, costIncomplete: costIncomplete || items.length === 0,
  };
}

// التغيير المطلوب في مخزون كل منتج: موجب = يرجع للمخزون، سالب = يتخصم
export function getStockChanges(oldItems = [], newItems = []) {
  const changes = new Map();
  const add = (items, sign) => items.forEach((item) => {
    if (!item.productId) return;
    changes.set(item.productId, (changes.get(item.productId) || 0) + sign * toNumber(item.qty));
  });
  add(oldItems, 1);
  add(newItems, -1);
  return new Map([...changes].filter(([, change]) => change !== 0));
}

export const legacyLedgerId = (clientId, index) => `order_${clientId}_${index}`;

// كل أوردر بياخد ledgerId ثابت بدل الاعتماد على ترتيبه. الأوردرات القديمة
// بتاخد نفس المفتاح اللي حركتها متسجلة بيه حالياً، فمفيش حاجة بتتنقل في الدفتر.
// المفتاح لازم يطلع هو هو على الموقع والبرنامج، عشان الدمج بينهم يعرف إن ده نفس الأوردر.
export function withLedgerIds(clientId, orders = []) {
  const used = new Set(orders.map((o) => o.ledgerId).filter(Boolean));
  return orders.map((order, index) => {
    if (order.ledgerId) return order;
    let ledgerId = legacyLedgerId(clientId, index);
    while (used.has(ledgerId)) ledgerId += "_2";
    used.add(ledgerId);
    return { ...order, ledgerId };
  });
}

// بيلاقي الأوردر في أحدث نسخة من العميل حتى لو ترتيبه اتغير من جهاز تاني
export function findOrderIndex(orders, order, index) {
  if (order.ledgerId) {
    const byId = orders.findIndex((o) => o.ledgerId === order.ledgerId);
    if (byId !== -1) return byId;
  }
  const key = (o) => JSON.stringify([o.date || "", itemsKey(o.items)]);
  const wanted = key(order);
  if (orders[index] && key(orders[index]) === wanted) return index;
  return orders.findIndex((o) => key(o) === wanted);
}

// رسالة لو المخزون مايكفيش الأوردر، أو null لو كله متاح. الكمية اللي بترجع للمخزون مابتتمنعش أبداً
export function stockShortageMessage(products, stockChanges) {
  const short = products
    .map((p) => ({ name: p.name, change: stockChanges.get(p.id) || 0, left: toNumber(p.stock) + (stockChanges.get(p.id) || 0) }))
    .filter(({ change, left }) => change < 0 && left < 0);
  if (short.length === 0) return null;
  return `الكمية المتاحة في المخزن مش كفاية: ${short.map(({ name, left }) => `${name} (ناقص ${-left})`).join("، ")}`;
}

const toIsoDate = (value) => {
  const date = value?.toDate ? value.toDate() : new Date(value || NaN);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
};

// بيخلي مجموع الدفعات يساوي المدفوع: الزيادة دفعة جديدة بتاريخها،
// والنقص تصحيح بيتشال من آخر دفعة، عشان الشهور القديمة ماتتغيرش.
// الدفعة السالبة فلوس رجعت للعميل مع مرتجع، ومعاها returnId
export function reconcilePayments(payments, paid, date) {
  const next = (Array.isArray(payments) ? payments : [])
    .map((p) => ({ ...p, amount: toNumber(p.amount) })).filter((p) => p.amount !== 0);
  let diff = round2(Math.max(toNumber(paid), 0) - next.reduce((sum, p) => sum + p.amount, 0));
  if (diff > 0) next.push({ amount: diff, date });
  for (let i = next.length - 1; i >= 0 && diff < 0; i--) {
    if (next[i].amount < 0) continue;
    const left = round2(next[i].amount + diff);
    if (left > 0) next[i] = { ...next[i], amount: left };
    else next.splice(i, 1);
    diff = Math.min(left, 0);
  }
  return next;
}

// دفعات الأوردر بعد الحفظ. اللي اتدفع قبل كده بياخد تاريخ حركته في الدفتر، أو تاريخ الأوردر لو مالوش حركة
// refund = { amount, returnId } لو في فلوس رجعت للعميل في نفس العملية
export function getOrderPayments(order, previous, ledgerEntry, now, refund = null) {
  const orderDate = previous?.date && toIsoDate(`${previous.date}T12:00:00.000Z`);
  const before = previous
    ? reconcilePayments(previous.payments, previous.paidAmount, toIsoDate(ledgerEntry?.createdAt) || orderDate || now)
    : [];
  if (refund?.amount > 0) before.push({ amount: -refund.amount, date: now, returnId: refund.returnId });
  return reconcilePayments(before, order.paidAmount, now);
}

// حركة الدفتر المطابقة للأوردر، أو null لو مفيش مبلغ مدفوع. amount هو الإجمالي و payments تفصيله.
// أوردر فلوسه رجعت كلها حركته بتفضل موجودة بصفر، عشان الدفعة والمرتجع يفضلوا ظاهرين كل واحد في شهره
export function ledgerEntryForOrder(order, clientName, existing, now) {
  if (!order) return null;
  const paid = Math.max(toNumber(order.paidAmount), 0);
  const hasRefund = (order.payments || []).some((p) => toNumber(p.amount) < 0);
  if (paid === 0 && !hasRefund) return null;
  const sameAmount = existing && toNumber(existing.amount) === paid;
  const payments = reconcilePayments(order.payments, paid, (sameAmount && toIsoDate(existing.createdAt)) || now);
  return {
    title: "تحصيل طلبات", type: "income", amount: paid, payments,
    note: `دفعة من ${clientName || "عميل"}`,
    source: "order", sourceId: order.ledgerId,
    createdAt: payments[payments.length - 1].date,
  };
}

// صف لكل دفعة في صفحة الدفتر. لو نسخة قديمة من البرنامج غيّرت المبلغ، الفرق بياخد تاريخ الحركة
export function expandLedgerPayments(entries) {
  return entries.flatMap((entry) => {
    if (entry.source !== "order" || !Array.isArray(entry.payments)) return [entry];
    return reconcilePayments(entry.payments, entry.amount, entry.createdAt)
      .map((payment, index) => ({
        ...entry,
        rowId: `${entry.id}_${index}`,
        amount: Math.abs(payment.amount),
        createdAt: payment.date,
        ...(payment.amount < 0 && {
          title: "مرتجع طلبات", type: "expense", note: String(entry.note || "").replace("دفعة من", "فلوس رجعت لـ"),
        }),
      }));
  });
}
