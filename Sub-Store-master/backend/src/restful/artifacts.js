import $ from '@/core/app';

import {
    ARTIFACT_REPOSITORY_KEY,
    ARTIFACTS_KEY,
    SETTINGS_KEY,
} from '@/constants';
import {
    deleteByName,
    findByName,
    insertByPosition,
    updateByName,
} from '@/utils/database';
import { getCreateItemPosition } from '@/utils/create-item-position';
import { failed, success } from '@/restful/response';
import {
    InternalServerError,
    RequestInvalidError,
    ResourceNotFoundError,
} from '@/restful/errors';
import Gist from '@/utils/gist';
import { archiveArtifact } from '@/utils/archive';
import {
    armArtifactInterval,
    normalizeArtifactCron,
    normalizeArtifactSchedule,
    refreshArtifactCronJobs,
} from '@/utils/artifact-cron';
import { normalizeAgePublicKeyConfig } from '@/utils/age';
import {
    buildS3ObjectKey,
    createS3SyncFromPlatform,
} from '@/utils/s3';
import { resolveArtifactPlatform } from '@/restful/platforms';

const ARTIFACT_GIST_PLACEHOLDER_FILENAME = '.sub-store-placeholder';
const ARTIFACT_GIST_PLACEHOLDER_CONTENT = [
    'Sub-Store placeholder',
    'This file keeps the Gist alive when all sync configuration files are deleted.',
].join('\n');
const DEFAULT_ARTIFACT_SYNC_BATCH_SIZE = 10;

function normalizeArtifactSyncBatchSize(value) {
    const batchSize = Math.floor(Number(value));

    if (!isFinite(batchSize) || batchSize <= 0) {
        return DEFAULT_ARTIFACT_SYNC_BATCH_SIZE;
    }

    return batchSize;
}

export default function register($app) {
    // Initialization
    if (!Array.isArray($.read(ARTIFACTS_KEY))) $.write([], ARTIFACTS_KEY);

    // RESTful APIs
    $app.get('/api/artifacts/restore', restoreArtifacts);

    $app.route('/api/artifacts')
        .get(getAllArtifacts)
        .post(createArtifact)
        .put(replaceArtifact);

    $app.route('/api/artifact/:name')
        .get(getArtifact)
        .patch(updateArtifact)
        .delete(deleteArtifact);
}

async function restoreArtifacts(_, res) {
    $.info('开始恢复远程配置...');
    try {
        const { gistToken, syncPlatform } = $.read(SETTINGS_KEY) || {};
        if (!gistToken) {
            return Promise.reject('未设置 GitHub Token！');
        }
        const manager = new Gist({
            token: gistToken,
            key: ARTIFACT_REPOSITORY_KEY,
            syncPlatform,
        });

        try {
            const gist = await manager.locate();
            if (!gist?.files) {
                throw new Error(`找不到 Sub-Store Gist 文件列表`);
            }
            const allArtifacts = $.read(ARTIFACTS_KEY);
            const failed = [];
            Object.keys(gist.files).map((key) => {
                const filename = gist.files[key]?.filename;
                if (filename) {
                    if (isArtifactGistPlaceholder(filename)) {
                        $.info(`忽略 Gist 占位文件: ${filename}`);
                        return;
                    }
                    if (encodeURIComponent(filename) !== filename) {
                        $.error(`文件名 ${filename} 未编码 不保存`);
                        failed.push(filename);
                    } else {
                        const artifact = findByName(allArtifacts, filename);
                        if (artifact) {
                            updateByName(allArtifacts, filename, {
                                ...artifact,
                                url: gist.files[key]?.raw_url.replace(
                                    /\/raw\/[^/]*\/(.*)/,
                                    '/raw/$1',
                                ),
                            });
                        } else {
                            allArtifacts.push({
                                name: `${filename}`,
                                url: gist.files[key]?.raw_url.replace(
                                    /\/raw\/[^/]*\/(.*)/,
                                    '/raw/$1',
                                ),
                            });
                        }
                    }
                }
            });
            $.write(allArtifacts, ARTIFACTS_KEY);
            refreshArtifactCronJobs();
        } catch (err) {
            $.error(`查找 Sub-Store Gist 时发生错误: ${err.message ?? err}`);
            throw err;
        }
        success(res);
    } catch (e) {
        $.error(`恢复远程配置失败，原因：${e.message ?? e}`);
        failed(
            res,
            new InternalServerError(
                `FAILED_TO_RESTORE_ARTIFACTS`,
                `Failed to restore artifacts`,
                `Reason: ${e.message ?? e}`,
            ),
        );
    }
}

