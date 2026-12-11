export const D1_CHUNK_SIZE = 1_400_000;

function splitChunks(str) {
    if (str == null) return [];
    const chunks = [];
    for (let i = 0; i < str.length; i += D1_CHUNK_SIZE) {
        chunks.push(str.slice(i, i + D1_CHUNK_SIZE));
    }
    return chunks;
}

export class D1Store {
    constructor(db) {
        this.db = db;
    }

    async ensureSchema() {
        await this.db
            .prepare(
                `CREATE TABLE IF NOT EXISTS kv_chunks (
                    key TEXT NOT NULL,
                    part INTEGER NOT NULL DEFAULT 0,
                    value TEXT NOT NULL,
                    PRIMARY KEY (key, part)
                )`,
            )
            .run();
    }

    // returns a Map<rowKey, string>
    async loadAll() {
        const { results } = await this.db
            .prepare(`SELECT key, part, value FROM kv_chunks ORDER BY key, part`)
            .all();
        const map = new Map();
        for (const { key, value } of results || []) {
            if (!map.has(key)) map.set(key, '');
            map.set(key, map.get(key) + value);
        }
        return map;
    }

    async put(key, value) {
        // always JSON-encode so that string values survive a round trip
        const str = JSON.stringify(value);
        if (str === undefined) return;
        const chunks = splitChunks(str);
        const statements = [
            this.db.prepare(`DELETE FROM kv_chunks WHERE key = ?`).bind(key),
            ...chunks.map((chunk, i) =>
                this.db
                    .prepare(`INSERT INTO kv_chunks (key, part, value) VALUES (?, ?, ?)`)
                    .bind(key, i, chunk),
            ),
        ];
        await this.db.batch(statements);
    }

    async del(key) {
        await this.db
            .prepare(`DELETE FROM kv_chunks WHERE key = ?`)
            .bind(key)
            .run();
    }
}

// Loads all persisted rows into the in-memory OpenAPI caches.
// Rows starting with '#' belong to $.root, the rest to $.cache.
export async function initD1Storage($, db) {
    if (!db) {
        $.error(
            '[STORAGE] D1 binding not found. 请在 wrangler.jsonc 中配置 d1_databases 绑定 (DB)',
        );
        throw new Error('D1 binding DB not configured');
    }
    const store = new D1Store(db);
    await store.ensureSchema();
    const rows = await store.loadAll();
    $.cache = {};
    $.root = {};
    for (const [rowKey, value] of rows) {
        let parsed;
        try {
            parsed = JSON.parse(value);
        } catch (e) {
            $.error(`[STORAGE] Failed to parse row ${rowKey}: ${e.message ?? e}`);
            continue;
        }
        if (rowKey.startsWith('#')) {
            $.root[rowKey.slice(1)] = parsed;
        } else {
            $.cache[rowKey] = parsed;
        }
    }
    $.d1Store = store;
    $._dirtyRowKeys = new Set();
    $._deletedRowKeys = new Set();
    $._dirtyAllRows = false;
    $.info(`[STORAGE] D1 storage loaded: ${rows.size} rows`);
}

// Reloads persisted rows from D1 into the in-memory OpenAPI caches.
// Called at the start of each request so that every isolate sees the
// latest data written by other isolates (D1 has no push invalidation).
export async function reloadD1Storage($) {
    if (!$.d1Store) return;
    const rows = await $.d1Store.loadAll();
    const cache = {};
    const root = {};
    for (const [rowKey, value] of rows) {
        let parsed;
        try {
            parsed = JSON.parse(value);
        } catch (e) {
            $.error(`[STORAGE] Failed to parse row ${rowKey}: ${e.message ?? e}`);
            continue;
        }
        if (rowKey.startsWith('#')) {
            root[rowKey.slice(1)] = parsed;
        } else {
            cache[rowKey] = parsed;
        }
    }
    $.cache = cache;
    $.root = root;
    $._dirtyRowKeys = new Set();
    $._deletedRowKeys = new Set();
    $._dirtyAllRows = false;
}

function rowKeyOf($, key, isRoot) {
    // mirrors OpenAPI.read/write: '#'-prefixed keys live in the root store
    return isRoot ? `#${key}` : key;
}

export function markDirtyRow($, key, isRoot) {
    if (!$._dirtyRowKeys) return;
    $._deletedRowKeys.delete(rowKeyOf($, key, isRoot));
    $._dirtyRowKeys.add(rowKeyOf($, key, isRoot));
}

export function markDeletedRow($, key, isRoot) {
    if (!$._deletedRowKeys) return;
    const rowKey = rowKeyOf($, key, isRoot);
    $._dirtyRowKeys.delete(rowKey);
    $._deletedRowKeys.add(rowKey);
}

export function markAllDirty($) {
    if (!$._dirtyRowKeys) return;
    $._dirtyAllRows = true;
}

// Persists all pending changes to D1. Called once per request/scheduled
// invocation after the response is computed.
export async function flushD1Storage($) {
    if (!$.d1Store) return;
    if ($._dirtyAllRows) {
        const puts = [];
        const deletes = [...$._deletedRowKeys];
        for (const key of Object.keys($.cache)) puts.push({ key, value: $.cache[key] });
        for (const key of Object.keys($.root))
            puts.push({ key: `#${key}`, value: $.root[key] });
        $._dirtyRowKeys.clear();
        $._deletedRowKeys.clear();
        $._dirtyAllRows = false;
        for (const { key, value } of puts) {
            if (!deletes.includes(key)) await $.d1Store.put(key, value);
        }
        for (const key of deletes) await $.d1Store.del(key);
        return;
    }
    const puts = [...$._dirtyRowKeys];
    const deletes = [...$._deletedRowKeys];
    $._dirtyRowKeys.clear();
    $._deletedRowKeys.clear();
    for (const rowKey of puts) {
        const value = rowKey.startsWith('#')
            ? $.root[rowKey.slice(1)]
            : $.cache[rowKey];
        if (value === undefined) {
            await $.d1Store.del(rowKey);
            continue;
        }
        await $.d1Store.put(rowKey, value);
    }
    for (const key of deletes) await $.d1Store.del(key);
}
