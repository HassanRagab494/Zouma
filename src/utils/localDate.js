// تاريخ اليوم بتوقيت الجهاز. toISOString بيرجع توقيت جرينتش، فكان بيدي تاريخ امبارح بعد نص الليل
export function localDate(date = new Date()) {
  const pad = (n) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}