function getAllArtifacts(req, res) {
    const allArtifacts = $.read(ARTIFACTS_KEY);
    success(res, allArtifacts);
}

function replaceArtifact(req, res) {
    try {
        const allArtifacts = req.body;
        allArtifacts.forEach(normalizeAgePublicKeyConfig);
        allArtifacts.forEach(normalizeArtifactCron);
        allArtifacts.forEach((artifact) => {
            normalizeArtifactPlatformFields(artifact);
            normalizeArtifactSchedule(artifact);
        });
        $.write(allArtifacts, ARTIFACTS_KEY);
        refreshArtifactCronJobs();
        success(res);
    } catch (error) {
        failed(res, error);
    }
}

async function getArtifact(req, res) {
    let { name } = req.params;
    const allArtifacts = $.read(ARTIFACTS_KEY);
    const artifact = findByName(allArtifacts, name);

    if (artifact) {
        success(res, artifact);
    } else {
        failed(
            res,
            new ResourceNotFoundError(
                'RESOURCE_NOT_FOUND',
                `Artifact ${name} does not exist!`,
            ),
            404,
        );
    }
}

function createArtifact(req, res) {
    try {
        const artifact = createArtifactItem(req.body);
        success(res, artifact, 201);
    } catch (error) {
        failed(res, error);
    }
}

async function updateArtifact(req, res) {
    let artifact = req.body;
    const allArtifacts = $.read(ARTIFACTS_KEY);
    let oldName = req.params.name;
    const oldArtifact = findByName(allArtifacts, oldName);
    if (oldArtifact) {
        if (!artifact.name) artifact.name = oldArtifact.name;
        $.info(`正在更新远程配置：${oldArtifact.name}`);
        const newArtifact = {
            ...oldArtifact,
            ...artifact,
        };
        normalizeAgePublicKeyConfig(newArtifact);
        if (!validateArtifactName(newArtifact.name)) {
            failed(
                res,
                new RequestInvalidError(
                    'INVALID_ARTIFACT_NAME',
                    `Artifact name ${newArtifact.name} is invalid.`,
                ),
            );
            return;
        }
        if (
            !validateArtifactPlatformReference(newArtifact) ||
            !validateArtifactSyncPath(newArtifact)
        ) {
            failed(
                res,
                new RequestInvalidError(
                    'INVALID_ARTIFACT_PLATFORM',
                    `Artifact platform ${newArtifact.platformId} does not exist.`,
                ),
            );
            return;
        }
        if (newArtifact.name !== oldName && findByName(allArtifacts, newArtifact.name)) {
            failed(
                res,
                new RequestInvalidError(
                    'DUPLICATE_KEY',
                    `Artifact ${newArtifact.name} already exists.`,
                ),
            );
            return;
        }
        try {
            normalizeArtifactSchedule(newArtifact, oldArtifact);
        } catch (error) {
            failed(res, error);
            return;
        }
        updateByName(allArtifacts, oldName, newArtifact);
        $.write(allArtifacts, ARTIFACTS_KEY);
        refreshArtifactCronJobs();

        // 改名后清理旧远端文件（按旧名称/旧路径/旧平台）
        let renameRemote = { attempted: false, status: 'not_attempted' };
        if (newArtifact.name !== oldName) {
            $.info(
                `远程配置已改名：${oldName} → ${newArtifact.name}，清理旧远端文件`,
            );
            renameRemote = await deleteArtifactRemoteFile({
                ...oldArtifact,
                name: oldName,
            });
        }
        success(res, { ...newArtifact, renameRemote });
    } else {
        failed(
            res,
            new ResourceNotFoundError(
                'RESOURCE_NOT_FOUND',
                `Artifact ${oldName} does not exist!`,
            ),
            404,
        );
    }
}

async function deleteArtifact(req, res) {
    try {
        let { name } = req.params;
        $.info(`正在删除远程配置：${name}`);
        if (shouldArchiveDeletion(req.query.mode)) {
            archiveArtifact(name);
        }
        const result = await deleteArtifactItem(name);
        success(res, result);
    } catch (err) {
        $.error(`无法删除远程配置：${req.params.name}，原因：${err}`);
        failed(
            res,
            err instanceof InternalServerError ||
                err instanceof RequestInvalidError ||
                err instanceof ResourceNotFoundError
                ? err
                : new InternalServerError(
                      `FAILED_TO_DELETE_ARTIFACT`,
                      `Failed to delete artifact ${req.params.name}`,
                      `Reason: ${err}`,
                  ),
        );
    }
}

