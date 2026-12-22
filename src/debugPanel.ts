import { ranges, tuning, type TuningKey } from './tuning';

/** ?debug=1 才載入的調整面板 */
export function openDebugPanel(changed: () => void, info: () => string) {
  const css = document.createElement('style');
  css.textContent = `
    #dbg{position:fixed;top:60px;right:8px;width:236px;max-height:46vh;overflow:auto;background:#111;border:1px solid #444;padding:8px 10px;font-size:12px;box-sizing:border-box}
    #dbg.shut{width:auto}#dbg.shut>:not(header){display:none}
    #dbg header,#dbg label span{display:flex;justify-content:space-between;align-items:center;gap:8px}
    #dbg button{min-height:44px;background:#222;color:#fff;border:1px solid #555;padding:0 12px;font:inherit}
    #dbg label{display:block;margin-top:8px}#dbg input{width:100%;height:24px;margin:0;accent-color:#E5381B}#dbg pre{margin:6px 0;white-space:pre-wrap;color:#aaa;font:11px/1.4 ui-monospace,monospace}`;
  const box = document.createElement('section'); box.id = 'dbg';
  const head = document.createElement('header');
  const fold = document.createElement('button'); fold.textContent = '收合';
  fold.onclick = () => { fold.textContent = box.classList.toggle('shut') ? '調整' : '收合'; };
  const copy = document.createElement('button'); copy.textContent = '複製設定';
  copy.onclick = async () => {
    const text = JSON.stringify(tuning, null, 2);
    try { await navigator.clipboard.writeText(text); copy.textContent = '已複製'; }
    catch { window.prompt('複製這段設定', text); }
    setTimeout(() => (copy.textContent = '複製設定'), 1200);
  };
  head.append(copy, fold);
  const pre = document.createElement('pre');
  setInterval(() => (pre.textContent = info()), 500);
  box.append(head, pre);
  for (const key of Object.keys(ranges) as TuningKey[]) {
    const [min, max, step] = ranges[key];
    const label = document.createElement('label'), row = document.createElement('span'), val = document.createElement('b');
    const input = Object.assign(document.createElement('input'), { type: 'range', min, max, step });
    input.value = String(tuning[key]); val.textContent = input.value;
    input.oninput = () => { tuning[key] = Number(input.value); val.textContent = input.value; changed(); };
    row.append(key, val); label.append(row, input); box.append(label);
  }
  document.head.append(css); document.body.append(box);
}
