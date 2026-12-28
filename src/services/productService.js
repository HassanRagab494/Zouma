import { collection, doc, runTransaction } from "firebase/firestore";
import { applyStockEdit } from "../utils/stockEdit";

// التعديل بيتحسب على آخر نسخة من المنتج جوه transaction، ومعاه حركة الدفتر لو في بضاعة جديدة
function changeProduct(db, id, buildChange) {
  return runTransaction(db, async (tx) => {
    const ref = doc(db, "products", id);
    const snap = await tx.get(ref);
    if (!snap.exists() || snap.data().isDeleted) throw new Error("المنتج اتحذف من جهاز تاني.");
    const current = snap.data();
    const now = new Date().toISOString();
    const { data, expense } = buildChange(current, now);
    tx.update(ref, {
      ...data, updatedAt: now, version: Number(current.version || 0) + 1, isSynced: true, lastSyncedAt: now,
    });
    if (expense?.amount > 0) tx.set(doc(collection(db, "ledger")), expense);
  });
}

export function updateProduct(db, id, product, openedStock) {
  return changeProduct(db, id, (current) => ({
    data: { ...product, stock: applyStockEdit(current.stock, openedStock, product.stock) },
  }));
}

export function addStockToProduct(db, id, added) {
  return changeProduct(db, id, (current, now) => ({
    data: {
      name: added.name,
      wholesalePrice: added.wholesalePrice,
      sellingPrice: added.sellingPrice,
      barcode: added.barcode || current.barcode || "",
      stock: Number(current.stock || 0) + added.stock,
    },
    expense: {
      title: "بضاعة", type: "expense", amount: added.wholesalePrice * added.stock,
      note: `${added.name} — إضافة ${added.stock} قطعة`, source: "product", createdAt: now,
    },
  }));
}
