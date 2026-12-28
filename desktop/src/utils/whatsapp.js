import { toNumber } from "./orderAccounting";
import { latinDigits } from "./barcode";

const money = (value) => `${toNumber(value).toLocaleString("en-US", { maximumFractionDigits: 2 })} ج`;
const remainingOf = (order) => toNumber(order.total) - toNumber(order.paidAmount);

// بيرجع الرقم بكود مصر، أو نص فاضي لو مفيش رقم
export function whatsAppNumber(phone) {
  const digits = latinDigits(phone).replace(/\D/g, "").replace(/^00/, "");
  if (digits.startsWith("0")) return `2${digits}`;
  return /^1\d{9}$/.test(digits) ? `20${digits}` : digits;
}

export const whatsAppUrl = (phone, text = "") =>
  `https://wa.me/${whatsAppNumber(phone)}${text ? `?text=${encodeURIComponent(text)}` : ""}`;

export function invoiceMessage(client, order) {
  const items = order.items || [];
  const discount = items.reduce((sum, i) => sum + toNumber(i.price), 0) - toNumber(order.total);
  const returned = (order.returns || []).reduce((sum, r) => sum + toNumber(r.total), 0);
  const remaining = remainingOf(order);
  return [
    `أهلاً ${client.name || ""}`.trim(),
    `فاتورتك من Zouma بتاريخ ${order.date || "-"}`,
    "",
    ...items.map((i) => `- ${i.name || "صنف"} × ${i.qty || 1}: ${money(i.price)}`),
    ...(items.length > 0 ? [""] : []),
    ...(toNumber(order.discountPercentage) > 0 && discount > 0 ? [`الخصم (${order.discountPercentage}%): ${money(discount)}`] : []),
    ...(returned > 0 ? [`مرتجع اتخصم من الفاتورة: ${money(returned)}`] : []),
    `الإجمالي: ${money(order.total)}`,
    `المدفوع: ${money(order.paidAmount)}`,
    remaining < 0 ? `رصيد ليك عندنا: ${money(-remaining)}` : `الباقي: ${money(remaining)}`,
    "",
    "شكراً لتعاملك معانا.",
  ].join("\n");
}

export const clientBalance = (client) =>
  Math.round((client.orders || []).reduce((sum, order) => sum + remainingOf(order), 0) * 100) / 100;

export function reminderMessage(client) {
  const unpaid = (client.orders || []).filter((order) => remainingOf(order) > 0);
  const credit = unpaid.reduce((sum, order) => sum + remainingOf(order), 0) - clientBalance(client);
  return [
    `أهلاً ${client.name || ""}`.trim(),
    `بنفكرك إن الباقي عليك في Zouma: ${money(clientBalance(client))}`,
    "",
    ...unpaid.map((order) => `- أوردر ${order.date || ""}: باقي ${money(remainingOf(order))}`),
    ...(credit >= 0.01 ? [`- رصيد ليك اتخصم: ${money(credit)}`] : []),
    "",
    "شكراً لتعاملك معانا.",
  ].join("\n");
}
