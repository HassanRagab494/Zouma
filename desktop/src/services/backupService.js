import { repositories } from "../repositories";
import { legacyLedgerId, toNumber } from "../utils/orderAccounting";

const text = (value) => String(value ?? "").trim();
const codeOf = (client) => text(client.clientCode || client.code);

// Timestamp بيتحول لنص في ملف JSON، وكمان بنقرا الشكل {seconds} لو موجود في ملف قديم
const toIso = (value) => {
  if (value?.toDate) return value.toDate().toISOString();
  if (value && typeof value.seconds === "number") return new Date(value.seconds * 1000).toISOString();
  return value;
};

// الكود عشوائي من 4 أرقام وممكن يتكرر، فلازم معاه الاسم أو التليفون
const sameClient = (a, b) => {
  const samePhone = text(a.phone) !== "" && text(a.phone) === text(b.phone);
  const sameName = text(a.name) !== "" && text(a.name) === text(b.name);
  const sameCode = codeOf(a) !== "" && codeOf(a) === codeOf(b);
  return (sameCode && (samePhone || sameName)) || (samePhone && sameName);
};
const sameProduct = (a, b) => text(a.name) !== "" && text(a.name) === text(b.name);

async function restoreCollection(repository, records, isSame, addLog, label) {
  const current = await repository.getAll({ includeDeleted: true });
  const stats = { added: 0, skipped: 0, failed: 0, addedIds: new Set() };
  for (const record of records) {
    const { id, ...data } = record;
    try {
      const active = current.filter((c) => !c.isDeleted);
      if (active.some((c) => (id && c.id === id) || isSame(c, record))) {
        stats.skipped++;
        addLog(`⏭️ تم تخطي ${label}: ${record.name} (موجود مسبقاً)`);
        continue;
      }
      const now = new Date().toISOString();
      const deletedCopy = current.find((c) => id && c.id === id);
      // نفس الـ id القديم عشان ربط الطلبات بالدفتر والمنتجات يفضل سليم
      const saved = await repository.insert({
        ...data,
        ...(id ? { id } : {}),
        createdAt: toIso(data.createdAt) || now,
        isDeleted: false,
        deletedAt: null,
        version: Math.max(Number(data.version || 0), Number(deletedCopy?.version || 0)),
        restoredAt: now,
      });
      if (deletedCopy) current.splice(current.indexOf(deletedCopy), 1);
      current.push(saved);
      stats.added++;
      stats.addedIds.add(saved.id);
      addLog(`✅ تم إضافة ${label}: ${record.name}`);
    } catch (err) {
      stats.failed++;
      addLog(`❌ خطأ في ${label} ${record.name}: ${err.message}`);
    }
  }
  return stats;
}

async function restoreLedger(entries, restoredClientIds, addLog) {
  const stats = { added: 0, skipped: 0, failed: 0 };
  const existing = new Set((await repositories.ledger.getAll()).map((e) => e.id));
  const orderPaid = new Map();
  const restoredKeys = new Set();
  (await repositories.customers.getAll()).forEach((client) =>
    (client.orders || []).forEach((order, index) => {
      const key = order.ledgerId || legacyLedgerId(client.id, index);
      orderPaid.set(key, toNumber(order.paidAmount));
      if (restoredClientIds.has(client.id)) restoredKeys.add(key);
    })
  );

  for (const { id, ...entry } of entries) {
    // حركة طلب اتحذف أو اتغير مبلغه بعد الباك أب ماترجعش، عشان الرصيد مايزيدش غلط
    const staleOrder = entry.source === "order" && !restoredKeys.has(id)
      && orderPaid.get(id) !== toNumber(entry.amount);
    if (!id || existing.has(id) || staleOrder) {
      stats.skipped++;
      continue;
    }
    try {
      await repositories.ledger.insert({
        ...entry, id, createdAt: toIso(entry.createdAt), isDeleted: false, deletedAt: null, restoredAt: new Date().toISOString(),
      });
      stats.added++;
    } catch (err) {
      stats.failed++;
      addLog(`❌ خطأ في حركة الدفتر ${entry.title}: ${err.message}`);
    }
  }
  addLog(`📒 الدفتر: تم إضافة ${stats.added} حركة وتخطي ${stats.skipped}`);
  return stats;
}

export async function restoreBackup(data, addLog = () => {}) {
  const clients = data.clients || [];
  const products = data.products || [];
  const ledger = data.ledger || [];

  addLog(`📋 بدء استرجاع ${clients.length} عميل...`);
  const clientStats = await restoreCollection(repositories.customers, clients, sameClient, addLog, "العميل");
  addLog(`📦 بدء استرجاع ${products.length} منتج...`);
  const productStats = await restoreCollection(repositories.products, products, sameProduct, addLog, "المنتج");
  let ledgerStats = { added: 0, skipped: 0, failed: 0 };
  if (data.ledger) ledgerStats = await restoreLedger(ledger, clientStats.addedIds, addLog);
  else addLog("ℹ️ الملف ده قديم ومفيهوش حركات الدفتر");

  return {
    clientsAdded: clientStats.added, clientsSkipped: clientStats.skipped,
    productsAdded: productStats.added, productsSkipped: productStats.skipped,
    ledgerAdded: ledgerStats.added, ledgerSkipped: ledgerStats.skipped,
    failed: clientStats.failed + productStats.failed + ledgerStats.failed,
  };
}
