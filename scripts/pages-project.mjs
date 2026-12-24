// 找出網址是 spray64.pages.dev 的那個現有專案，印出名稱和正式分支。找不到就停，不會建新的。
const { CLOUDFLARE_API_TOKEN: token, CLOUDFLARE_ACCOUNT_ID: id } = process.env, host = process.argv[2];
const stop = (t) => { console.error(`::error::${t}`); process.exit(1); };
if (!token || !id) stop('還沒設定 CLOUDFLARE_API_TOKEN 或 CLOUDFLARE_ACCOUNT_ID，這次沒有部署到 pages.dev');
for (let page = 1; ; page++) {
  const r = await fetch(`https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(id.trim())}/pages/projects?page=${page}&per_page=10`, { headers: { authorization: `Bearer ${token.trim()}` } }), j = await r.json().catch(() => ({}));
  if (!j.success) stop(`Cloudflare 不接受這把金鑰或帳號 ID（HTTP ${r.status}：${j.errors?.[0]?.message ?? '沒有說明'}）`);
  const p = j.result.find((q) => q.subdomain === host); if (p) { console.log(`name=${p.name}\nbranch=${p.production_branch}`); break; }
  if (page >= (j.result_info?.total_pages ?? 1)) stop(`這個 Cloudflare 帳號裡沒有 ${host}，沒有部署，也沒有建新的`);
}
