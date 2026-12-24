/** 漆膜太大，放不進一般存檔，另外存在瀏覽器的資料庫裡。一台車一筆，壓縮過大約幾百 KB */
const NAME = 'spray64', STORE = 'film';
type Raw = { z: boolean; v: Uint8Array };
let db: Promise<IDBDatabase | null> | null = null, live: IDBDatabase | null = null;
/** 瀏覽器不給用資料庫（封鎖網站資料、有些無痕模式）時先放在記憶體：這次玩還在，關掉分頁才會不見 */
const ram = new Map<string, Raw>();
export const vaultWorks = async () => !!(await open());
const open = () => (db ??= new Promise((ok) => { try { const r = indexedDB.open(NAME, 1); r.onupgradeneeded = () => r.result.createObjectStore(STORE); r.onsuccess = () => { live = r.result; ok(r.result); }; r.onerror = r.onblocked = () => ok(null); } catch { ok(null); } }));
const run = async <T>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>) => { const d = await open(); if (!d) return null; return new Promise<T | null>((ok) => { try { const t = d.transaction(STORE, mode), r = f(t.objectStore(STORE)); t.oncomplete = () => ok(r.result); t.onerror = t.onabort = () => ok(null); } catch { ok(null); } }); };
const pipe = async (b: Uint8Array, s: CompressionStream | DecompressionStream) => new Uint8Array(await new Response(new Blob([b as Uint8Array<ArrayBuffer>]).stream().pipeThrough(s as unknown as ReadableWritablePair<Uint8Array<ArrayBuffer>, Uint8Array<ArrayBuffer>>)).arrayBuffer());
/** fresh：壓縮完再問一次，這份還是最新的嗎 */
export async function putFilm(key: string, d: Uint8Array, fresh = () => true) { const z = 'CompressionStream' in window; const v = z ? await pipe(d, new CompressionStream('gzip')) : d; return fresh() ? putRaw(key, { z, v }) : false; }
export async function getFilm(key: string): Promise<Uint8Array | null> { const r = ram.get(key) ?? ((await run('readonly', (s) => s.get(key))) as Raw | null | undefined); if (!r) return null; try { return r.z ? await pipe(r.v, new DecompressionStream('gzip')) : r.v; } catch { return null; } }
/** 頁面馬上要關掉：不壓縮、不等待，當場交給資料庫，瀏覽器會把它寫完 */
export function putFilmNow(key: string, v: Uint8Array) { try { const t = live!.transaction(STORE, 'readwrite'); t.objectStore(STORE).put({ z: false, v }, key); t.commit?.(); ram.delete(key); } catch { ram.set(key, { z: false, v }); } }
export const dropFilm = (key: string) => { ram.delete(key); return run('readwrite', (s) => s.delete(key)); };
/** 備份檔用：全部的漆膜（壓縮過的） */
export async function allFilms() { const keys = (await run('readonly', (s) => s.getAllKeys())) as string[] | null, out: Record<string, Raw> = Object.fromEntries(ram); for (const k of keys ?? []) { const r = await run('readonly', (s) => s.get(k)); if (r) out[k] = r as Raw; } if ('CompressionStream' in window) for (const k in out) if (!out[k].z) out[k] = { z: true, v: await pipe(out[k].v, new CompressionStream('gzip')) }; return out; }
export async function putRaw(key: string, r: Raw) { const kept = (await run('readwrite', (s) => s.put(r, key))) !== null; if (kept) ram.delete(key); else ram.set(key, r); return kept; }
