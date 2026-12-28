import { repositories } from "../repositories";
import { commitLocal } from "./localTransaction";
import {
  buildOrderAccounting, createProductLookup, findOrderIndex, getOrderPayments, getStockChanges,
  ledgerEntryForOrder, stockShortageMessage, toNumber, withLedgerIds,
} from "../utils/orderAccounting";
import { applyReturn, sameOrderContent, undoReturn } from "../utils/orderReturns";

// نفس قواعد orderService بتاعة الموقع، بس على قاعدة بيانات الجهاز:
// الأوردر والمخزون والدفتر بيتسجلوا مع بعض أو مفيش حاجة تتسجل، وبعدها المزامنة بترفعهم.

const ORDER_MOVED = "الأوردر ده اتعدل أو اتحذف من جهاز تاني. اقفل النافذة وجرّب تاني.";
const MAX_ATTEMPTS = 5;

const createId = () => window.crypto.randomUUID();

function ledgerOperation(existing, ledgerId, order, clientName, now) {
  const active = existing && !existing.isDeleted ? existing : null;
  const expectedVersion = existing ? existing.version : null;
  const entry = ledgerEntryForOrder(order, clientName, active, now);

  if (!entry) return active ? { type: "delete", tableName: "ledger", id: ledgerId, expectedVersion } : null;
  return {
    type: existing ? "update" : "insert",
    tableName: "ledger",
    id: ledgerId,
    expectedVersion,
    data: { ...entry, isDeleted: false, deletedAt: null },
  };
}

async function changeOrders(clientId, change) {
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const client = await repositories.customers.getById(clientId);
    if (!client || client.isDeleted) throw new Error("العميل غير موجود");
    const orders = withLedgerIds(clientId, client.orders);

    const { orders: nextOrders, ledgerId, order, previous, refund, stockChanges = new Map() } = change(orders);

    const ledgerEntry = await repositories.ledger.getById(ledgerId);
    const products = (await Promise.all(
      [...stockChanges.keys()].map((id) => repositories.products.getById(id))
    )).filter(Boolean);

    const shortage = stockShortageMessage(products, stockChanges);
    if (shortage) throw new Error(shortage);

    const now = new Date().toISOString();
    const activeEntry = ledgerEntry && !ledgerEntry.isDeleted ? ledgerEntry : null;
    if (order) order.payments = getOrderPayments(order, previous, activeEntry, now, refund);

    const operations = [
      { type: "update", tableName: "customers", id: clientId, expectedVersion: client.version, data: { orders: nextOrders } },
      ...products.map((product) => ({
        type: "update", tableName: "products", id: product.id, expectedVersion: product.version,
        data: { stock: toNumber(product.stock) + stockChanges.get(product.id) },
      })),
      ledgerOperation(ledgerEntry, ledgerId, order, client.name, now),
    ].filter(Boolean);

    if (await commitLocal(operations)) return;
  }
  throw new Error("البيانات بتتغير من جهاز تاني دلوقتي. جرّب تاني.");
}

const locate = (orders, order, index) => {
  const found = findOrderIndex(orders, order, index);
  if (found === -1) throw new Error(ORDER_MOVED);
  return found;
};

const returnIds = (order) => (order.returns || []).map((r) => r.id).join();

// editing = { order, index } للتعديل، أو null لأوردر جديد
export function saveOrder({ clientId, form, products, editing = null }) {
  const items = form.items.map(({ searchQuery, showDropdown, ...rest }) => rest);
  const newLedgerId = `order_${clientId}_${createId()}`;
  return changeOrders(clientId, (orders) => {
    const position = editing ? locate(orders, editing.order, editing.index) : orders.length;
    const previous = editing ? orders[position] : null;
    // مرتجع اتسجل أو اتلغى والنافذة مفتوحة: الحفظ كان هيرجّع الأصناف القديمة فوقه
    if (previous && returnIds(previous) !== returnIds(form)) throw new Error(ORDER_MOVED);
    const ledgerId = previous ? previous.ledgerId : newLedgerId;
    const order = {
      ...form,
      paidAmount: toNumber(form.paidAmount),
      ...buildOrderAccounting({ ...form, items }, createProductLookup(products), previous),
      ledgerId,
    };
    if (order.status !== "DELIVERED") delete order._originalPaidAmount;
    const next = [...orders];
    next[position] = order;
    return { orders: next, ledgerId, order, previous, stockChanges: getStockChanges(previous?.items, order.items) };
  });
}

export function removeOrder({ clientId, order, index }) {
  return changeOrders(clientId, (orders) => {
    const position = locate(orders, order, index);
    const removed = orders[position];
    return {
      orders: orders.filter((_, i) => i !== position),
      ledgerId: removed.ledgerId,
      order: null,
      stockChanges: removed.status === "DELIVERED" ? new Map() : getStockChanges(removed.items, []),
    };
  });
}

export function changeOrderStatus({ clientId, order, index, status }) {
  return changeOrders(clientId, (orders) => {
    const position = locate(orders, order, index);
    const current = orders[position];
    const updated = { ...current, status };
    const wasDelivered = current.status === "DELIVERED";
    if (status === "DELIVERED" && !wasDelivered) {
      updated._originalPaidAmount = current.paidAmount ?? 0;
      // عميل ليه رصيد من مرتجع: اللي دفعه فعلاً مابينقصش
      if (toNumber(current.paidAmount) < toNumber(current.total)) updated.paidAmount = current.total;
    }
    if (wasDelivered && status !== "DELIVERED") {
      // لو فلوس رجعت للعميل بعد الاستلام، المدفوع مايرجعش أكتر من الموجود فعلاً
      updated.paidAmount = Math.min(
        toNumber(current._originalPaidAmount ?? current.paidAmount), toNumber(current.paidAmount)
      );
      delete updated._originalPaidAmount;
    }
    const next = [...orders];
    next[position] = updated;
    return { orders: next, ledgerId: current.ledgerId, order: updated, previous: current };
  });
}

// المرتجع بيتحسب على الأوردر زي ما المستخدم شايفه، فلو اتغير من جهاز تاني لازم يراجعه الأول
const locateUnchanged = (orders, order, index) => {
  const position = locate(orders, order, index);
  if (!sameOrderContent(orders[position], order)) throw new Error(ORDER_MOVED);
  return position;
};

// lines = [{ index, qty }] من أصناف الأوردر، و refund الفلوس اللي رجعت للعميل كاش
export function returnOrderItems({ clientId, order, index, lines, refund, products }) {
  const returnId = createId();
  return changeOrders(clientId, (orders) => {
    const position = locateUnchanged(orders, order, index);
    const current = orders[position];
    const updated = applyReturn(current, { id: returnId, lines, refund }, createProductLookup(products));
    const next = [...orders];
    next[position] = updated;
    return {
      orders: next, ledgerId: current.ledgerId, order: updated, previous: current,
      refund: { amount: toNumber(refund), returnId }, stockChanges: getStockChanges(current.items, updated.items),
    };
  });
}

export function cancelOrderReturn({ clientId, order, index, returnId }) {
  return changeOrders(clientId, (orders) => {
    const position = locateUnchanged(orders, order, index);
    const current = orders[position];
    const updated = undoReturn(current, returnId);
    const next = [...orders];
    next[position] = updated;
    return {
      orders: next, ledgerId: current.ledgerId, order: updated, previous: updated,
      stockChanges: getStockChanges(current.items, updated.items),
    };
  });
}
