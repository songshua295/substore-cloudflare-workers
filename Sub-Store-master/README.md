# Sub-Store（Cloudflare Workers + D1 改造版）

基于 [sub-store-org/Sub-Store](https://github.com/sub-store-org/Sub-Store) 改造：
完整后端（全部 RESTful 功能）部署在 Cloudflare Workers，数据存 D1（KV 单表），
官方前端随 Worker 静态资产同域部署，单域名即可使用。

- **网页全自动部署教程**：[backend/cloudflare/DEPLOY-GITHUB.md](./backend/cloudflare/DEPLOY-GITHUB.md)
  （fork 仓库 → Cloudflare 从 GitHub 导入 → 网页上建库、配密钥）
- **部署文档**（架构、密钥、存量数据迁移、行为差异）：[backend/cloudflare/README.md](./backend/cloudflare/README.md)
- **本地命令行部署**：`cd backend && pnpm worker:setup && pnpm build:worker && pnpm worker:deploy`
- **功能验收页**：部署后访问 `/acceptance?token=<管理员令牌>`

与 Node 版的主要差异：出站 socks5/HTTP 代理不可用（订阅源需边缘直连）、DNS 仅
DoH、本地文件路径不支持、cron 按 UTC 计算。配置（秘密路径、定时任务等）存 D1
并可通过管理接口修改，唯一必配密钥是 `SUB_STORE_ADMIN_TOKEN`。

原版 README（QX/Loon/Surge/Node 部署说明）见 git 历史。许可证 AGPL-3.0，见 [LICENSE](./LICENSE)。
