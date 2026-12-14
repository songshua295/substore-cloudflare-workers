import $ from '@/core/app';
import { ARTIFACTS_KEY } from '@/constants';
import {
    syncArtifacts,
    produceArtifact,
    syncArtifactItem,
} from '@/restful/sync';
import { gistBackupAction } from '@/restful/miscs';
import { getArtifactCron, getArtifactIntervalMinutes, formatArtifactLogName, armArtifactInterval } from '@/utils/artifact-cron';
import { cronMatches } from '@/utils/cron-parser';
import { downloadFileBuffer } from '@/utils/download';
import { applyExpiryActions } from '@/utils/expiry';
import { getWorkerConfig } from '@/worker/config';

async function runCronTask(label, fn) {
    try {
        $.info(`${label} started`);
        await fn();
        $.info(`${label} finished`);
    } catch (e) {
        $.error(`${label} error: ${e.message ?? e}`);
    }
}

async function runMmdbDownload(countryUrl, asnUrl) {
    if (countryUrl) {
        const buf = await downloadFileBuffer(countryUrl);
        const b64 = Buffer.from(buf).toString('base64');
        $.write(b64, '#mmdb-country');
        $.info(
            `[MMDB CRON] country database updated (${Math.round(b64.length / 1024)} KB)`,
        );
    }
    if (asnUrl) {
        const buf = await downloadFileBuffer(asnUrl);
        const b64 = Buffer.from(buf).toString('base64');
        $.write(b64, '#mmdb-asn');
        $.info(
            `[MMDB CRON] asn database updated (${Math.round(b64.length / 1024)} KB)`,
        );
    }
}

// Runs once per minute via a Workers Cron Trigger ("* * * * *").
// All cron expressions are evaluated in UTC.
// 表达式来自 D1 运行时配置 (#worker-config)，可用环境变量覆盖，
// 通过 PATCH /api/worker/config 修改。
export async function runWorkerCron() {
    const now = new Date();
    const config = getWorkerConfig() || {};

    // 到期清理：自动停用/删除到期对象（与前端惰性检查逻辑一致，无到期对象时不产生日志）
    try {
        applyExpiryActions();
    } catch (e) {
        $.error(`[EXPIRY CLEANUP] error: ${e.message ?? e}`);
    }

    const backend_sync_cron = config.syncCron;
    if (backend_sync_cron && cronMatches(backend_sync_cron, now)) {
        await runCronTask(`[SYNC CRON] ${backend_sync_cron}`, () =>
            syncArtifacts({ skipCronArtifacts: true }),
        );
    }

    // 格式: 0 */2 * * *,sub,a;0 */3 * * *,col,b
    const produce_cron = config.produceCron;
    if (produce_cron) {
        for (const item of produce_cron.split(/\s*;\s*/)) {
            if (!item.trim()) continue;
            const [cron, type, name] = item.split(/\s*,\s*/);
            if (!cron || !type || !name) continue;
            if (cronMatches(cron.trim(), now)) {
                await runCronTask(
                    `[PRODUCE CRON] ${type} ${name} ${cron}`,
                    () => produceArtifact({ type, name }),
                );
            }
        }
    }

    const backend_download_cron = config.downloadCron;
    if (backend_download_cron && cronMatches(backend_download_cron, now)) {
        await runCronTask(`[DOWNLOAD CRON] ${backend_download_cron}`, () =>
            gistBackupAction('download'),
        );
    }

    const backend_upload_cron = config.uploadCron;
    if (backend_upload_cron && cronMatches(backend_upload_cron, now)) {
        await runCronTask(`[UPLOAD CRON] ${backend_upload_cron}`, () =>
            gistBackupAction('upload'),
        );
    }

    const mmdb_cron = config.mmdbCron;
    const mmdbCountryUrl = config.mmdbCountryUrl;
    const mmdbAsnUrl = config.mmdbAsnUrl;
    if (mmdb_cron && (mmdbCountryUrl || mmdbAsnUrl) && cronMatches(mmdb_cron, now)) {
        await runCronTask(`[MMDB CRON] ${mmdb_cron}`, () =>
            runMmdbDownload(mmdbCountryUrl, mmdbAsnUrl),
        );
    }

    // per-artifact schedule: 间隔（x天/x小时/x分钟，靠 nextRunAt 到期触发）或独立 cron
    const storedArtifacts = $.read(ARTIFACTS_KEY);
    const artifacts = Array.isArray(storedArtifacts) ? storedArtifacts : [];
    for (const artifact of artifacts) {
        if (!artifact?.sync || !artifact.source) continue;
        const interval = getArtifactIntervalMinutes(artifact);
        if (interval > 0) {
            const nextRunAt = Number(artifact.nextRunAt) || 0;
            if (now.getTime() < nextRunAt) continue;
            await runCronTask(
                `[ARTIFACT INTERVAL] ${formatArtifactLogName(artifact)} every ${interval}m`,
                () => syncArtifactItem(artifact.name),
            );
            // 无论成败都重新武装，避免失败后每分钟重试
            armArtifactInterval(artifact.name, interval, now.getTime());
            continue;
        }
        const cron = getArtifactCron(artifact);
        if (!cron || !cronMatches(cron, now)) continue;
        await runCronTask(
            `[ARTIFACT CRON] ${formatArtifactLogName(artifact)} ${cron}`,
            () => syncArtifactItem(artifact.name),
        );
    }
}
