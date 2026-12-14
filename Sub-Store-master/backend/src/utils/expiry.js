import $ from '@/core/app';
import {
    ARTIFACTS_KEY,
    COLLECTIONS_KEY,
    FILES_KEY,
    SUBS_KEY,
} from '@/constants';
import { stashRecycleItems } from '@/utils/recycle';

// 获取本地日期字符串（YYYY-MM-DD），与前端惰性检查保持一致
export function getLocalDateString(date = new Date()) {
    const year = date.getFullYear();
    const month = `${date.getMonth() + 1}`.padStart(2, '0');
    const day = `${date.getDate()}`.padStart(2, '0');
    return `${year}-${month}-${day}`;
}

// 到期判断：YYYY-MM-DD 字符串直接比较即为日期先后比较
export function isExpiryDue(dateStr, today = getLocalDateString()) {
    if (!dateStr || typeof dateStr !== 'string') return false;
    return today >= dateStr;
}

// 处理单个列表：返回 { list, changed, deletedNames, deletedItems, disabledNames }
// - 到达 deleteDate 的对象直接移除
// - 到达 disableDate 且未停用的对象写入 status: 'disabled'
function processExpiryList(rawList, today) {
    const result = {
        list: Array.isArray(rawList) ? [...rawList] : [],
        changed: false,
        deletedNames: [],
        deletedItems: [],
        disabledNames: [],
    };
    if (!Array.isArray(rawList)) return result;

    const remaining = [];
    for (const item of rawList) {
        if (!item?.name) {
            remaining.push(item);
            continue;
        }
        if (isExpiryDue(item.deleteDate, today)) {
            result.deletedNames.push(item.name);
            // 记录被删除对象的完整快照，供回收站（软删除）使用
            result.deletedItems.push(item);
            result.changed = true;
            $.info(`[到期清理] 删除到期项目: ${item.name}`);
            continue;
        }
        if (
            isExpiryDue(item.disableDate, today) &&
            item.status !== 'disabled'
        ) {
            remaining.push({ ...item, status: 'disabled' });
            result.disabledNames.push(item.name);
            result.changed = true;
            $.info(`[到期清理] 停用到期项目: ${item.name}`);
            continue;
        }
        remaining.push(item);
    }
    result.list = remaining;
    return result;
}

// 扫描订阅/组合订阅/远程配置/文件四类对象，执行到期自动停用与删除并落盘
// 返回 { disabledCount, deletedCount, disabledNames, deletedNames }
export function applyExpiryActions() {
    const today = getLocalDateString();
    const disabledNames = [];
    const deletedNames = [];

    try {
        // 订阅
        const subsResult = processExpiryList($.read(SUBS_KEY), today);
        if (subsResult.changed) {
            // 到期自动删除的订阅先存入回收站（软删除，保持组合订阅引用清理逻辑不变）
            if (subsResult.deletedItems.length > 0) {
                stashRecycleItems('sub', subsResult.deletedItems);
            }
            // 被删除的订阅需要同步从组合订阅引用中清理
            if (subsResult.deletedNames.length > 0) {
                const allCols = $.read(COLLECTIONS_KEY) || [];
                let colsChanged = false;
                for (const col of allCols) {
                    if (Array.isArray(col.subscriptions)) {
                        const next = col.subscriptions.filter(
                            (name) => !subsResult.deletedNames.includes(name),
                        );
                        if (next.length !== col.subscriptions.length) {
                            col.subscriptions = next;
                            colsChanged = true;
                        }
                    }
                }
                if (colsChanged) $.write(allCols, COLLECTIONS_KEY);
            }
            $.write(subsResult.list, SUBS_KEY);
        }
        disabledNames.push(...subsResult.disabledNames);
        deletedNames.push(...subsResult.deletedNames);

        // 组合订阅
        const colsResult = processExpiryList($.read(COLLECTIONS_KEY), today);
        if (colsResult.changed) {
            $.write(colsResult.list, COLLECTIONS_KEY);
        }
        disabledNames.push(...colsResult.disabledNames);
        deletedNames.push(...colsResult.deletedNames);

        // 远程配置
        const artifactsResult = processExpiryList(
            $.read(ARTIFACTS_KEY),
            today,
        );
        if (artifactsResult.changed) {
            $.write(artifactsResult.list, ARTIFACTS_KEY);
        }
        disabledNames.push(...artifactsResult.disabledNames);
        deletedNames.push(...artifactsResult.deletedNames);

        // 文件
        const filesResult = processExpiryList($.read(FILES_KEY), today);
        if (filesResult.changed) {
            $.write(filesResult.list, FILES_KEY);
        }
        disabledNames.push(...filesResult.disabledNames);
        deletedNames.push(...filesResult.deletedNames);
    } catch (e) {
        $.error(`[到期清理] 执行失败: ${e.message ?? e}`);
    }

    const disabledCount = disabledNames.length;
    const deletedCount = deletedNames.length;
    if (disabledCount > 0 || deletedCount > 0) {
        $.notify(
            '🌍 Sub-Store 到期自动处理',
            disabledCount > 0 ? `⏸ ${disabledCount} 个订阅已到期停用` : undefined,
            deletedCount > 0 ? `🗑 ${deletedCount} 个项目已到期删除` : undefined,
        );
    }

    return {
        disabledCount,
        deletedCount,
        disabledNames,
        deletedNames,
        today,
    };
}
