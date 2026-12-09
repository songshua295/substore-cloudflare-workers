-- Sub-Store D1 存储：KV 单表 + 自动分块（大值切为多行，单块 < 2MB 行限制）
CREATE TABLE IF NOT EXISTS kv_chunks (
    key TEXT NOT NULL,
    part INTEGER NOT NULL DEFAULT 0,
    value TEXT NOT NULL,
    PRIMARY KEY (key, part)
);
