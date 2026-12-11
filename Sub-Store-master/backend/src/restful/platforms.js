import $ from '@/core/app';
import { PLATFORMS_KEY } from '@/constants';
import { failed, success } from '@/restful/response';
import {
    InternalServerError,
    RequestInvalidError,
    ResourceNotFoundError,
} from '@/restful/errors';
import { deleteByName, findByName, updateByName } from '@/utils/database';
import { ARTIFACTS_KEY } from '@/constants';
import S3Sync, { normalizeS3Endpoint } from '@/utils/s3';

// 平台 ID：支持中文 / 英文 / 数字（另含下划线、中划线、点号，方便命名）
const PLATFORM_ID_PATTERN = /^[a-zA-Z0-9._\u4e00-\u9fa5-]+$/;
const PLATFORM_TYPES = ['gist', 's3'];
const GIST_SYNC_PLATFORMS = ['github', 'gitlab'];
export const DEFAULT_GIST_REPOSITORY = 'Sub-Store Artifacts Repository';

function getAllPlatforms() {
    const platforms = $.read(PLATFORMS_KEY);
    return Array.isArray(platforms) ? platforms : [];
}

function getPlatformById(id) {
    // platforms 表以 id 为主键（不同于 subs/artifacts 的 name 字段）
    return findByName(getAllPlatforms(), id, 'id');
}

export function resolveArtifactPlatform(artifact) {
    const platformId = `${artifact?.platformId ?? ''}`.trim();
    if (!platformId) return undefined;
    return getPlatformById(platformId);
}

function validatePlatformId(id) {
    return `${id ?? ''}`.trim().length > 0 && PLATFORM_ID_PATTERN.test(id);
}

function normalizeGistConfig(input = {}) {
    const config = {
        gistToken: `${input.gistToken ?? ''}`.trim(),
        syncPlatform: GIST_SYNC_PLATFORMS.includes(input.syncPlatform)
            ? input.syncPlatform
            : 'github',
        gistRepository:
            `${input.gistRepository ?? ''}`.trim() || DEFAULT_GIST_REPOSITORY,
    };
    if (!config.gistToken) {
        throw new RequestInvalidError(
            'INVALID_PLATFORM_CONFIG',
            'Gist 平台必须填写 Token。',
        );
    }
    return config;
}

function normalizeS3Config(input = {}) {
    const s3Input = input.s3 || {};
    const config = {
        endpoint: normalizeS3Endpoint(s3Input.endpoint),
        region: `${s3Input.region ?? ''}`.trim() || 'auto',
        bucket: `${s3Input.bucket ?? ''}`.trim(),
        accessKeyId: `${s3Input.accessKeyId ?? ''}`.trim(),
        secretAccessKey: `${s3Input.secretAccessKey ?? ''}`,
        pathStyle: s3Input.pathStyle !== false,
        publicBaseUrl: `${s3Input.publicBaseUrl ?? ''}`
            .trim()
            .replace(/\/+$/, ''),
    };
    const missing = [];
    if (!config.endpoint) missing.push('endpoint');
    if (!config.bucket) missing.push('bucket');
    if (!config.accessKeyId) missing.push('accessKeyId');
    if (!config.secretAccessKey) missing.push('secretAccessKey');
    if (missing.length > 0) {
        throw new RequestInvalidError(
            'INVALID_PLATFORM_CONFIG',
            `S3 平台缺少配置: ${missing.join(', ')}`,
        );
    }
    try {
        new S3Sync(config);
    } catch (e) {
        throw new RequestInvalidError(
            'INVALID_PLATFORM_CONFIG',
            `S3 平台配置无效: ${e.message ?? e}`,
        );
    }
    return { s3: config };
}

function normalizePlatform(input, { partial = false, oldPlatform } = {}) {
    const platform = partial && oldPlatform ? { ...oldPlatform } : {};
    const label = `${input.label ?? ''}`.trim();
    if (label) platform.label = label;
    else if (!partial) platform.label = '';

    if (input.type != null || !partial) {
        const type = `${input.type ?? ''}`.trim();
        if (!PLATFORM_TYPES.includes(type)) {
            throw new RequestInvalidError(
                'INVALID_PLATFORM_TYPE',
                `平台类型必须是 ${PLATFORM_TYPES.join(' / ')}，当前: ${type}`,
            );
        }
        platform.type = type;
    }

    const merged = partial && oldPlatform ? { ...oldPlatform, ...platform } : platform;
    if (merged.type === 'gist') {
        Object.assign(
            merged,
            normalizeGistConfig(partial ? { ...oldPlatform, ...input } : input),
        );
        delete merged.s3;
    } else {
        const { s3 } = normalizeS3Config(
            partial ? { ...oldPlatform, ...input } : input,
        );
        merged.s3 = s3;
        delete merged.gistToken;
        delete merged.syncPlatform;
        delete merged.gistRepository;
    }
    return merged;
}

