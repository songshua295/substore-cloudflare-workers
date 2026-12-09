const ENDPOINTS = [
    { name: '运行环境 (env)', method: 'GET', path: '/api/utils/env' },
    { name: '设置 (settings)', method: 'GET', path: '/api/settings' },
    { name: '订阅列表 (subs)', method: 'GET', path: '/api/subs' },
    { name: '组合订阅 (collections)', method: 'GET', path: '/api/collections' },
    { name: '文件 (files)', method: 'GET', path: '/api/files' },
    { name: '模块 (modules)', method: 'GET', path: '/api/modules' },
    { name: '同步产物 (artifacts)', method: 'GET', path: '/api/artifacts' },
    { name: '分享令牌 (tokens)', method: 'GET', path: '/api/tokens' },
    { name: '归档 (archives)', method: 'GET', path: '/api/archives' },
    { name: '日志 (logs)', method: 'GET', path: '/api/logs' },
    { name: '整库导出 (storage)', method: 'GET', path: '/api/storage' },
    {
        name: '节点解析 (proxy/parse)',
        method: 'POST',
        path: '/api/proxy/parse',
        body: JSON.stringify({
            content:
                'ss://YWVzLTI1Ni1nY206dGVzdA==@1.2.3.4:443#SampleNode',
        }),
    },
];

function esc(s) {
    return String(s).replace(/[&<>"]/g, (c) =>
        ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]),
    );
}

