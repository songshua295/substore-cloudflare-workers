import $ from '@/core/app';
import { SETTINGS_KEY, SUBS_KEY } from '@/constants';
import { findByName } from '@/utils/database';
import { parseFlowHeaders } from '@/utils/flow';

// 设置项: 刷新后单个订阅流量额度超过后自动停用
export function isAutoDisableOnFlowExceededEnabled() {
    const settings = $.read(SETTINGS_KEY) || {};
    return settings?.appearanceSetting?.autoDisableOnFlowExceeded === true;
}

export function isFlowExceeded(flow) {
    if (!flow || !Number.isFinite(Number(flow.total))) return false;
    const total = Number(flow.total);
    if (total <= 0) return false;
    const used =
        (Number(flow.usage?.upload) || 0) +
        (Number(flow.usage?.download) || 0);
    return used >= total;
}

// 根据流量信息自动停用/启用单条订阅。
// 因流量超额而停用的订阅会带 flowExceeded 标记，仍允许继续刷新以检测剩余流量。
export function applyFlowQuotaAction(name, flowLike) {
    if (!name || !flowLike) return false;
    if (!isAutoDisableOnFlowExceededEnabled()) return false;

    let flow = flowLike;
    if (typeof flowLike === 'string') {
        if (!/download=/.test(flowLike)) return false;
        try {
            flow = parseFlowHeaders(flowLike);
        } catch (e) {
            return false;
        }
    }
    if (!flow || !Number.isFinite(Number(flow.total))) return false;

    const allSubs = $.read(SUBS_KEY) || [];
    const sub = findByName(allSubs, name);
    if (!sub) return false;

    const exceeded = isFlowExceeded(flow);
    let changed = false;

    if (exceeded) {
        if (sub.status !== 'disabled' || sub.flowExceeded !== true) {
            sub.status = 'disabled';
            sub.flowExceeded = true;
            changed = true;
            $.info(`[流量额度] 订阅 ${name} 已超额, 自动停用`);
        }
    } else if (sub.flowExceeded === true) {
        sub.status = 'enabled';
        delete sub.flowExceeded;
        changed = true;
        $.info(`[流量额度] 订阅 ${name} 仍有剩余流量, 自动启用`);
    }

    if (changed) {
        $.write(allSubs, SUBS_KEY);
    }
    return changed;
}
