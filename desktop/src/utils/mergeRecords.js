import { getStockChanges, toNumber, withLedgerIds } from "./orderAccounting";

// دمج ثلاثي: base = آخر نسخة كانت متطابقة بين الجهاز و Firestore،
// local = تعديل الجهاز، remote = النسخة الموجودة على Firestore دلوقتي.

const SYNC_FIELDS = new Set([
  "id", "createdAt", "updatedAt", "version", "deviceId", "isSynced", "lastSyncedAt", "uploads",
]);

// Firestore بيرجع المفاتيح بترتيب مختلف، فالمقارنة لازم ماتتأثرش بالترتيب
const canonical = (value) => {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.keys(value).sort()
      .filter((key) => value[key] !== undefined).map((key) => [key, canonical(value[key])]));
  }
  return value ?? null;
};
export const sameValue = (a, b) => JSON.stringify(canonical(a)) === JSON.stringify(canonical(b));

const changedAt = (record) => Math.max(...[record.updatedAt, record.deletedAt].map((d) => new Date(d || 0).getTime() || 0));

function mergeFields(base, local, remote, localWins, skip = []) {
  const merged = { ...remote };
  new Set([...Object.keys(local), ...Object.keys(remote)]).forEach((key) => {
    if (SYNC_FIELDS.has(key) || skip.includes(key) || sameValue(local[key], remote[key])) return;
    const localChanged = !base || !sameValue(local[key], base[key]);
    const remoteChanged = !base || !sameValue(remote[key], base[key]);
    if (localChanged && (!remoteChanged || localWins)) merged[key] = local[key];
  });
  return merged;
}

// تأثير تغيير الأوردر على المخزون. حذف أوردر اتسلم مابيرجعش بضاعة
const stockEffect = (from, to) => {
  if (!to && from.status === "DELIVERED") return new Map();
  return getStockChanges(from.items, to ? to.items : []);
};

function mergeOrders(clientId, base, local, remote, localWins) {
  const stamp = (record) => withLedgerIds(clientId, record?.orders || []);
  const byId = (orders) => new Map(orders.map((order) => [order.ledgerId, order]));
  const [localOrders, remoteOrders] = [stamp(local), stamp(remote)];
  const [b, l, r] = [stamp(base), localOrders, remoteOrders].map(byId);
  const orders = [];
  const conflicts = [];

  // ترتيب Firestore الأول، وبعده الأوردرات اللي على الجهاز بس
  new Set([...r.keys(), ...l.keys()]).forEach((id) => {
    const [before, mine, theirs] = [b.get(id), l.get(id), r.get(id)];
    if (sameValue(mine, theirs)) return orders.push(theirs);
    if (before && sameValue(mine, before)) return theirs && orders.push(theirs);
    if (before && sameValue(theirs, before)) return mine && orders.push(mine);
    if (!before && (!mine || !theirs)) return orders.push(mine || theirs);

    // الاتنين غيّروا نفس الأوردر: التعديل بيكسب الحذف، وبين تعديلين الأحدث بيكسب
    const useMine = mine && (!theirs || localWins);
    const winner = useMine ? mine : theirs;
    const loser = useMine ? theirs : mine;
    // الطرفين غيّروا المخزون، فتأثير اللي خسر لازم يتلغي
    const undo = before ? [...stockEffect(before, loser)].map(([productId, change]) => [productId, -change]) : [];
    conflicts.push({ order: winner, undoStock: new Map(undo) });
    return orders.push(winner);
  });

  const changed = (side) => !base || !sameValue(stamp(side), stamp(base));
  return { orders, conflicts, localChanged: changed(local), remoteChanged: changed(remote) };
}

export function mergeCustomer(id, base, local, remote) {
  const localWins = changedAt(local) >= changedAt(remote);
  const merged = mergeFields(base, local, remote, localWins, ["orders", "isDeleted", "deletedAt"]);
  const { orders, conflicts, localChanged, remoteChanged } = mergeOrders(id, base, local, remote, localWins);

  // عميل اتحذف من ناحية واتغيرت أوردراته من الناحية التانية بيفضل موجود
  let isDeleted = Boolean(local.isDeleted && remote.isDeleted);
  if (Boolean(local.isDeleted) !== Boolean(remote.isDeleted)) {
    const wasDeleted = Boolean(base?.isDeleted);
    if (wasDeleted) isDeleted = false;
    else isDeleted = local.isDeleted ? !remoteChanged : !localChanged;
  }
  const deletedAt = isDeleted ? local.deletedAt || remote.deletedAt || null : null;
  return { merged: { ...merged, orders, isDeleted, deletedAt }, conflicts };
}

export function mergeProduct(base, local, remote) {
  const localWins = changedAt(local) >= changedAt(remote);
  const merged = mergeFields(base, local, remote, localWins, base ? ["stock"] : []);
  // المخزون بيتجمع: اللي اتباع من البرنامج واللي اتباع من الموقع الاتنين بيتخصموا
  if (base) merged.stock = toNumber(remote.stock) + toNumber(local.stock) - toNumber(base.stock);
  return { merged, conflicts: [] };
}
