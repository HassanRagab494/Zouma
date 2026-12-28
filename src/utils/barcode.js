// الكيبورد العربي ممكن يكتب الأرقام ٠١٢ بدل 012
export const latinDigits = (value) =>
  String(value ?? "").replace(/[٠-٩]/g, (digit) => String("٠١٢٣٤٥٦٧٨٩".indexOf(digit)));

export const normalizeBarcode = (value) => latinDigits(value).trim();

export const isPrintableBarcode = (code) => /^[\x21-\x7e]+$/.test(code);

const checkDigit = (digits) => {
  const sum = [...digits].reduce((total, digit, i) => total + Number(digit) * (i % 2 === 0 ? 1 : 3), 0);
  return String((10 - (sum % 10)) % 10);
};

export const isEan13 = (code) => /^\d{13}$/.test(code) && checkDigit(code.slice(0, 12)) === code[12];

export const findByBarcode = (products, value) => {
  const code = normalizeBarcode(value);
  return code ? products.find((p) => normalizeBarcode(p.barcode) === code) : undefined;
};

// كود EAN-13 بيبدأ بـ 20، وده النطاق المخصص للأكواد الداخلية بتاعة المحلات فمابيتعارضش مع كود مصنع
export function createBarcode(products, random = Math.random) {
  for (;;) {
    const digits = `20${Array.from({ length: 10 }, () => Math.floor(random() * 10)).join("")}`;
    const code = digits + checkDigit(digits);
    if (!findByBarcode(products, code)) return code;
  }
}
