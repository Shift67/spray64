import { allFilms, dropFilm, putRaw } from './vault';
import { commit, sealed, onSave, parse, restore, save, saved } from './save';
import { quality, setQuality, type Quality } from './quality';
import { apple, canFull, homeApp, inApp, isFull, safari, toggleFull } from './where';
import { TEXT } from './text';

const T = TEXT.settings, N = TEXT.notice, el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = '') => { const e = document.createElement(tag); if (cls) e.className = cls; e.textContent = text; return e; };
const button = (text: string, cls: string, fn: () => void) => { const b = el('button', cls, text); b.onclick = fn; return b; };
const date = (t: number) => (t ? new Date(t).toLocaleString('zh-TW', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '');

/** 把整份進度（含每台車的漆）存成一個檔案 */
async function backup() {
  save.seen.backup = 1; commit();
  const films = await allFilms(), b64 = (v: Uint8Array) => { let t = ''; for (let i = 0; i < v.length; i += 0x8000) t += String.fromCharCode(...v.subarray(i, i + 0x8000)); return btoa(t); }, text = [sealed(), ...Object.entries(films).filter(([k]) => save.items[k]).map(([k, f]) => `${k}|${f.z ? 1 : 0}|${b64(f.v)}`)].join('\n');
  const d = new Date(), n = (v: number) => String(v).padStart(2, '0'), name = `spray64-${d.getFullYear()}${n(d.getMonth() + 1)}${n(d.getDate())}.txt`;
  if (homeApp && navigator.canShare) { const file = new File([text], name, { type: 'text/plain' }); if (navigator.canShare({ files: [file] })) { await navigator.share({ files: [file] }).catch(() => {}); return; } } // 主畫面版沒有下載列，改用分享選單存檔
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'text/plain' })); a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}

/** 設定：畫質、全螢幕、存檔。首頁右上角打開，其他畫面從「?」進來 */
export function buildSettings() {
  const open = document.getElementById('keep-open') as HTMLButtonElement, box = document.getElementById('keep') as HTMLDialogElement; let incoming: ReturnType<typeof parse> = null, films: string[] = [];
  const title = el('h2', '', T.title), when = el('p', 'when'), msg = el('p', 'msg'), acts = el('div', 'acts'), sure = el('div', 'acts'), file = el('input'), pick = el('div', 'pick'), fullB = button('', 'line', toggleFull); title.id = 'keep-title'; msg.setAttribute('role', 'status'); file.type = 'file'; file.accept = '.txt,text/plain'; file.hidden = true; file.setAttribute('aria-label', T.file);
  // 畫質
  const kinds: Quality[] = ['auto', 'high', 'low']; pick.setAttribute('role', 'radiogroup'); pick.setAttribute('aria-label', T.quality);
  const paint = () => { [...pick.children].forEach((b, i) => { const on = kinds[i] === quality(); b.setAttribute('aria-checked', String(on)); (b as HTMLElement).tabIndex = on ? 0 : -1; }); tip.textContent = T.qualityTip[quality()]; fullB.textContent = isFull() ? T.fullOff : T.fullOn; }, tip = el('p', 'tip');
  kinds.forEach((q) => { const b = button(T.qualities[q], 'line', () => { setQuality(q); paint(); }); b.setAttribute('role', 'radio'); pick.append(b); });
  pick.addEventListener('keydown', (e) => { const step = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[e.key]; if (!step) return; e.preventDefault(); const i = (kinds.indexOf(quality()) + step + kinds.length) % kinds.length; setQuality(kinds[i]); paint(); (pick.children[i] as HTMLElement).focus(); });
  // 存檔
  const show = () => { paint(); when.textContent = save.at ? T.at(date(save.at)) : T.none; msg.textContent = !saved ? T.cannot : safari && !homeApp ? T.safari : T.where; acts.hidden = false; sure.hidden = true; incoming = null; };
  acts.append(button(T.down, 'accent down', () => void backup()), button(T.up, 'line up', () => file.click()));
  sure.append(button(T.yes, 'accent yes', async () => { if (!incoming) return; try { restore(incoming); for (const k of Object.keys(await allFilms())) await dropFilm(k); for (const l of films) { const [k, z, v] = l.split('|'); if (v) await putRaw(k, { z: z === '1', v: Uint8Array.from(atob(v.trim()), (c) => c.charCodeAt(0)) }); } location.reload(); } catch { msg.textContent = T.readFail; } }), button(T.no, 'line no', show));
  file.onchange = async () => {
    const f = file.files?.[0]; file.value = ''; if (!f) return;
    const lines = (await f.text().catch(() => '')).split('\n'); incoming = parse(lines[0]); films = lines.slice(1);
    if (!incoming) { msg.textContent = T.broken; return; }
    msg.textContent = T.over(date(incoming.at)); acts.hidden = true; sure.hidden = false;
  };
  const row = (name: string, ...what: HTMLElement[]) => { const r = el('div', 'part-of'); r.append(el('h3', '', name), ...what); return r; };
  box.replaceChildren(title, row(T.quality, pick, tip), ...(canFull ? [row(T.full, fullB)] : apple && !homeApp && !inApp ? [row(T.full, el('p', 'tip', T.fullHome))] : []), row(T.keep, when, msg, acts, sure), file, button(T.shut, 'text shut', () => box.close())); document.addEventListener('fullscreenchange', paint);
  const openBox = () => { show(); if (!box.open) box.showModal(); box.scrollTop = 0; }; open.textContent = T.title; open.onclick = openBox; onSave((ok) => { open.classList.toggle('bad', !ok); open.textContent = ok ? T.title : T.bad; if (box.open && !incoming) show(); });
  box.addEventListener('click', (e) => { if (e.target === box) box.close(); });
  return { open: openBox, show(v: boolean) { open.hidden = !v; if (!v && box.open) box.close(); } };
}

