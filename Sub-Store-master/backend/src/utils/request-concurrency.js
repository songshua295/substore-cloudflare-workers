import { SETTINGS_KEY } from '@/constants';
import $ from '@/core/app';

// workers 环境下一次下载会同时持有多个槽位（订阅下载 + 流量信息 HEAD/GET），
// 前端还会并发轮询其他接口；默认 10 在轻度并发下即会触发排队排队等待，
// 因此提高默认值，把排队兜底留给极端场景
export const DEFAULT_BACKEND_REQUEST_CONCURRENCY = 32;
export const BACKEND_REQUEST_CONCURRENCY_SETTING = 'backendRequestConcurrency';
export const DEFAULT_BACKEND_REQUEST_CONCURRENCY_WAIT_TIME = 0;
export const BACKEND_REQUEST_CONCURRENCY_WAIT_TIME_SETTING =
    'backendRequestConcurrencyWaitTime';

let activeRequestCount = 0;

// 记录每个活跃槽位的获取时间，用于检测泄漏：
// 应用内所有出站请求都有 <60s 的超时，若某槽位持有超过 60s 仍未释放，
// 必然是其所属请求已被运行时取消（如客户端断开），finally 未执行导致泄漏
const activeRequestAcquiredAt = [];

const pendingRequestResolvers = [];

const SLOT_STALE_MS = 60000;

function sweepStaleRequestSlots() {
    const now = Date.now();
    const kept = activeRequestAcquiredAt.filter(
        (t) => now - t < SLOT_STALE_MS,
    ).length;
    if (kept < activeRequestCount) {
        $.error(
            `[Backend Request Concurrency] 检测到 ${
                activeRequestCount - kept
            } 个泄漏槽位，已重置 (active=${activeRequestCount} -> ${kept})`,
        );
        activeRequestCount = kept;
        activeRequestAcquiredAt.length = 0;
        for (let i = 0; i < kept; i++) {
            activeRequestAcquiredAt.push(now);
        }
        // 唤醒所有等待者重新竞争槽位
        while (pendingRequestResolvers.length) {
            resolveNextPendingRequest();
        }
    }
}

function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
}

export function normalizeBackendRequestConcurrency(concurrency) {
    if (
        typeof concurrency === 'undefined' ||
        concurrency === null ||
        (typeof concurrency === 'string' && concurrency.trim() === '')
    ) {
        return DEFAULT_BACKEND_REQUEST_CONCURRENCY;
    }

    const parsed = Number(concurrency);
    if (!Number.isInteger(parsed) || parsed < 1) {
        return DEFAULT_BACKEND_REQUEST_CONCURRENCY;
    }

    return parsed;
}

export function normalizeBackendRequestConcurrencyWaitTime(waitTime) {
    if (
        typeof waitTime === 'undefined' ||
        waitTime === null ||
        (typeof waitTime === 'string' && waitTime.trim() === '')
    ) {
        return DEFAULT_BACKEND_REQUEST_CONCURRENCY_WAIT_TIME;
    }

    const parsed = Number(waitTime);
    if (!Number.isInteger(parsed) || parsed < 0) {
        return DEFAULT_BACKEND_REQUEST_CONCURRENCY_WAIT_TIME;
    }

    return parsed;
}

export function getBackendRequestConcurrency() {
    const settings = $.read(SETTINGS_KEY) || {};
    return normalizeBackendRequestConcurrency(
        settings[BACKEND_REQUEST_CONCURRENCY_SETTING],
    );
}

export function getBackendRequestConcurrencyWaitTime() {
    const settings = $.read(SETTINGS_KEY) || {};
    return normalizeBackendRequestConcurrencyWaitTime(
        settings[BACKEND_REQUEST_CONCURRENCY_WAIT_TIME_SETTING],
    );
}

function formatRequestConcurrencyState(limit, waitTime) {
    return `active=${activeRequestCount}, pending=${pendingRequestResolvers.length}, limit=${limit}, waitTime=${waitTime}ms`;
}

function logRequestConcurrency(message, label, limit, waitTime) {
    $.log(
        `[Backend Request Concurrency] ${message}: ${label} (${formatRequestConcurrencyState(
            limit,
            waitTime,
        )})`,
    );
}

const SLOT_WAIT_TIMEOUT_MS = 30000;

function resolveNextPendingRequest() {
    const nextResolver = pendingRequestResolvers.shift();
    if (nextResolver) nextResolver();
}

async function waitForRequestSlot(label) {
    sweepStaleRequestSlots();
    let limit = getBackendRequestConcurrency();
    let waitTime = getBackendRequestConcurrencyWaitTime();

    while (activeRequestCount >= limit) {
        logRequestConcurrency('queued', label, limit, waitTime);
        const forced =
            (await new Promise((resolve) => {
                // 排队等待期间挂一个 pending timer 作为请求上下文的 I/O 活动，
                // 否则 workerd 会把「无 I/O 的纯 Promise 等待」判定为挂起并取消
                // 请求；被取消请求的槽位永不释放，进而引发泄漏死锁
                const entry = { resolve: null, timer: null };
                entry.resolve = () => {
                    clearTimeout(entry.timer);
                    resolve(false);
                };
                entry.timer = setTimeout(() => {
                    const idx = pendingRequestResolvers.indexOf(entry);
                    if (idx !== -1) pendingRequestResolvers.splice(idx, 1);
                    resolve(true);
                }, SLOT_WAIT_TIMEOUT_MS);
                pendingRequestResolvers.push(entry);
            })) === true;
        sweepStaleRequestSlots();
        limit = getBackendRequestConcurrency();
        waitTime = getBackendRequestConcurrencyWaitTime();
        if (forced) {
            // 排队兜底超时：强制放行（允许瞬时超出并发上限），避免无限等待
            $.error(
                `[Backend Request Concurrency] ${label} 排队超过 ${SLOT_WAIT_TIMEOUT_MS}ms，强制放行 (active=${activeRequestCount})`,
            );
            break;
        }
    }

    activeRequestCount += 1;
    activeRequestAcquiredAt.push(Date.now());
    logRequestConcurrency('acquired', label, limit, waitTime);

    if (waitTime > 0) {
        logRequestConcurrency('waiting before request', label, limit, waitTime);
        await sleep(waitTime);
    }
}

function releaseRequestSlot(label) {
    activeRequestCount = Math.max(0, activeRequestCount - 1);
    activeRequestAcquiredAt.pop();
    logRequestConcurrency(
        'released',
        label,
        getBackendRequestConcurrency(),
        getBackendRequestConcurrencyWaitTime(),
    );
    resolveNextPendingRequest();
}

export async function runBackendRequestTask(task, label = 'request') {
    await waitForRequestSlot(label);

    try {
        return await task();
    } finally {
        releaseRequestSlot(label);
    }
}

export function runBackendRequestTasks(tasks, label = 'request') {
    return Promise.all(tasks.map((task) => runBackendRequestTask(task, label)));
}
