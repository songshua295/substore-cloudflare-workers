#!/usr/bin/env node
// 一键准备 D1 数据库：自动创建（或复用已有同名库）并把 database_id
// 写入 cloudflare/wrangler.jsonc，然后建表。
//
// 用法（在 backend 目录下）:
//   pnpm worker:setup                     # 自动: 复用同名库, 没有则创建
//   pnpm worker:setup -- --name mydb      # 指定数据库名
//   pnpm worker:setup -- --database-id <uuid>   # 直接使用已有数据库
//   pnpm worker:setup -- --skip-schema    # 跳过建表
//
// 说明: D1 的 database_id 是 Cloudflare 自动分配的 UUID，创建时无法指定；
// 本脚本会把它自动写入 wrangler.jsonc，无需手动复制。

const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const BACKEND_DIR = path.join(__dirname, '..');
const WRANGLER_JSONC = path.join(BACKEND_DIR, 'cloudflare', 'wrangler.jsonc');
const SCHEMA_SQL = path.join(BACKEND_DIR, 'cloudflare', 'schema.sql');

const UUID_RE =
    /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

function parseArgs(argv) {
    const args = { name: undefined, databaseId: undefined, skipSchema: false };
    for (let i = 0; i < argv.length; i++) {
        if (argv[i] === '--name') args.name = argv[++i];
        else if (argv[i] === '--database-id') args.databaseId = argv[++i];
        else if (argv[i] === '--skip-schema') args.skipSchema = true;
    }
    return args;
}

function run(cwd, cmd, args, opts = {}) {
    return execFileSync(cmd, args, {
        cwd,
        encoding: 'utf8',
        stdio: opts.inherit ? 'inherit' : ['ignore', 'pipe', 'pipe'],
        shell: process.platform === 'win32',
    });
}

function readDatabaseNameFromConfig() {
    const content = fs.readFileSync(WRANGLER_JSONC, 'utf8');
    const m = content.match(/"database_name"\s*:\s*"([^"]+)"/);
    return m?.[1] || 'sub-store';
}

function listDatabases() {
    // wrangler v4 支持 --json；不支持时回退到解析表格文本
    try {
        const out = run(BACKEND_DIR, 'npx', ['wrangler', 'd1', 'list', '--json']);
        const parsed = JSON.parse(out);
        if (Array.isArray(parsed)) return parsed;
    } catch (e) {
        // fallthrough
    }
    const out = run(BACKEND_DIR, 'npx', ['wrangler', 'd1', 'list']);
    const databases = [];
    for (const line of out.split(/\r?\n/)) {
        const id = line.match(UUID_RE)?.[0];
        if (!id) continue;
        const cols = line.trim().split(/\s{2,}|\t|\s│\s?/).filter(Boolean);
        const nameCol = cols.find(
            (c) => !UUID_RE.test(c) && !/^(│|\|)?$/.test(c.trim()),
        );
        databases.push({ name: nameCol?.trim(), uuid: id });
    }
    return databases;
}

function createDatabase(name) {
    console.log(`> npx wrangler d1 create ${name}`);
    const out = run(BACKEND_DIR, 'npx', ['wrangler', 'd1', 'create', name]);
    const id = out.match(UUID_RE)?.[0];
    if (!id) {
        throw new Error(
            `创建成功但未能从输出中解析 database_id，请手动填入 ${WRANGLER_JSONC}\n原始输出:\n${out}`,
        );
    }
    return id;
}

function writeDatabaseId(id) {
    let content = fs.readFileSync(WRANGLER_JSONC, 'utf8');
    if (!/"database_id"\s*:\s*"/.test(content)) {
        throw new Error(`wrangler.jsonc 中找不到 database_id 字段`);
    }
    content = content.replace(
        /("database_id"\s*:\s*")[^"]*(")/,
        `$1${id}$2`,
    );
    fs.writeFileSync(WRANGLER_JSONC, content, 'utf8');
    console.log(`已把 database_id 写入 ${path.relative(BACKEND_DIR, WRANGLER_JSONC)}`);
}

(async () => {
    const args = parseArgs(process.argv.slice(2));
    const defaultName = readDatabaseNameFromConfig();
    const name = args.name || defaultName;

    let databaseId = args.databaseId;
    if (databaseId) {
        if (!UUID_RE.test(databaseId)) {
            throw new Error(`--database-id 不是有效的 UUID: ${databaseId}`);
        }
        console.log(`使用指定的数据库: ${databaseId}`);
    } else {
        console.log('查询已有 D1 数据库...');
        const databases = listDatabases();
        const existing = databases.find((db) => db.name === name || db.database_name === name);
        if (existing) {
            databaseId = existing.uuid || existing.database_id;
            console.log(`找到同名数据库 "${name}"，复用: ${databaseId}`);
        } else {
            console.log(`没有名为 "${name}" 的数据库，开始创建...`);
            databaseId = createDatabase(name);
            console.log(`创建成功: ${databaseId}`);
        }
    }

    // 把配置里的 database_name 同步为实际使用的数据库名
    let content = fs.readFileSync(WRANGLER_JSONC, 'utf8');
    content = content.replace(
        /("database_name"\s*:\s*")[^"]*(")/,
        `$1${name}$2`,
    );
    fs.writeFileSync(WRANGLER_JSONC, content, 'utf8');

    writeDatabaseId(databaseId);

    if (!args.skipSchema) {
        console.log(`> 建表 (${path.relative(BACKEND_DIR, SCHEMA_SQL)})`);
        run(BACKEND_DIR, 'npx', ['wrangler', 'd1', 'execute', name, '--remote', `--file=${SCHEMA_SQL}`], { inherit: true });
    }

    console.log('\n完成。后续步骤:');
    console.log('  1. pnpm build:worker');
    console.log('  2. npx wrangler deploy (或 pnpm worker:deploy)');
    console.log('  3. wrangler secret put SUB_STORE_ADMIN_TOKEN   # 管理员令牌（唯一需要手动配置的密钥）');
    console.log('  4. 访问 https://<worker域名>/acceptance?token=<管理员令牌> 查看配置与验收');
})()
    .catch((e) => {
        console.error(e.message ?? e);
        process.exitCode = 1;
    });
