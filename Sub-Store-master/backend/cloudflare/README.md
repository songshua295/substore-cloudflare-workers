# Sub-Store · Cloudflare Workers + D1 部署

把完整的 Sub-Store 后端（全部 RESTful 功能）部署到 Cloudflare Workers，数据存 D1，
官方前端随 Worker 静态资产同域部署，单域名即可使用。

> 不想装本地工具？看网页全自动部署教程：[DEPLOY-GITHUB.md](./DEPLOY-GITHUB.md)
> （fork 仓库 → Cloudflare 从 GitHub 导入 → 网页上建库、配密钥）。

## 架构

| 组件 | 实现 |
| --- | --- |
| 运行时 | Cloudflare Workers（`nodejs_compat` + `nodejs_compat_populate_process_env`），入口 `src/products/worker.js` |
| 存储 | D1 表 `kv_chunks`（KV 单表，大值自动分块，单块 < 2MB 行限制），内存常驻 + 每请求落盘 |
| HTTP 出站 | 全局 `fetch()`（socks5/HTTP 出站代理在 Workers 上不可用，自动降级为直连） |
| DNS | 仅 DoH；常见公共 DNS IP（1.1.1.1 / 8.8.8.8 / 223.5.5.5 / 119.29.29.29）自动映射到对应 DoH |
| 定时任务 | Cron Trigger `* * * * *`（UTC），每分钟判定全局同步 / 定时生成 / gist 备份上传下载 / per-artifact cron / MMDB 更新（表达式存 D1 `#worker-config`，可改） |
| 前端 | 官方 `sub-store-front-end` 构建产物（`cloudflare/assets/`），SPA fallback |
| GeoIP | GEOIP 规则文本原样输出，由客户端内核解析；可选服务端 mmdb 通过 `mmdbCountryUrl` / `mmdbAsnUrl` + `mmdbCron` 定时下载存 D1，仅用于 node-info / `$tool.MMDB` |

## 部署步骤

```bash
cd backend

# 1. 一键准备 D1（自动创建/复用同名库、把 database_id 写入 wrangler.jsonc、建表）
pnpm worker:setup
# 可选参数:
#   -- --name mydb              指定数据库名（默认 sub-store）
#   -- --database-id <uuid>     直接使用已有数据库
#   -- --skip-schema            跳过建表
# 也可以在 Cloudflare Dashboard 手动创建 D1 后，把 database_id 粘贴进
# cloudflare/wrangler.jsonc 再手动建表（wrangler d1 execute DB --file=cloudflare/schema.sql --remote）

# 2. 构建 Worker（后端 esbuild 单文件 → dist/worker-bundle.js）
pnpm build:worker

# 3. 构建/更新前端资产（可选，见下方「前端资产」）
#    构建产物放 cloudflare/assets/

# 4. 设置管理员令牌（唯一需要手动配置的密钥）
npx wrangler secret put SUB_STORE_ADMIN_TOKEN

# 5. 部署
pnpm worker:deploy

# 6. 验收
# 打开 https://<worker-domain>/acceptance?token=<管理员令牌>
```

## 密钥与环境变量

**唯一需要手动配置的是管理员令牌**，也是使用前端的登录凭据：打开前端首页
输入令牌即完成登录（前端与后端同域同端口，**无需配置后端地址**）。其余运行时
配置（后端秘密路径、各 cron、MMDB 下载地址）在首次启动时自动生成并保存到 D1
（`#worker-config` 行），随时可改：

```bash
# 必配：管理员令牌（自拟随机长字符串），前端登录 + 配置接口 + 验收页共用
npx wrangler secret put SUB_STORE_ADMIN_TOKEN
```

鉴权方式：同源 `/api /download` 请求需要 `Authorization: Bearer <管理员令牌>`
（或 `?token=`）；`/share` 分享链接由分享令牌自行鉴权，不要求管理员令牌；
秘密路径前缀（路径即密码）仍然有效，供外部客户端使用。

- **查看**：`/acceptance?token=<管理员令牌>` 页面底部列出全部配置及来源
- **修改**：`PATCH /api/worker/config`（Bearer 令牌鉴权），例如：

