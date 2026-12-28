import { repositories } from "../repositories";
import { commitLocal } from "./localTransaction";
import {
  buildOrderAccounting, createProductLookup, findOrderIndex, getOrderPayments, getStockChanges,
  ledgerEntryForOrder, stockShortageMessage, toNumber, withLedgerIds,
} from "../utils/orderAccounting";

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

    const { orders: nextOrders, ledgerId, order, previous, stockChanges = new Map() } = change(orders);

    const ledgerEntry = await repositories.ledger.getById(ledgerId);
    const products = (await Promise.all(
      [...stockChanges.keys()].map((id) => repositories.products.getById(id))
    )).filter(Boolean);

    const shortage = stockShortageMessage(products, stockChanges);
    if (shortage) throw new Error(shortage);

    const now = new Date().toISOString();
    const activeEntry = ledgerEntry && !ledgerEntry.isDeleted ? ledgerEntry : null;
    if (order) order.payments = getOrderPayments(order, previous, activeEntry, now);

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

// editing = { order, index } للتعديل، أو null لأوردر جديد
export function saveOrder({ clientId, form, products, editing = null }) {
  const items = form.items.map(({ searchQuery, showDropdown, ...rest }) => rest);
  const newLedgerId = `order_${clientId}_${createId()}`;
  return changeOrders(clientId, (orders) => {
    const position = editing ? locate(orders, editing.order, editing.index) : orders.length;
    const previous = editing ? orders[position] : null;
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
      updated.paidAmount = current.total;
    }
    if (wasDelivered && status !== "DELIVERED") {
      updated.paidAmount = current._originalPaidAmount ?? current.paidAmount ?? 0;
      delete updated._originalPaidAmount;
    }
    const next = [...orders];
    next[position] = updated;
    return { orders: next, ledgerId: current.ledgerId, order: updated, previous: current };
  });
}
