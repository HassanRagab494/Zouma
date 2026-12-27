import { collection, doc, runTransaction } from "firebase/firestore";
import {
  buildOrderAccounting, createProductLookup, findOrderIndex, getStockChanges, toNumber, withLedgerIds,
} from "../utils/orderAccounting";

// كل عملية هنا بتعدّل الأوردر والمخزون والدفتر في transaction واحدة:
// يا كله يتسجل يا مفيش حاجة تتسجل.

const ORDER_MOVED = "الأوردر ده اتعدل أو اتحذف من جهاز تاني. اقفل النافذة وجرّب تاني.";

const syncFields = (existing, now) => ({
  updatedAt: now,
  version: Number(existing.version || 0) + 1,
  isSynced: true,
  lastSyncedAt: now,
});

async function changeOrders(db, clientId, change) {
  return runTransaction(db, async (tx) => {
    const clientRef = doc(db, "clients", clientId);
    const clientSnap = await tx.get(clientRef);
    if (!clientSnap.exists()) throw new Error("العميل غير موجود");
    const client = clientSnap.data();
    const createId = () => doc(collection(db, "ledger")).id;
    const orders = withLedgerIds(clientId, client.orders, createId);

    const { orders: nextOrders, ledgerId, order, stockChanges = new Map() } = change(orders, createId);

    // Firestore لازم كل القراءات تكون قبل أي كتابة
    const ledgerRef = doc(db, "ledger", ledgerId);
    const ledgerSnap = await tx.get(ledgerRef);
    const productSnaps = await Promise.all(
      [...stockChanges.keys()].map((id) => tx.get(doc(db, "products", id)))
    );

    const now = new Date().toISOString();
    tx.update(clientRef, { orders: nextOrders, ...syncFields(client, now) });

    productSnaps.forEach((snap) => {
      if (!snap.exists()) return;
      const product = snap.data();
      tx.update(snap.ref, {
        stock: toNumber(product.stock) + stockChanges.get(snap.id),
        ...syncFields(product, now),
      });
    });

    const paid = order ? toNumber(order.paidAmount) : 0;
    if (paid > 0) {
      const existing = ledgerSnap.exists() ? ledgerSnap.data() : null;
      // تاريخ التحصيل بيفضل زي ما هو طول ما المبلغ ماتغيرش، عشان مايتنقلش لشهر تاني
      const keepDate = existing?.createdAt && toNumber(existing.amount) === paid;
      tx.set(ledgerRef, {
        title: "تحصيل طلبات", type: "income", amount: paid,
        note: `دفعة من ${client.name || "عميل"}`,
        source: "order", sourceId: ledgerId,
        createdAt: keepDate ? existing.createdAt : now,
      }, { merge: true });
    } else if (ledgerSnap.exists()) {
      tx.delete(ledgerRef);
    }
  });
}

const locate = (orders, order, index) => {
  const found = findOrderIndex(orders, order, index);
  if (found === -1) throw new Error(ORDER_MOVED);
  return found;
};

// editing = { order, index } للتعديل، أو null لأوردر جديد
export function saveOrder(db, { clientId, form, products, editing = null }) {
  const items = form.items.map(({ searchQuery, showDropdown, ...rest }) => rest);
  return changeOrders(db, clientId, (orders, createId) => {
    const position = editing ? locate(orders, editing.order, editing.index) : orders.length;
    const previous = editing ? orders[position] : null;
    const ledgerId = previous ? previous.ledgerId : `order_${clientId}_${createId()}`;
    const order = {
      ...form,
      paidAmount: toNumber(form.paidAmount),
      ...buildOrderAccounting({ ...form, items }, createProductLookup(products), previous),
      ledgerId,
    };
    if (order.status !== "DELIVERED") delete order._originalPaidAmount;
    const next = [...orders];
    next[position] = order;
    return { orders: next, ledgerId, order, stockChanges: getStockChanges(previous?.items, order.items) };
  });
}

export function removeOrder(db, { clientId, order, index }) {
  return changeOrders(db, clientId, (orders) => {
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

export function changeOrderStatus(db, { clientId, order, index, status }) {
  return changeOrders(db, clientId, (orders) => {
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
    return { orders: next, ledgerId: current.ledgerId, order: updated };
  });
}
