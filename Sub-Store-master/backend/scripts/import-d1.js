#!/usr/bin/env node
// 将 Node 版 Sub-Store 的数据文件（sub-store.json / root.json）导入 D1。
//
// 用法：
//   node scripts/import-d1.js [数据目录]
//   数据目录默认为当前目录（含 sub-store.json 与可选的 root.json）
//
// 产物：cloudflare/import-data.sql
// 导入：
//   wrangler d1 execute DB --file=cloudflare/import-data.sql --remote   # 线上
//   wrangler d1 execute DB --file=cloudflare/import-data.sql --local    # 本地
const fs = require('fs');
const path = require('path');

const CHUNK = 64 * 1024; // 单条 INSERT 语句必须小于 D1 的 100KB 语句限制

function sqlEscape(str) {
    return str.replace(/'/g, "''");
}

function splitChunks(str) {
    const chunks = [];
    for (let i = 0; i < str.length; i += CHUNK) {
        chunks.push(str.slice(i, i + CHUNK));
    }
    return chunks;
}

function rowStatements(key, value) {
    const json = JSON.stringify(value);
    if (json === undefined) return [];
    const chunks = splitChunks(json);
    const stmts = [`DELETE FROM kv_chunks WHERE key = '${sqlEscape(key)}';`];
    chunks.forEach((chunk, i) => {
        stmts.push(
            `INSERT INTO kv_chunks (key, part, value) VALUES ('${sqlEscape(key)}', ${i}, '${sqlEscape(chunk)}');`,
        );
    });
    return stmts;
}

function main() {
    const dataDir = process.argv[2] || '.';
    const cachePath = path.join(dataDir, 'sub-store.json');
    const rootPath = path.join(dataDir, 'root.json');

    const rows = [];
    if (fs.existsSync(cachePath)) {
        const cache = JSON.parse(fs.readFileSync(cachePath, 'utf8'));
        for (const [key, value] of Object.entries(cache)) {
            rows.push({ key, value });
        }
    } else {
        console.error(`未找到 ${cachePath}`);
        process.exit(1);
    }
    if (fs.existsSync(rootPath)) {
        const root = JSON.parse(fs.readFileSync(rootPath, 'utf8'));
        for (const [key, value] of Object.entries(root)) {
            rows.push({ key: `#${key}`, value });
        }
    }

    const out = [
        '-- 由 scripts/import-d1.js 生成',
        'BEGIN;',
        ...rows.flatMap(({ key, value }) => rowStatements(key, value)),
        'COMMIT;',
        '',
    ].join('\n');

    const dest = path.join(__dirname, '..', 'cloudflare', 'import-data.sql');
    fs.writeFileSync(dest, out, 'utf8');
    console.log(`已写入 ${dest}（共 ${rows.length} 个 key）`);
    console.log('执行导入：');
    console.log('  wrangler d1 execute DB --file=cloudflare/import-data.sql --remote');
    console.log('  # 本地开发：wrangler d1 execute DB --file=cloudflare/import-data.sql --local');
}

main();
