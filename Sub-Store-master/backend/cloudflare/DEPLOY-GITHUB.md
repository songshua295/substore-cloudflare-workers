# Sub-Store 部署在 Cloudflare Worker 上（GitHub 自动构建教程）

参考流程：fork 仓库 → Cloudflare 从 GitHub 导入 → 网页上完成建库、配密钥，全程不需要本地装任何工具。

> 本教程对应改造版 Sub-Store（后端 + D1 存储 + 官方前端同域部署）。
> 本地命令行部署方式见同目录 [README.md](./README.md)。

## 1. Fork 仓库到你的 GitHub

把本仓库（含 `backend/` 目录，前端构建产物已放在 `backend/cloudflare/assets/`）fork 或推送到你自己的 GitHub 账号。

## 2. Cloudflare 创建 Worker（来自 GitHub 仓库）

登录 Cloudflare，进入 **计算 → Workers 和 Pages**，点击 **创建应用程序 → 来自 GitHub 仓库**，授权并选择刚才 fork 的仓库。

构建配置填写（注意命令都在 `backend` 目录下执行）：

```
# 构建命令
cd backend && pnpm install && pnpm build:worker

# 部署命令
cd backend && npx wrangler deploy -c cloudflare/wrangler.jsonc
```

高级设置（可选）：

- 生产分支：`main`
- 构建观察路径：`backend/**`（只改文档时不用重新构建部署）
- 环境变量 `NODE_VERSION` = `22`（构建环境 Node 版本）

保存后 Cloudflare 会自动执行第一次构建部署。此时部署可能失败，因为 D1 还没创建绑定 —— 正常，继续下面的步骤。

## 3. 创建 D1 数据库并建表

1. 进入 **存储与数据库 → D1 SQL 数据库**，点击 **创建数据库**，名字填 `sub-store`（与 `wrangler.jsonc` 里的 `database_name` 一致）。
2. 创建后进入该数据库的 **控制台（Console）**，把 `backend/cloudflare/schema.sql` 的内容粘贴进去执行（只有一条建表语句）。
3. 在数据库的 **设置** 页复制 `数据库 ID`（UUID）。

> `database_id` 由 Cloudflare 自动分配，创建时无法指定，只能复制。

## 4. 把 database_id 写进仓库的 wrangler.jsonc

到你的 GitHub 仓库，编辑 `backend/cloudflare/wrangler.jsonc`（注意：**不在仓库根目录**，在 `backend/cloudflare/` 下），把：

```jsonc
"database_id": "REPLACE_WITH_YOUR_D1_DATABASE_ID"
```

改成上一步复制的数据库 ID，提交。提交会自动触发一次重新部署。

## 5. 设置管理员令牌（唯一需要手动配置的密钥）

回到 Cloudflare 项目 **设置 → 变量和机密（Variables and Secrets）**，添加一个 **机密（Secret）** 类型变量：

```
SUB_STORE_ADMIN_TOKEN：是后台登录页的密码（自拟随机长字符串）
```

保存后同样会触发重新部署。

## 6. 登录和使用

1. 打开 `https://<你的worker域名>/` —— 前端会弹出登录页，输入第 5 步设置的管理员令牌即可进入。**无需配置后端地址**（前端和后端同域部署，端口相同）。
2. 后端秘密路径是给外部客户端（Loon/QX/Stash 等）订阅下载用的，可在
   `https://<worker域名>/acceptance?token=<管理员令牌>` 页面底部查看（首次启动自动生成）。
3. 定时任务（订阅同步、定时生成、Gist 备份、MMDB 更新）默认关闭，按需修改：

```bash
curl -X PATCH "https://<worker域名>/api/worker/config" \
  -H "Authorization: Bearer <管理员令牌>" -H "Content-Type: application/json" \
  -d '{"syncCron": "0 2 * * *"}'    # 每天 UTC 2 点同步全部产物
```

## 常见问题

- **部署失败提示 database_id 无效**：第 4 步的 ID 没填或填错，确认复制的是 D1 数据库设置页的 UUID。
- **想迁移 Node 版旧数据**：本地跑 `node scripts/import-d1.js <旧数据目录>` 生成 SQL，再在 D1 控制台执行（见 README.md「存量数据迁移」）。
- **前端资产更新**：官方前端有新版本时，本地构建后把产物覆盖 `backend/cloudflare/assets/` 并提交，GitHub 集成会自动重新部署（构建方法见 README.md「前端资产」）。
- **定时任务时区**：cron 表达式按 **UTC** 计算，北京时间 = UTC + 8。
- **换设备/清了浏览器数据后要重新登录**：重新输入管理员令牌即可（令牌存在浏览器 localStorage）。
- **给外部客户端（Loon/QX）配订阅链接**：链接形如
  `https://<worker域名>/<后端秘密路径>/share/sub/<名称>?token=<分享令牌>`，
  秘密路径在验收页查看；也可让前端生成分享链接后复制。
