import { addDoc, collection, doc, getDocs, setDoc } from "firebase/firestore";
import { legacyLedgerId, toNumber } from "../utils/orderAccounting";

const text = (value) => String(value ?? "").trim();
const codeOf = (client) => text(client.clientCode || client.code);

// Timestamp بيتحول لنص في ملف JSON، وكمان بنقرا الشكل {seconds} لو موجود في ملف قديم
const toIso = (value) => {
  if (value?.toDate) return value.toDate().toISOString();
  if (value && typeof value.seconds === "number") return new Date(value.seconds * 1000).toISOString();
  return value;
};

const readAll = async (db, name) =>
  (await getDocs(collection(db, name))).docs.map((d) => ({ id: d.id, ...d.data() }));

export async function readLedgerForBackup(db) {
  return (await readAll(db, "ledger")).map((entry) => {
    const copy = { ...entry };
    ["createdAt", "updatedAt"].forEach((key) => { if (copy[key]) copy[key] = toIso(copy[key]); });
    return copy;
  });
}

// الكود عشوائي من 4 أرقام وممكن يتكرر، فلازم معاه الاسم أو التليفون
const sameClient = (a, b) => {
  const samePhone = text(a.phone) !== "" && text(a.phone) === text(b.phone);
  const sameName = text(a.name) !== "" && text(a.name) === text(b.name);
  const sameCode = codeOf(a) !== "" && codeOf(a) === codeOf(b);
  return (sameCode && (samePhone || sameName)) || (samePhone && sameName);
};
const sameProduct = (a, b) => text(a.name) !== "" && text(a.name) === text(b.name);

async function restoreCollection(db, name, records, isSame, addLog, label) {
  const current = await readAll(db, name);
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
      const restored = {
        ...data,
        createdAt: toIso(data.createdAt) || now,
        isDeleted: false,
        deletedAt: null,
        updatedAt: now,
        version: Math.max(Number(data.version || 0), Number(deletedCopy?.version || 0)) + 1,
        isSynced: true,
        lastSyncedAt: now,
        restoredAt: now,
      };
      // نفس الـ id القديم عشان ربط الطلبات بالدفتر والمنتجات يفضل سليم
      let newId = id;
      if (id) await setDoc(doc(db, name, id), restored);
      else newId = (await addDoc(collection(db, name), restored)).id;
      if (deletedCopy) current.splice(current.indexOf(deletedCopy), 1);
      current.push({ id: newId, ...restored });
      stats.added++;
      stats.addedIds.add(newId);
      addLog(`✅ تم إضافة ${label}: ${record.name}`);
    } catch (err) {
      stats.failed++;
      addLog(`❌ خطأ في ${label} ${record.name}: ${err.message}`);
    }
  }
  return stats;
}

async function restoreLedger(db, entries, restoredClientIds, addLog) {
  const stats = { added: 0, skipped: 0, failed: 0 };
  const existing = new Set((await readAll(db, "ledger")).map((e) => e.id));
  const orderPaid = new Map();
  const restoredKeys = new Set();
  (await readAll(db, "clients")).filter((c) => !c.isDeleted).forEach((client) =>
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
      const data = { ...entry, createdAt: toIso(entry.createdAt), restoredAt: new Date().toISOString() };
      await setDoc(doc(db, "ledger", id), data);
      stats.added++;
    } catch (err) {
      stats.failed++;
      addLog(`❌ خطأ في حركة الدفتر ${entry.title}: ${err.message}`);
    }
  }
  addLog(`📒 الدفتر: تم إضافة ${stats.added} حركة وتخطي ${stats.skipped}`);
  return stats;
}

export async function restoreBackup(db, data, addLog = () => {}) {
  const clients = data.clients || [];
  const products = data.products || [];
  const ledger = data.ledger || [];

  addLog(`📋 بدء استرجاع ${clients.length} عميل...`);
  const clientStats = await restoreCollection(db, "clients", clients, sameClient, addLog, "العميل");
  addLog(`📦 بدء استرجاع ${products.length} منتج...`);
  const productStats = await restoreCollection(db, "products", products, sameProduct, addLog, "المنتج");
  let ledgerStats = { added: 0, skipped: 0, failed: 0 };
  if (data.ledger) ledgerStats = await restoreLedger(db, ledger, clientStats.addedIds, addLog);
  else addLog("ℹ️ الملف ده قديم ومفيهوش حركات الدفتر");

  return {
    clientsAdded: clientStats.added, clientsSkipped: clientStats.skipped,
    productsAdded: productStats.added, productsSkipped: productStats.skipped,
    ledgerAdded: ledgerStats.added, ledgerSkipped: ledgerStats.skipped,
    failed: clientStats.failed + productStats.failed + ledgerStats.failed,
  };
}
