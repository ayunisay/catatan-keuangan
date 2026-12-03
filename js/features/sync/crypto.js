// Enkripsi end-to-end untuk sinkron: data diacak di perangkat sebelum dikirim ke cloud.
//
// - Kunci AES-256-GCM diturunkan dari kata sandi sinkron (PBKDF2-SHA256, ITER putaran) + salt acak.
// - Kata sandi tidak pernah dikirim ke mana pun. Di cloud (users/{uid}/meta/crypto) hanya ada
//   salt, jumlah putaran, id kunci, dan "check" (teks yang dienkripsi) untuk mengecek kata sandi.
// - Kunci disimpan di IndexedDB perangkat ini sebagai CryptoKey yang TIDAK bisa diekspor,
//   jadi kata sandi cukup dimasukkan sekali per perangkat.
// - Setiap dokumen dienkripsi dengan IV acak; path dokumen ('tx:<id>') dipakai sebagai
//   additional data, supaya isi satu dokumen tidak bisa dipindah ke dokumen lain.

export const ITER = 600000;
const CHECK = { ok: 'catatan-keuangan' };
const te = new TextEncoder();
const td = new TextDecoder();

const b64 = (buf) => {
  const bytes = new Uint8Array(buf);
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
};
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

export const randomSalt = () => b64(crypto.getRandomValues(new Uint8Array(16)));

export async function deriveKey(password, salt, iter = ITER) {
  const base = await crypto.subtle.importKey('raw', te.encode(password.normalize('NFC')), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt: unb64(salt), iterations: iter },
    base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'],
  );
}

/** Enkripsi objek -> { iv, ct } (base64). aad = path dokumen. */
export async function seal(key, obj, aad) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: te.encode(aad) }, key, te.encode(JSON.stringify(obj)));
  return { iv: b64(iv), ct: b64(ct) };
}

/** Kebalikan seal(). Melempar error kalau kunci salah / data rusak / dipindah dari dokumen lain. */
export async function open(key, box, aad) {
  const pt = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: unb64(box.iv), additionalData: te.encode(aad) }, key, unb64(box.ct));
  return JSON.parse(td.decode(pt));
}

export const makeCheck = (key) => seal(key, CHECK, 'meta:crypto');
export async function verifyCheck(key, check) {
  try {
    const v = await open(key, check, 'meta:crypto');
    return v && v.ok === CHECK.ok;
  } catch (_) {
    return false;
  }
}

/* ---------- simpan kunci di perangkat ini (IndexedDB) ---------- */
const DB = 'catatan-keuangan-keys';
function idb() {
  return new Promise((resolve, reject) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore('keys');
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}
async function tx(mode, fn) {
  const db = await idb();
  return new Promise((resolve, reject) => {
    const t = db.transaction('keys', mode);
    const req = fn(t.objectStore('keys'));
    t.oncomplete = () => { db.close(); resolve(req && req.result); };
    t.onerror = () => { db.close(); reject(t.error); };
  });
}
/** rec = { keyId, key: CryptoKey } */
export const storeKey = (uid, rec) => tx('readwrite', (s) => s.put(rec, uid));
export const loadKey = (uid) => tx('readonly', (s) => s.get(uid)).catch(() => null);
export const dropKey = (uid) => tx('readwrite', (s) => s.delete(uid)).catch(() => {});
