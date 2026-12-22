import { allFilms, dropFilm, putRaw } from './vault';
import { sealed, onSave, parse, restore, save, saved } from './save';

/** 首頁右上角的「存檔」：看上次什麼時候存的、把進度下載成檔案、從檔案讀回來 */
export function buildKeepsake() {
  const open = document.getElementById('keep-open') as HTMLButtonElement, box = document.getElementById('keep') as HTMLDialogElement, find = <T extends HTMLElement>(s: string) => box.querySelector<T>(s)!;
  const when = find('.when'), msg = find('.msg'), acts = find('.acts'), sure = find('.over'), file = find<HTMLInputElement>('input'), date = (t: number) => (t ? new Date(t).toLocaleString('zh-TW', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '');
  let incoming: ReturnType<typeof parse> = null, films: string[] = [];
  const show = () => { when.textContent = save.at ? `上次存檔 ${date(save.at)}` : '還沒有進度'; msg.textContent = !saved ? '這個瀏覽器不讓網頁存東西（無痕模式常見），關掉頁面進度就沒了。換一般視窗開，或先下載備份。' : '進度存在這個瀏覽器裡。清除瀏覽資料會不見，換手機也不會跟過去，建議偶爾下載備份。'; acts.hidden = false; sure.hidden = true; incoming = null; };
  open.onclick = () => { show(); box.showModal(); }; onSave((ok) => { open.classList.toggle('bad', !ok); open.textContent = ok ? '存檔' : '存不了檔'; if (box.open && !incoming) show(); });
  box.addEventListener('click', (e) => { if (e.target === box) box.close(); });
  find('.shut').onclick = () => box.close();
  find('.down').onclick = async () => {
    const films = await allFilms(), b64 = (v: Uint8Array) => { let t = ''; for (let i = 0; i < v.length; i += 0x8000) t += String.fromCharCode(...v.subarray(i, i + 0x8000)); return btoa(t); }, text = [sealed(), ...Object.entries(films).filter(([k]) => save.items[k]).map(([k, f]) => `${k}|${f.z ? 1 : 0}|${b64(f.v)}`)].join('\n');
    const a = document.createElement('a'), d = new Date(), n = (v: number) => String(v).padStart(2, '0'); a.href = URL.createObjectURL(new Blob([text], { type: 'text/plain' })); a.download = `spray64-${d.getFullYear()}${n(d.getMonth() + 1)}${n(d.getDate())}.txt`; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  };
  find('.up').onclick = () => file.click();
  file.onchange = async () => {
    const f = file.files?.[0]; file.value = ''; if (!f) return;
    const lines = (await f.text().catch(() => '')).split('\n'); incoming = parse(lines[0]); films = lines.slice(1);
    if (!incoming) { msg.textContent = '這個檔案不是存檔，或是檔案壞了。現在的進度沒有動到。'; return; }
    msg.textContent = `用 ${date(incoming.at)} 的備份，蓋掉現在的進度？`; acts.hidden = true; sure.hidden = false;
  };
  find('.yes').onclick = async () => { if (!incoming) return; try { restore(incoming); for (const k of Object.keys(await allFilms())) await dropFilm(k); for (const l of films) { const [k, z, v] = l.split('|'); if (v) await putRaw(k, { z: z === '1', v: Uint8Array.from(atob(v.trim()), (c) => c.charCodeAt(0)) }); } location.reload(); } catch { msg.textContent = '這個瀏覽器存不了進度，備份沒有讀進來。'; } };
  find('.no').onclick = show;
  return { show(v: boolean) { open.hidden = !v; if (!v && box.open) box.close(); } };
}
