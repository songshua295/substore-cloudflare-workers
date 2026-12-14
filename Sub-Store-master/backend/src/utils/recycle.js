import $ from '@/core/app';
import {
    RECYCLE_BIN_KEY,
    RECYCLE_BIN_MAX_COUNT,
    SUBS_KEY,
} from '@/constants';
import { findByName } from '@/utils/database';

// 回收站存储工具（软删除）
// 条目结构: { id, type, name, data: <原始完整对象>, deletedAt: <ISO 时间> }
// type 当前仅接入 'sub'，预留 'collection' | 'artifact' | 'file' 供后续接入

function cloneSnapshot(value) {
    if (value === undefined) {
        return undefined;
    }
    return JSON.parse(JSON.stringify(value));
}

// 确保回收站存储存在并返回条目数组
function ensureRecycleBin() {
    const current = $.read(RECYCLE_BIN_KEY);
    if (Array.isArray(current)) {
        return current;
    }
    const entries = [];
    $.write(entries, RECYCLE_BIN_KEY);
    return entries;
}

function createRecycleId() {
    return `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

// 把一个完整对象存入回收站（新条目插到最前面）
// 容量超限时丢弃数组尾部（最旧）的条目
function stashToRecycleBin(type, item) {
    if (!item?.name) {
        return null;
    }
    const entries = ensureRecycleBin();
    const entry = {
        id: createRecycleId(),
        type,
        name: item.name,
        data: cloneSnapshot(item),
        deletedAt: new Date().toISOString(),
    };
    entries.unshift(entry);
    if (entries.length > RECYCLE_BIN_MAX_COUNT) {
        entries.length = RECYCLE_BIN_MAX_COUNT;
    }
    $.write(entries, RECYCLE_BIN_KEY);
    return entry;
}

// 批量存入
function stashRecycleItems(type, items) {
    const list = Array.isArray(items) ? items : [];
    for (const item of list) {
        try {
            stashToRecycleBin(type, item);
        } catch (e) {
            $.error(
                `[回收站] 存入 ${type} ${item?.name} 失败: ${e.message ?? e}`,
            );
        }
    }
}

// 删除订阅前调用：把订阅完整对象存入回收站
// 订阅不存在时静默跳过（由调用方的删除逻辑抛 404）
function stashSubscriptionToRecycleBin(name) {
    const allSubs = $.read(SUBS_KEY) || [];
    const sub = findByName(allSubs, name);
    if (!sub) {
        return null;
    }
    return stashToRecycleBin('sub', sub);
}

// 按 deletedAt 倒序返回回收站条目
function getRecycleEntries() {
    return [...ensureRecycleBin()].sort((a, b) => {
        return (b.deletedAt ?? '').localeCompare(a.deletedAt ?? '');
    });
}

function getRecycleEntry(id) {
    return ensureRecycleBin().find((entry) => entry.id === id);
}

export {
    ensureRecycleBin,
    stashToRecycleBin,
    stashRecycleItems,
    stashSubscriptionToRecycleBin,
    getRecycleEntries,
    getRecycleEntry,
};