export default function register($app) {
    if (!$.read(PLATFORMS_KEY)) $.write([], PLATFORMS_KEY);

    $app.route('/api/platforms')
        .get(getAllPlatformsHandler)
        .post(createPlatform);

    $app.route('/api/platform/:id')
        .get(getPlatform)
        .patch(updatePlatform)
        .delete(deletePlatform);
}

function getAllPlatformsHandler(_, res) {
    success(res, getAllPlatforms());
}

function getPlatform(req, res) {
    const platform = getPlatformById(req.params.id);
    if (platform) {
        success(res, platform);
    } else {
        failed(
            res,
            new ResourceNotFoundError(
                'RESOURCE_NOT_FOUND',
                `Platform ${req.params.id} does not exist!`,
            ),
            404,
        );
    }
}

function createPlatform(req, res) {
    try {
        const input = req.body || {};
        const id = `${input.id ?? ''}`.trim();
        if (!validatePlatformId(id)) {
            throw new RequestInvalidError(
                'INVALID_PLATFORM_ID',
                `平台 ID ${id} 无效，仅支持中文、英文、数字及 . _ -`,
            );
        }
        const platform = normalizePlatform(input);
        const allPlatforms = getAllPlatforms();
        if (getPlatformById(id)) {
            throw new RequestInvalidError(
                'DUPLICATE_KEY',
                `Platform ${id} already exists.`,
            );
        }
        const now = new Date().getTime();
        allPlatforms.push({ id, ...platform, createdAt: now, updatedAt: now });
        $.write(allPlatforms, PLATFORMS_KEY);
        $.info(`正在创建同步平台：${id}`);
        success(res, { id, ...platform, createdAt: now, updatedAt: now }, 201);
    } catch (error) {
        failed(res, error);
    }
}

function updatePlatform(req, res) {
    try {
        const oldId = req.params.id;
        const allPlatforms = getAllPlatforms();
        const oldPlatform = findByName(allPlatforms, oldId, 'id');
        if (!oldPlatform) {
            failed(
                res,
                new ResourceNotFoundError(
                    'RESOURCE_NOT_FOUND',
                    `Platform ${oldId} does not exist!`,
                ),
                404,
            );
            return;
        }
        const input = req.body || {};
        const newId = `${input.id ?? ''}`.trim() || oldId;
        if (!validatePlatformId(newId)) {
            throw new RequestInvalidError(
                'INVALID_PLATFORM_ID',
                `平台 ID ${newId} 无效，仅支持中文、英文、数字及 . _ -`,
            );
        }
        if (newId !== oldId && getPlatformById(newId)) {
            throw new RequestInvalidError(
                'DUPLICATE_KEY',
                `Platform ${newId} already exists.`,
            );
        }
        const platform = normalizePlatform(input, {
            partial: true,
            oldPlatform,
        });
        const now = new Date().getTime();
        const renamed = newId !== oldId;
        const newPlatform = {
            ...platform,
            id: newId,
            createdAt: oldPlatform.createdAt ?? now,
            updatedAt: now,
        };
        updateByName(allPlatforms, oldId, newPlatform, 'id');

        // 平台改名后自动重指向引用它的任务
        let repointed = 0;
        if (renamed) {
            const allArtifacts = $.read(ARTIFACTS_KEY);
            if (Array.isArray(allArtifacts)) {
                allArtifacts.forEach((artifact) => {
                    if (artifact?.platformId === oldId) {
                        artifact.platformId = newId;
                        repointed++;
                    }
                });
                $.write(allArtifacts, ARTIFACTS_KEY);
            }
        }

        $.write(allPlatforms, PLATFORMS_KEY);
        $.info(
            `正在更新同步平台：${oldId}${renamed ? ` → ${newId}` : ''}${
                renamed ? `, 重指向 ${repointed} 个任务` : ''
            }`,
        );
        success(res, { platform: newPlatform, renamed, repointed });
    } catch (error) {
        failed(res, error);
    }
}

function deletePlatform(req, res) {
    try {
        const { id } = req.params;
        const allPlatforms = getAllPlatforms();
        const platform = findByName(allPlatforms, id, 'id');
        if (!platform) {
            failed(
                res,
                new ResourceNotFoundError(
                    'RESOURCE_NOT_FOUND',
                    `Platform ${id} does not exist!`,
                ),
                404,
            );
            return;
        }
        const allArtifacts = $.read(ARTIFACTS_KEY);
        const referenced = Array.isArray(allArtifacts)
            ? allArtifacts.filter((a) => a?.platformId === id).length
            : 0;
        $.info(`正在删除同步平台：${id}（被 ${referenced} 个任务引用）`);
        deleteByName(allPlatforms, id, 'id');
        $.write(allPlatforms, PLATFORMS_KEY);
        success(res, { referenced });
    } catch (error) {
        failed(
            res,
            error instanceof RequestInvalidError
                ? error
                : new InternalServerError(
                      'FAILED_TO_DELETE_PLATFORM',
                      `Failed to delete platform ${req.params.id}`,
                      `Reason: ${error?.message ?? error}`,
                  ),
        );
    }
}