function validateArtifactName(name) {
    return (
        // 支持中文，便于同步目标保存为中文文件名
        /^[a-zA-Z0-9._\u4e00-\u9fa5-]+$/.test(name) &&
        !isArtifactGistPlaceholder(name)
    );
}

function createArtifactItem(artifact) {
    normalizeAgePublicKeyConfig(artifact);
    if (!validateArtifactName(artifact.name)) {
        throw new RequestInvalidError(
            'INVALID_ARTIFACT_NAME',
            `Artifact name ${artifact.name} is invalid.`,
        );
    }
    if (
        !validateArtifactPlatformReference(artifact) ||
        !validateArtifactSyncPath(artifact)
    ) {
        throw new RequestInvalidError(
            'INVALID_ARTIFACT_PLATFORM',
            `Artifact platform ${artifact.platformId} does not exist.`,
        );
    }

    $.info(`正在创建远程配置：${artifact.name}`);
    normalizeArtifactSchedule(artifact);
    const allArtifacts = $.read(ARTIFACTS_KEY);
    if (findByName(allArtifacts, artifact.name)) {
        throw new RequestInvalidError(
            'DUPLICATE_KEY',
            `Artifact ${artifact.name} already exists.`,
        );
    }
    insertByPosition(allArtifacts, artifact, getCreateItemPosition());
    $.write(allArtifacts, ARTIFACTS_KEY);
    refreshArtifactCronJobs();
    return artifact;
}

function validateArtifactPlatformReference(artifact) {
    const platformId = `${artifact?.platformId ?? ''}`.trim();
    if (!platformId) {
        delete artifact.platformId;
        return true;
    }
    artifact.platformId = platformId;
    return Boolean(resolveArtifactPlatform(artifact));
}

function validateArtifactSyncPath(artifact) {
    const syncPath = `${artifact?.syncPath ?? ''}`
        .trim()
        .replace(/^\/+|\/+$/g, '');
    if (syncPath) artifact.syncPath = syncPath;
    else delete artifact.syncPath;
    return true;
}

function normalizeArtifactPlatformFields(artifact) {
    validateArtifactPlatformReference(artifact);
    validateArtifactSyncPath(artifact);
}

function hasArtifactRemoteFile(artifact) {
    return Boolean(
        artifact?.url || (artifact?.updated && artifact?.upload !== false),
    );
}

function platformToGistConfig(platform) {
    return {
        gistToken: platform.gistToken,
        syncPlatform: platform.syncPlatform || 'github',
        key: platform.gistRepository || ARTIFACT_REPOSITORY_KEY,
    };
}

// 删除任务的远端文件：S3 平台删对象，Gist 平台删文件（带占位保护），未指定平台走全局设置
async function deleteArtifactRemoteFile(artifact) {
    const name = artifact?.name;
    const remote = { attempted: false, status: 'not_attempted' };
    if (!hasArtifactRemoteFile(artifact)) return remote;
    const platform = resolveArtifactPlatform(artifact);
    remote.attempted = true;
    if (platform?.type === 's3') {
        try {
            const s3 = createS3SyncFromPlatform(platform);
            const key = buildS3ObjectKey({
                syncPath: artifact.syncPath,
                name,
            });
            await s3.deleteObject(key);
            remote.status = 'deleted';
        } catch (error) {
            remote.status = 'failed';
            remote.message = `${error.message ?? error}`;
            $.error(`删除 S3 对象 ${name} 失败: ${error?.message ?? error}`);
        }
        return remote;
    }
    try {
        const files = {};
        const encoded = encodeURIComponent(name);
        files[encoded] = { content: '' };
        if (encoded !== name) {
            files[name] = { content: '' };
        }
        const resp = await syncToGist(
            files,
            {},
            platform ? platformToGistConfig(platform) : undefined,
        );
        const fallback = resp.subStoreUploadMeta?.emptyFileFallback;
        remote.status =
            fallback?.status === 'created' || fallback?.status === 'retained'
                ? 'placeholder_retained'
                : 'deleted';
        if (fallback?.filename) {
            remote.placeholderFilename = fallback.filename;
        }
    } catch (error) {
        remote.status = 'failed';
        remote.message = `${error.message ?? error}`;
        $.error(`Function syncToGist: ${name} : ${error}`);
    }
    return remote;
}

async function deleteArtifactItem(name) {
    const allArtifacts = $.read(ARTIFACTS_KEY);
    const artifact = findByName(allArtifacts, name);
    if (!artifact) {
        throw new ResourceNotFoundError(
            'RESOURCE_NOT_FOUND',
            `Artifact ${name} does not exist!`,
        );
    }
    const remote = await deleteArtifactRemoteFile(artifact);
    deleteByName(allArtifacts, name);
    $.write(allArtifacts, ARTIFACTS_KEY);
    refreshArtifactCronJobs();
    return {
        artifact,
        remote,
    };
}

