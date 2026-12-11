import $ from '@/core/app';
import { ARTIFACTS_KEY } from '@/constants';
import { RequestInvalidError } from '@/restful/errors';
import { findByName } from '@/utils/database';
import { validateCron } from '@/utils/cron-parser';

const artifactCronJobs = new Map();
const runningArtifactCronNames = new Set();
let syncArtifactByName;

function getArtifactCron(artifact) {
    const cron = artifact?.cron == null ? '' : `${artifact.cron}`.trim();
    return cron;
}

function hasArtifactCron(artifact) {
    return getArtifactCron(artifact).length > 0;
}

function getArtifactDisplayName(artifact) {
    const displayName = artifact?.displayName ?? artifact?.['display-name'];
    return displayName == null ? '' : `${displayName}`.trim();
}

function formatArtifactLogName(artifact) {
    if (!artifact || typeof artifact !== 'object') return `${artifact}`;

    const name = artifact.name == null ? '' : `${artifact.name}`;
    const displayName = getArtifactDisplayName(artifact);
    if (!displayName || displayName === name) return name;

    return `${name} (${displayName})`;
}

function shouldSyncArtifactInGlobalCron(artifact) {
    return !hasArtifactSchedule(artifact);
}

function getArtifactIntervalMinutes(artifact) {
    const interval = Number(artifact?.syncInterval);
    if (!Number.isFinite(interval) || interval <= 0) return 0;
    return interval;
}

function hasArtifactSchedule(artifact) {
    return hasArtifactCron(artifact) || getArtifactIntervalMinutes(artifact) > 0;
}

// 校验并规范化任务的定时设置（独立 cron / 间隔分钟数 + 下次执行时间）。
// 间隔变化或首次设置时，nextRunAt 重置为「现在 + 间隔」；间隔未变则保留原计划。
function normalizeArtifactSchedule(artifact, oldArtifact) {
    if (!artifact || typeof artifact !== 'object') return artifact;

    normalizeArtifactCron(artifact);

    const raw = artifact.syncInterval;
    if (raw == null || raw === '') {
        delete artifact.syncInterval;
        delete artifact.nextRunAt;
        return artifact;
    }
    const interval = Number(raw);
    if (!Number.isFinite(interval) || interval <= 0) {
        throw new RequestInvalidError(
            'INVALID_ARTIFACT_SCHEDULE',
            `Artifact sync interval ${raw} is invalid.`,
        );
    }

    const oldInterval = getArtifactIntervalMinutes(oldArtifact);
    const oldNextRunAt = Number(oldArtifact?.nextRunAt) || 0;
    artifact.syncInterval = interval;
    if (oldInterval === interval && oldNextRunAt > 0) {
        artifact.nextRunAt = oldNextRunAt;
    } else {
        artifact.nextRunAt = new Date().getTime() + interval * 60 * 1000;
    }
    return artifact;
}

// 执行后重新武装间隔任务的下次执行时间（成功失败都武装，避免热循环）
function armArtifactInterval(name, intervalMinutes, now = Date.now()) {
    const allArtifacts = $.read(ARTIFACTS_KEY);
    const current = findByName(allArtifacts, name);
    if (!current) return null;
    current.nextRunAt = now + intervalMinutes * 60 * 1000;
    $.write(allArtifacts, ARTIFACTS_KEY);
    return current;
}

function validateArtifactCron(cron) {
    if (!cron || (!$.env.isNode && !$.env.isWorker)) return;

    try {
        if ($.env.isWorker) {
            validateCron(cron);
            return;
        }
        const { CronTime } = eval(`require("cron")`);
        new CronTime(cron);
    } catch (e) {
        throw new RequestInvalidError(
            'INVALID_ARTIFACT_CRON',
            `Artifact cron ${cron} is invalid.`,
            `Reason: ${e.message ?? e}`,
        );
    }
}

function normalizeArtifactCron(artifact) {
    if (!artifact || typeof artifact !== 'object') return artifact;

    const cron = getArtifactCron(artifact);
    if (!cron) {
        delete artifact.cron;
        return artifact;
    }

    validateArtifactCron(cron);
    artifact.cron = cron;
    return artifact;
}

function stopArtifactCronJobs() {
    artifactCronJobs.forEach((job) => job.stop());
    artifactCronJobs.clear();
}

async function runArtifactCron(name, logName, cron) {
    if (runningArtifactCronNames.has(name)) {
        $.info(
            `[ARTIFACT CRON] ${logName} ${cron} skipped: previous run is still running`,
        );
        return;
    }

    runningArtifactCronNames.add(name);
    try {
        $.info(`[ARTIFACT CRON] ${logName} ${cron} started`);
        await syncArtifactByName(name);
        $.info(`[ARTIFACT CRON] ${logName} ${cron} finished`);
    } catch (e) {
        $.error(
            `[ARTIFACT CRON] ${logName} ${cron} error: ${e.message ?? e}`,
        );
    } finally {
        runningArtifactCronNames.delete(name);
    }
}

function scheduleArtifactCron(artifact) {
    const cron = getArtifactCron(artifact);
    const name = artifact.name;
    const logName = formatArtifactLogName(artifact);
    const { CronJob } = eval(`require("cron")`);

    try {
        const job = new CronJob(
            cron,
            async function () {
                await runArtifactCron(name, logName, cron);
            },
            null,
            true,
        );
        artifactCronJobs.set(name, job);
        $.info(`[ARTIFACT CRON] ${logName} ${cron} scheduled`);
    } catch (e) {
        $.error(
            `[ARTIFACT CRON] ${logName} ${cron} schedule error: ${
                e.message ?? e
            }`,
        );
    }
}

function refreshArtifactCronJobs() {
    if (!$.env.isNode || !syncArtifactByName) return;

    stopArtifactCronJobs();

    const storedArtifacts = $.read(ARTIFACTS_KEY);
    const artifacts = Array.isArray(storedArtifacts) ? storedArtifacts : [];
    artifacts
        .filter((artifact) => artifact.sync && artifact.source)
        .filter(hasArtifactCron)
        .forEach(scheduleArtifactCron);
}

function startArtifactCronJobs(handler) {
    if (!$.env.isNode) return;

    syncArtifactByName = handler;
    refreshArtifactCronJobs();
}

export {
    armArtifactInterval,
    formatArtifactLogName,
    getArtifactDisplayName,
    getArtifactCron,
    getArtifactIntervalMinutes,
    hasArtifactCron,
    hasArtifactSchedule,
    normalizeArtifactCron,
    normalizeArtifactSchedule,
    refreshArtifactCronJobs,
    runArtifactCron,
    shouldSyncArtifactInGlobalCron,
    startArtifactCronJobs,
    stopArtifactCronJobs,
    validateArtifactCron,
};