export function renderAcceptancePage({ backendPath = '/', token = '', config } = {}) {
    const items = ENDPOINTS.map(
        (e, i) => `
        <div class="item" data-index="${i}">
            <button class="run" data-index="${i}">运行</button>
            <div class="meta">
                <div class="name">${esc(e.name)}</div>
                <div class="path">${e.method} ${esc(backendPath + e.path)}</div>
            </div>
            <div class="badge" data-badge="${i}">待验证</div>
        </div>
        <pre class="out" data-out="${i}" hidden></pre>`,
    ).join('\n');

    const configRows = config
        ? Object.entries(config)
              .filter(([k]) => !k.startsWith('_'))
              .map(
                  ([k, v]) =>
                      `<tr><td>${esc(k)}</td><td>${esc(v || '(空)')}</td><td class="src">${esc(
                          config._sources?.[k] || '',
                      )}</td></tr>`,
              )
              .join('\n')
        : '';

    return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Sub-Store Workers 功能验收</title>
<style>
  :root { color-scheme: light dark; }
  body { font-family: -apple-system, "Segoe UI", sans-serif; max-width: 760px; margin: 0 auto; padding: 24px 16px 64px; }
  h1 { font-size: 20px; } h1 + p { margin-top: -8px; }
  .hint { color: #888; font-size: 13px; margin-bottom: 20px; }
  .bar { display: flex; gap: 8px; margin-bottom: 16px; }
  .bar button { padding: 6px 14px; font-size: 13px; cursor: pointer; border-radius: 6px; border: 1px solid #8884; background: none; }
  .bar button.primary { background: #4f6ef7; border-color: #4f6ef7; color: #fff; }
  .item { display: flex; align-items: center; gap: 12px; padding: 8px 4px; border-bottom: 1px solid #8882; }
  .item .name { font-size: 14px; font-weight: 600; }
  .item .path { font-size: 12px; color: #888; font-family: ui-monospace, monospace; }
  .meta { flex: 1; min-width: 0; }
  .badge { font-size: 12px; min-width: 52px; text-align: center; padding: 2px 8px; border-radius: 999px; background: #8882; }
  .badge.ok { color: #1a7f37; background: #1a7f3722; }
  .badge.fail { color: #c62828; background: #c6282822; }
  .run { padding: 4px 12px; font-size: 12px; cursor: pointer; border-radius: 6px; border: 1px solid #8884; background: none; }
  .out { font-size: 12px; font-family: ui-monospace, monospace; background: #8881; padding: 10px; border-radius: 8px; max-height: 200px; overflow: auto; white-space: pre-wrap; word-break: break-all; margin: 4px 0 8px; }
  .summary { margin-top: 16px; font-size: 14px; }
  h2 { font-size: 16px; margin-top: 32px; }
  table { width: 100%; border-collapse: collapse; font-size: 13px; margin-bottom: 12px; }
  td, th { text-align: left; padding: 5px 8px; border-bottom: 1px solid #8882; font-family: ui-monospace, monospace; font-size: 12px; }
  td.src { color: #888; }
  code { background: #8881; padding: 2px 5px; border-radius: 4px; font-size: 12px; }
</style>
</head>
<body>
<h1>Sub-Store Workers 功能验收</h1>
<p class="hint">逐项调用后端 API 验证 Cloudflare Workers + D1 部署的功能可用性。写入型操作（增删改、同步、备份）请在正式前端中操作。</p>
<div class="bar">
  <button class="primary" id="run-all">全部运行</button>
  <button id="report">复制报告</button>
</div>
${items}
<div class="summary" id="summary"></div>
<h2>运行时配置 (#worker-config，存于 D1)</h2>
<table><tr><th>字段</th><th>值</th><th>来源</th></tr>
${configRows}
</table>
<p class="hint">修改示例（管理员令牌鉴权）：<code>curl -X PATCH "${esc(backendPath)}/api/worker/config" -H "Authorization: Bearer &lt;管理员令牌&gt;" -H "Content-Type: application/json" -d '{"syncCron":"0 2 * * *"}'</code></p>
<script>
const ENDPOINTS = ${JSON.stringify(
        ENDPOINTS.map(({ method, path, body }) => ({ method, path, body })),
    )};
const BACKEND_PATH = ${JSON.stringify(backendPath)};
const ADMIN_TOKEN = ${JSON.stringify(token)};
const badges = document.querySelectorAll('[data-badge]');
function setBadge(i, cls, text) {
  const b = badges[i];
  b.className = 'badge ' + cls;
  b.textContent = text;
}
async function runOne(i) {
  setBadge(i, '', '运行中…');
  const e = ENDPOINTS[i];
  const out = document.querySelector('[data-out="' + i + '"]');
  try {
    const init = { method: e.method, headers: {} };
    if (ADMIN_TOKEN) init.headers['Authorization'] = 'Bearer ' + ADMIN_TOKEN;
    if (e.body) { init.body = e.body; init.headers['Content-Type'] = 'application/json'; }
    const resp = await fetch(BACKEND_PATH + e.path, init);
    const text = await resp.text();
    let brief = text.slice(0, 800);
    try { brief = JSON.stringify(JSON.parse(text), null, 2).slice(0, 800); } catch (_e) {}
    out.hidden = false;
    out.textContent = resp.status + ' ' + brief;
    if (resp.ok) setBadge(i, 'ok', '通过');
    else setBadge(i, 'fail', '失败 ' + resp.status);
    return resp.ok;
  } catch (err) {
    out.hidden = false;
    out.textContent = 'ERROR: ' + err.message;
    setBadge(i, 'fail', '异常');
    return false;
  }
}
document.querySelectorAll('.run').forEach((btn) =>
  btn.addEventListener('click', () => runOne(+btn.dataset.index)),
);
document.getElementById('run-all').addEventListener('click', async () => {
  let ok = 0;
  for (let i = 0; i < ENDPOINTS.length; i++) { if (await runOne(i)) ok++; }
  document.getElementById('summary').textContent = '结果: ' + ok + ' / ' + ENDPOINTS.length + ' 通过';
});
document.getElementById('report').addEventListener('click', () => {
  const lines = ENDPOINTS.map((e, i) => {
    const b = badges[i].textContent;
    return '- [' + b + '] ' + e.method + ' ' + e.path;
  });
  const summary = document.getElementById('summary').textContent;
  navigator.clipboard.writeText('Sub-Store Workers 验收报告\\n' + (summary ? summary + '\\n' : '') + lines.join('\\n'));
});
</script>
</body>
</html>`;
}