function shouldArchiveDeletion(mode) {
    if (mode == null || mode === '' || mode === 'permanent') {
        return false;
    }
    if (mode === 'archive') {
        return true;
    }
    throw new RequestInvalidError(
        'INVALID_DELETE_MODE',
        `Unsupported delete mode: ${mode}`,
    );
}

function isArtifactGistPlaceholder(name) {
    return name === ARTIFACT_GIST_PLACEHOLDER_FILENAME;
}

function getArtifactGistEmptyFileFallback() {
    return {
        filename: ARTIFACT_GIST_PLACEHOLDER_FILENAME,
        content: ARTIFACT_GIST_PLACEHOLDER_CONTENT,
    };
}

async function syncToGist(files, options = {}, platformConfig) {
    let gistToken;
    let syncPlatform;
    let repositoryKey = ARTIFACT_REPOSITORY_KEY;
    if (platformConfig?.gistToken) {
        gistToken = platformConfig.gistToken;
        syncPlatform = platformConfig.syncPlatform || 'github';
        repositoryKey = platformConfig.key || repositoryKey;
    } else {
        const settings = $.read(SETTINGS_KEY) || {};
        gistToken = settings.gistToken;
        syncPlatform = settings.syncPlatform;
    }
    if (!gistToken) {
        return Promise.reject('未设置 Gist Token！');
    }
    const uploadSummary = summarizeGistUploadFiles(files);
    $.info(
        `准备同步 Gist: 文件数 ${uploadSummary.count}, 总大小 ${formatBytes(
            uploadSummary.totalBytes,
        )}, 最大文件 ${
            uploadSummary.largestFilename || '-'
        } (${formatBytes(uploadSummary.largestBytes)})`,
    );
    const manager = new Gist({
        token: gistToken,
        key: repositoryKey,
        syncPlatform,
    });
    let res;
    try {
        res = await manager.upload(files, {
            ...options,
            emptyFileFallback:
                options.emptyFileFallback ?? getArtifactGistEmptyFileFallback(),
        });
    } catch (error) {
        $.error(
            `同步 Gist 请求失败: 文件数 ${uploadSummary.count}, 总大小 ${formatBytes(
                uploadSummary.totalBytes,
            )}, 最大文件 ${
                uploadSummary.largestFilename || '-'
            } (${formatBytes(uploadSummary.largestBytes)}), 原因: ${
                error.message ?? error
            }`,
        );
        throw error;
    }
    let body = {};
    try {
        body = JSON.parse(res.body);
        // eslint-disable-next-line no-empty
    } catch (e) {}

    // 平台级 Gist 不改写全局仓库状态
    if (platformConfig?.gistToken) return res;

    const url = body?.html_url ?? body?.web_url;
    const settings = $.read(SETTINGS_KEY) || {};
    if (url) {
        $.log(`同步 Gist 后, 找到 Sub-Store Gist: ${url}`);
        settings.artifactStore = url;
        settings.artifactStoreStatus = 'VALID';
    } else {
        $.error(`同步 Gist 后, 找不到 Sub-Store Gist`);
        settings.artifactStoreStatus = 'NOT FOUND';
    }
    $.write(settings, SETTINGS_KEY);
    return res;
}

function summarizeGistUploadFiles(files) {
    return Object.entries(files || {}).reduce(
        (summary, [filename, file]) => {
            const content = file?.content;
            if (typeof content !== 'string') return summary;
            const bytes = stringByteLength(content);
            summary.count++;
            summary.totalBytes += bytes;
            if (bytes > summary.largestBytes) {
                summary.largestBytes = bytes;
                summary.largestFilename = filename;
            }
            return summary;
        },
        {
            count: 0,
            totalBytes: 0,
            largestBytes: 0,
            largestFilename: '',
        },
    );
}

function stringByteLength(value) {
    if (typeof TextEncoder !== 'undefined') {
        return new TextEncoder().encode(value).length;
    }
    return unescape(encodeURIComponent(value)).length;
}

function formatBytes(size) {
    if (size < 1024) return `${size} B`;
    if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
    return `${(size / 1024 / 1024).toFixed(1)} MB`;
}

export { syncToGist, normalizeArtifactSyncBatchSize };
export { createArtifactItem, deleteArtifactItem };
export {
    deleteArtifactRemoteFile,
    hasArtifactRemoteFile,
    platformToGistConfig,
};
