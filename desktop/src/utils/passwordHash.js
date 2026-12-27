const toHex = (bytes) => Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
const fromHex = (hex) => Uint8Array.from(hex.match(/../g), (pair) => parseInt(pair, 16));

// record: { salt, iterations, hash } from PBKDF2-SHA256 with a 32-byte output, salt and hash in hex
export async function verifyPassword(password, record) {
  const key = await window.crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await window.crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: fromHex(record.salt), iterations: record.iterations }, key, 256);
  return toHex(new Uint8Array(bits)) === record.hash;
}
