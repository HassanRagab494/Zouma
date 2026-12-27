import { doc, getDoc, runTransaction } from "firebase/firestore";
import { localDatabaseApi } from "../api/localDatabaseApi";
import { db } from "../firebaseConfig";
import { getFirebaseCollectionName } from "../repositories/firebaseCollectionRepository";
import { mergeCustomer, mergeProduct } from "../utils/mergeRecords";
import { ledgerEntryForOrder, toNumber } from "../utils/orderAccounting";

export const MERGED_TABLES = ["customers", "products"];

const withoutUndefined = (record) => JSON.parse(JSON.stringify(record));

// لو البرنامج اتقفل بعد ما الرفع نجح وقبل ما يتسجل على الجهاز، العلامة دي بتمنع حساب نفس التغيير مرتين
const wasUploaded = (remote, deviceId, item) => {
  const mark = remote?.uploads?.[deviceId];
  return Boolean(item.uploading && mark && mark.id === item.id && mark.version === item.uploading.version);
};

export async function uploadMerged(item, deviceId) {
  const { tableName, documentId, payload: local } = item;
  const ref = doc(db, getFirebaseCollectionName(tableName), documentId);
  let { base } = item;

  if (item.uploading) {
    const snapshot = await getDoc(ref);
    if (wasUploaded(snapshot.exists() ? snapshot.data() : null, deviceId, item)) base = item.uploading;
  }
  await localDatabaseApi.beginUpload(item.id, base, local);

  const result = await runTransaction(db, async (tx) => {
    const snapshot = await tx.get(ref);
    const remote = snapshot.exists() ? snapshot.data() : null;
    const { merged, conflicts } = !remote
      ? { merged: local, conflicts: [] }
      : tableName === "customers"
        ? mergeCustomer(documentId, base, local, remote)
        : mergeProduct(base, local, remote);

    const undoStock = new Map();
    conflicts.forEach((conflict) => conflict.undoStock.forEach((change, productId) =>
      undoStock.set(productId, (undoStock.get(productId) || 0) + change)
    ));

    // Firestore لازم كل القراءات تكون قبل أي كتابة
    const ledgerSnaps = await Promise.all(conflicts.map(({ order }) => tx.get(doc(db, "ledger", order.ledgerId))));
    const productSnaps = await Promise.all([...undoStock.keys()].map((id) => tx.get(doc(db, "products", id))));

    const now = new Date().toISOString();
    const syncFields = (existing) => ({
      updatedAt: now, version: Number(existing?.version || 0) + 1, isSynced: true, lastSyncedAt: now,
    });
    const record = withoutUndefined({
      ...merged,
      ...syncFields({ version: Math.max(Number(remote?.version || 0), Number(local.version || 0)) }),
      id: documentId,
      createdAt: remote?.createdAt || local.createdAt,
      deviceId,
      uploads: { ...remote?.uploads, [deviceId]: { id: item.id, version: local.version } },
    });
    tx.set(ref, record);

    productSnaps.forEach((snap) => {
      const change = undoStock.get(snap.ref.id);
      if (!snap.exists() || !change) return;
      tx.update(snap.ref, { stock: toNumber(snap.data().stock) + change, ...syncFields(snap.data()) });
    });

    const ledger = conflicts.map(({ order }, index) => {
      const snap = ledgerSnaps[index];
      const entry = ledgerEntryForOrder(order, merged.name, snap.exists() ? snap.data() : null, now);
      if (entry) tx.set(snap.ref, entry, { merge: true });
      else if (snap.exists()) tx.delete(snap.ref);
      return { id: order.ledgerId, entry };
    });
    return { record, ledger };
  });

  await localDatabaseApi.completeUpload(item.id, local.version, withoutUndefined(result));
  return { hadConflicts: result.ledger.length > 0 };
}
