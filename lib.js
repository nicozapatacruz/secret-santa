// Lógica compartida entre la página (navegador) y el programa del sorteo (Node).
// Solo usa Web Crypto, que existe en los dos.
//
// Formato de sorteo.json:
// {
//   "v": 1,
//   "id": "…",                       // identificador del sorteo (cambia al repetirlo)
//   "iter": 600000,                  // vueltas de PBKDF2: hace lento cada intento
//   "salt": "base64",
//   "entries": [{ "iv": "base64", "ct": "base64" }, …]   // en orden aleatorio
// }
// Cada entrada es {"n": nombre, "g": a quién le regala}, rellenada con espacios
// hasta PAD bytes (para que el tamaño no delate nombres) y cifrada con AES-GCM.
// La clave sale del código normalizado + salt. Un código abre una sola entrada.

export const VERSION = 1;
export const PAD = 96;

const subtle = globalThis.crypto.subtle;
const enc = new TextEncoder();
const dec = new TextDecoder();

// «elfo gastroenterólogo-37» → «ELFOGASTROENTEROLOGO37»
export function normalizeCode(code) {
  return String(code)
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");
}

export function toB64(bytes) {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
}

export function fromB64(b64) {
  return Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
}

export async function deriveKey(code, saltB64, iter) {
  const base = await subtle.importKey("raw", enc.encode(normalizeCode(code)), "PBKDF2", false, [
    "deriveKey",
  ]);
  return subtle.deriveKey(
    { name: "PBKDF2", hash: "SHA-256", salt: fromB64(saltB64), iterations: iter },
    base,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

// Usado por el programa del sorteo.
export async function encryptEntry(key, drawId, entry) {
  const text = JSON.stringify(entry);
  const bytes = enc.encode(text);
  if (bytes.length > PAD) throw new Error(`Nombre demasiado largo: ${text}`);
  const padded = new Uint8Array(PAD).fill(0x20);
  padded.set(bytes);
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const ct = await subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: enc.encode(drawId) },
    key,
    padded,
  );
  return { iv: toB64(iv), ct: toB64(new Uint8Array(ct)) };
}

// Prueba el código con todas las entradas. Devuelve {n, g} o null.
export async function openDraw(draw, code) {
  if (!normalizeCode(code)) return null;
  const key = await deriveKey(code, draw.salt, draw.iter);
  for (const e of draw.entries) {
    try {
      const pt = await subtle.decrypt(
        { name: "AES-GCM", iv: fromB64(e.iv), additionalData: enc.encode(draw.id) },
        key,
        fromB64(e.ct),
      );
      return JSON.parse(dec.decode(pt));
    } catch {
      // No es esta entrada: probar la siguiente.
    }
  }
  return null;
}