```bash
# 修改全局同步 cron（UTC）
curl -X PATCH "https://<worker>/<后端路径>/api/worker/config" \
  -H "Authorization: Bearer <管理员令牌>" -H "Content-Type: application/json" \
  -d '{"syncCron": "0 2 * * *"}'
# 重新生成后端秘密路径（传空字符串即可）
#   -d '{"backendPath": ""}'
# 设置 MMDB 定时更新
#   -d '{"mmdbCron": "0 3 * * 1", "mmdbCountryUrl": "https://.../GeoLite2-Country.mmdb"}'
```

可配置字段：`backendPath`（后端秘密路径，路径即密码，`"/"` 表示开放
`/api /download /share` 直连模式）、`syncCron`、`produceCron`
（格式 `0 */2 * * *,sub,a;0 */3 * * *,col,b`）、`downloadCron`、`uploadCron`、
`mmdbCron`、`mmdbCountryUrl`、`mmdbAsnUrl`。

同名环境变量（`SUB_STORE_FRONTEND_BACKEND_PATH`、`SUB_STORE_BACKEND_SYNC_CRON`
等）仍可覆盖 D1 中的值（配置页来源列会显示 `env:*`）；被环境变量覆盖的字段
无法通过 API 修改。其余可选 vars：`SUB_STORE_CORS_ALLOWED_ORIGINS`（默认含
官方前端域名，同源前端无需配置）、`SUB_STORE_BACKEND_CUSTOM_NAME`、
`SUB_STORE_PUSH_SERVICE`（通知推送）。

> 后端秘密路径首次启动自动生成（随机 16 位）。在前端「设置 → 后端地址」填
> `https://<worker域名>/<秘密路径>` 即可连接；在 `/acceptance` 页可查看。

## 存量数据迁移（Node 版 → D1）

```bash
cd backend
node scripts/import-d1.js <Node版数据目录>   # 含 sub-store.json / root.json
wrangler d1 execute DB --file=cloudflare/import-data.sql --remote
```

也可以部署后在原前端里走「设置 → 备份/还原」或 `POST /api/storage` 完成整库导入。

## 前端资产

前端构建（同源默认后端地址）：

```bash
git clone --depth 1 https://github.com/sub-store-org/Sub-Store-front-end.git
cd Sub-Store-front-end && pnpm install
VITE_API_URL=/ pnpm build
# Windows Git Bash 需阻止 MSYS 路径转换，否则 `/` 会被改写为 Git 安装目录：
MSYS_NO_PATHCONV=1 VITE_API_URL=/ pnpm build
cp -r dist/* ../backend/cloudflare/assets/
# 构建后可验证：产物中应存在 defaultAPI 为 "/" 的字面量
# grep -o 'defaultAPI=..' dist/chunks/main-*.js
```

部署后打开 `https://<worker-domain>/`，输入管理员令牌登录即可使用（前端与后端
同域，无需配置后端地址）。给外部客户端（Loon/QX/Stash）配订阅链接时使用
`https://<worker-domain>/<秘密路径>/share/...` 形式。

## 与 Node 版的行为差异

- 出站 socks5/HTTP 代理：不可用（订阅源必须能从 Cloudflare 边缘直连）
- UDP / TCP / DoT DNS：不可用，仅 DoH
- 本地文件路径（`/path/to/file` 形式的订阅、脚本、证书）：不支持
- cron 表达式按 **UTC** 计算（Node 版按本地时区）
- `SUB_STORE_DATA_URL` 启动恢复：改用「设置 → 还原备份」或 `/api/storage`
- Workers 免费版单次调用最多 50 次 D1 查询、CPU 10ms~30s：常规个人使用完全够用

## 验收菜单

部署后访问 `/acceptance?token=<管理员令牌>`（未设置管理员令牌时可直接访问）：
逐项调用只读 API（env / settings / subs / collections / files / modules /
artifacts / tokens / archives / logs / storage / 节点解析），支持全部运行、
复制报告；页面底部展示当前运行时配置（含自动生成的后端秘密路径）。
写入型操作（增删改、同步、备份还原）请在正式前端完成。
