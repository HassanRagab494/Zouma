import { repositories } from "../repositories";
import { applyStockEdit } from "../utils/stockEdit";
import { commitLocal } from "./localTransaction";

const MAX_ATTEMPTS = 5;
const BUSY = "المنتج بيتعدل من جهاز تاني دلوقتي. جرّب تاني.";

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

// بيقرا المنتج من جديد قبل كل محاولة، فالحفظ دايماً على آخر مخزون
async function changeProduct(id, buildOperations) {
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const current = await repositories.products.getById(id);
    if (!current || current.isDeleted) throw new Error("المنتج اتحذف من جهاز تاني.");
    const { data, extra = [] } = buildOperations(current);
    if (await commitLocal([
      { type: "update", tableName: "products", id, expectedVersion: current.version, data }, ...extra,
    ])) return;
  }
  throw new Error(BUSY);
}

export function updateProduct(id, product, openedStock) {
  return changeProduct(id, (current) => ({
    data: { ...product, stock: applyStockEdit(current.stock, openedStock, product.stock) },
  }));
}

export function addStockToProduct(id, added) {
  return changeProduct(id, (current) => ({
    data: {
      name: added.name,
      wholesalePrice: added.wholesalePrice,
      sellingPrice: added.sellingPrice,
      barcode: added.barcode || current.barcode || "",
      stock: Number(current.stock || 0) + Number(added.stock),
    },
    extra: purchaseEntry(added, `${added.name} — إضافة ${added.stock} قطعة`),
  }));
}
