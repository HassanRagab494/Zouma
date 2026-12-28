// بيضيف الفرق اللي المستخدم عمله على المخزون الحالي، عشان بيعة حصلت والنافذة مفتوحة ماتضيعش
export const applyStockEdit = (currentStock, openedStock, editedStock) => {
  const difference = Number(editedStock) - Number(openedStock || 0);
  if (difference === 0) return Number(currentStock || 0);
  return Math.max(Number(currentStock || 0) + difference, 0);
};