/** 跳出來講一件事。一次一張，按了就收 */
function tell(text: string[], link: boolean, acts: [string, string, () => void][]) {
  const box = document.getElementById('tell') as HTMLDialogElement; if (box.open) return; const row = el('div', 'acts'), url = el('input', 'url'); url.readOnly = true; url.value = location.origin + location.pathname; url.setAttribute('aria-label', N.url);
  for (const [t, cls, fn] of acts) row.append(button(t, cls, fn)); box.replaceChildren(...text.map((t, i) => el(i ? 'p' : 'h2', '', t)), ...(link ? [url] : []), row); box.showModal(); if (link) url.select();
}
const shut = () => (document.getElementById('tell') as HTMLDialogElement).close();
const copy: [string, string, () => void] = [N.copy, 'accent', () => {
  const url = document.querySelector<HTMLInputElement>('#tell .url')!, b = document.querySelector<HTMLButtonElement>('#tell .accent')!, ok = () => { b.textContent = N.copied; }; url.select();
  const old = () => { try { if (document.execCommand('copy')) ok(); } catch { /* 至少網址已經選起來了 */ } }; if (navigator.clipboard?.writeText) navigator.clipboard.writeText(url.value).then(ok, old); else old();
}];
/** 剛打開時：存不了進度、在別的 App 裡打開、第一次用主畫面版，先講清楚 */
export function greet(fresh: boolean) {
  if (!saved) { tell(N.blocked, true, [copy, [N.play, 'line', shut]]); return; }
  if (inApp && !save.seen.inApp) { save.seen.inApp = 1; commit(); tell(N.inApp, true, [copy, [N.ok, 'line', shut]]); return; }
  if (homeApp && safari && fresh && !save.seen.homeApp) { save.seen.homeApp = 1; commit(); tell(N.homeApp, false, [[N.ok, 'accent', shut]]); }
}
/** 交了三張單還沒備份過，提醒一次。以後不再提 */
export function remind() {
  if (save.done < 3 || save.seen.backup || !saved || inApp) return; save.seen.backup = 1; commit(); tell(safari && !homeApp ? N.backupSafari : N.backup, false, [[T.down, 'accent', () => { shut(); void backup(); }], [N.later, 'line', shut]]);
}
