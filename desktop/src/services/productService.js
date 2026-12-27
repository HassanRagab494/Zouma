import { commitLocal } from "./localTransaction";

const purchaseEntry = (product, note) => {
  const amount = Number(product.wholesalePrice) * Number(product.stock);
  if (!(amount > 0)) return [];
  return [{
    type: "insert", tableName: "ledger", id: window.crypto.randomUUID(),
    data: { title: "بضاعة", type: "expense", amount, note, source: "product" },
  }];
};

// المنتج ومصروف البضاعة في الدفتر بيتسجلوا مع بعض
export async function addProduct(product) {
  await commitLocal([
    { type: "insert", tableName: "products", id: window.crypto.randomUUID(), data: product },
    ...purchaseEntry(product, `${product.name} — ${product.stock} قطعة`),
  ]);
}

export async function addStockToProduct(existing, added) {
  const committed = await commitLocal([
    {
      type: "update", tableName: "products", id: existing.id, expectedVersion: existing.version,
      data: {
        name: added.name,
        wholesalePrice: added.wholesalePrice,
        sellingPrice: added.sellingPrice,
        stock: Number(existing.stock) + Number(added.stock),
      },
    },
    ...purchaseEntry(added, `${added.name} — إضافة ${added.stock} قطعة`),
  ]);
  if (!committed) throw new Error("المنتج اتعدل من جهاز تاني. اقفل النافذة وجرّب تاني.");
}
