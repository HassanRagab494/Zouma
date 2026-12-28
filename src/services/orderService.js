import { collection, doc, runTransaction } from "firebase/firestore";
import {
  buildOrderAccounting, createProductLookup, findOrderIndex, getOrderPayments, getStockChanges,
  ledgerEntryForOrder, stockShortageMessage, toNumber, withLedgerIds,
} from "../utils/orderAccounting";
import { applyReturn, sameOrderContent, undoReturn } from "../utils/orderReturns";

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
    const orders = withLedgerIds(clientId, client.orders);

    const { orders: nextOrders, ledgerId, order, previous, refund, stockChanges = new Map() } = change(orders, createId);

    // Firestore لازم كل القراءات تكون قبل أي كتابة
    const ledgerRef = doc(db, "ledger", ledgerId);
    const ledgerSnap = await tx.get(ledgerRef);
    const productSnaps = await Promise.all(
      [...stockChanges.keys()].map((id) => tx.get(doc(db, "products", id)))
    );

    const shortage = stockShortageMessage(
      productSnaps.filter((snap) => snap.exists()).map((snap) => ({ ...snap.data(), id: snap.id })), stockChanges
    );
    if (shortage) throw new Error(shortage);

    const now = new Date().toISOString();
    const existing = ledgerSnap.exists() ? ledgerSnap.data() : null;
    if (order) order.payments = getOrderPayments(order, previous, existing, now, refund);
    tx.update(clientRef, { orders: nextOrders, ...syncFields(client, now) });

    productSnaps.forEach((snap) => {
      if (!snap.exists()) return;
      const product = snap.data();
      tx.update(snap.ref, {
        stock: toNumber(product.stock) + stockChanges.get(snap.id),
        ...syncFields(product, now),
      });
    });

    const entry = ledgerEntryForOrder(order, client.name, existing, now);
    if (entry) tx.set(ledgerRef, entry, { merge: true });
    else if (existing) tx.delete(ledgerRef);
  });
}

const locate = (orders, order, index) => {
  const found = findOrderIndex(orders, order, index);
  if (found === -1) throw new Error(ORDER_MOVED);
  return found;
};

const returnIds = (order) => (order.returns || []).map((r) => r.id).join();

// editing = { order, index } للتعديل، أو null لأوردر جديد
export function saveOrder(db, { clientId, form, products, editing = null }) {
  const items = form.items.map(({ searchQuery, showDropdown, ...rest }) => rest);
  return changeOrders(db, clientId, (orders, createId) => {
    const position = editing ? locate(orders, editing.order, editing.index) : orders.length;
    const previous = editing ? orders[position] : null;
    // مرتجع اتسجل أو اتلغى والنافذة مفتوحة: الحفظ كان هيرجّع الأصناف القديمة فوقه
    if (previous && returnIds(previous) !== returnIds(form)) throw new Error(ORDER_MOVED);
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
    return { orders: next, ledgerId, order, previous, stockChanges: getStockChanges(previous?.items, order.items) };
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
export function returnOrderItems(db, { clientId, order, index, lines, refund, products }) {
  const returnId = doc(collection(db, "ledger")).id;
  return changeOrders(db, clientId, (orders) => {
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

export function cancelOrderReturn(db, { clientId, order, index, returnId }) {
  return changeOrders(db, clientId, (orders) => {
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
