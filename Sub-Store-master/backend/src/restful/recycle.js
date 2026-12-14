import { failed, success } from '@/restful/response';
import { RequestInvalidError } from '@/restful/errors';
import { RECYCLE_BIN_KEY, SUBS_KEY } from '@/constants';
import { findByName, insertByPosition } from '@/utils/database';
import { getCreateItemPosition } from '@/utils/create-item-position';
import {
    ensureRecycleBin,
    getRecycleEntries,
} from '@/utils/recycle';
import $ from '@/core/app';

export default function register($app) {
    $app.route('/api/recycle').get(getAllRecycleEntries);
    $app.post('/api/recycle/restore', restoreRecycleEntries);
    $app.post('/api/recycle/purge', purgeRecycleEntries);
}

// GET /api/recycle：按删除时间倒序返回全部回收站条目
function getAllRecycleEntries(_, res) {
    success(res, getRecycleEntries());
}

// POST /api/recycle/restore：按 ids 逐条恢复（当前仅支持 type=sub）
function restoreRecycleEntries(req, res) {
    try {
        const ids = req.body?.ids;
        if (!Array.isArray(ids) || ids.length === 0) {
            throw new RequestInvalidError(
                'INVALID_RESTORE_PAYLOAD',
                'Restore payload must contain a non-empty ids array',
            );
        }
        success(res, restoreFromRecycleBin(ids));
    } catch (error) {
        failed(res, error, error instanceof RequestInvalidError ? 400 : 500);
    }
}

// POST /api/recycle/purge：有 ids 删除指定条目，无 ids 清空全部
function purgeRecycleEntries(req, res) {
    try {
        const ids = req.body?.ids;
        const entries = ensureRecycleBin();
        let remaining;
        if (Array.isArray(ids) && ids.length > 0) {
            const idSet = new Set(ids);
            remaining = entries.filter((entry) => !idSet.has(entry.id));
        } else {
            remaining = [];
        }
        $.write(remaining, RECYCLE_BIN_KEY);
        success(res, { remaining: remaining.length });
    } catch (error) {
        failed(res, error, 500);
    }
}

// 恢复核心逻辑：写回订阅存储、处理重名冲突、清理到期字段
function restoreFromRecycleBin(ids) {
    const entries = ensureRecycleBin();
    const restored = [];
    const renamed = [];
    const failedList = [];
    const restoredIds = [];

    for (const id of ids) {
        const entry = entries.find((item) => item.id === id);
        if (!entry) {
            failedList.push({ id, reason: '回收站中不存在该条目' });
            continue;
        }
        if (entry.type !== 'sub') {
            failedList.push({ id, reason: `暂不支持恢复类型: ${entry.type}` });
            continue;
        }
        try {
            // 深拷贝原始对象，避免直接改动回收站快照
            const sub = JSON.parse(JSON.stringify(entry.data));
            // 清空到期删除/停用字段并启用，避免恢复后被到期逻辑立刻再次删除
            delete sub.deleteDate;
            delete sub.disableDate;
            sub.status = 'enabled';

            const allSubs = $.read(SUBS_KEY) || [];
            let finalName = sub.name;
            if (findByName(allSubs, finalName)) {
                finalName = `${sub.name}-restore-${formatRestoreTimestamp()}`;
                // 同一秒内重复恢复同名条目的兜底
                while (findByName(allSubs, finalName)) {
                    finalName = `${finalName}-${Math.random()
                        .toString(36)
                        .slice(2, 6)}`;
                }
                sub.name = finalName;
                renamed.push({ id, from: entry.name, to: finalName });
                $.info(
                    `[回收站] 恢复订阅重名冲突: ${entry.name} -> ${finalName}`,
                );
            }
            insertByPosition(allSubs, sub, getCreateItemPosition());
            $.write(allSubs, SUBS_KEY);
            restored.push({ id, type: entry.type, name: finalName });
            restoredIds.push(id);
        } catch (e) {
            $.error(`[回收站] 恢复条目 ${id} 失败: ${e.message ?? e}`);
            failedList.push({ id, reason: e.message ?? String(e) });
        }
    }

    // 恢复成功的条目从回收站移除
    if (restoredIds.length > 0) {
        const restoredIdSet = new Set(restoredIds);
        $.write(
            entries.filter((entry) => !restoredIdSet.has(entry.id)),
            RECYCLE_BIN_KEY,
        );
    }

    return { restored, renamed, failed: failedList };
}

// 生成 yyyymmddHHMMSS 形式的重命名时间戳
function formatRestoreTimestamp(date = new Date()) {
    const pad = (n) => `${n}`.padStart(2, '0');
    return (
        `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(
            date.getDate(),
        )}` +
        `${pad(date.getHours())}${pad(date.getMinutes())}${pad(
            date.getSeconds(),
        )}`
    );
}
