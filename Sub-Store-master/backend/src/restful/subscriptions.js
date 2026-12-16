import {
    NetworkError,
    InternalServerError,
    ResourceNotFoundError,
    RequestInvalidError,
} from './errors';
import {
    deleteByName,
    findByName,
    insertByPosition,
    updateByName,
} from '@/utils/database';
import { getCreateItemPosition } from '@/utils/create-item-position';
import {
    SUBS_KEY,
    COLLECTIONS_KEY,
    ARTIFACTS_KEY,
    FILES_KEY,
} from '@/constants';
import {
    getFlowHeaders,
    parseFlowHeaders,
    getRmainingDays,
    parseProfileTitle,
} from '@/utils/flow';
import { applyFlowQuotaAction } from '@/utils/flow-quota';
import { archiveSubscription } from '@/utils/archive';
import { stashSubscriptionToRecycleBin } from '@/utils/recycle';
import { success, failed } from './response';
import $ from '@/core/app';
import { formatDateTime } from '@/utils';
import { maskAgeSecretInUrl, normalizeAgePublicKeyConfig } from '@/utils/age';
import { normalizeEditorLanguageConfig } from '@/utils/editor-language';
import download from '@/utils/download';

if (!Array.isArray($.read(SUBS_KEY))) $.write([], SUBS_KEY);

export default function register($app) {
    $app.get('/api/sub/flow/:name', getFlowInfo);
    $app.get('/api/sub/meta', getSubMeta);

    $app.route('/api/sub/:name')
        .get(getSubscription)
        .patch(updateSubscription)
        .delete(deleteSubscription);

    $app.route('/api/subs')
        .get(getAllSubscriptions)
        .post(createSubscription)
        .put(replaceSubscriptions);
}

// subscriptions API
async function getFlowInfo(req, res) {
    let { name } = req.params;
    let { url } = req.query;
    if (url) {
        $.info(`指定远程订阅 URL: ${maskAgeSecretInUrl(url)}`);
    }
    const allSubs = $.read(SUBS_KEY);
    const sub = findByName(allSubs, name);
    if (!sub) {
        failed(
            res,
            new ResourceNotFoundError(
                'RESOURCE_NOT_FOUND',
                `Subscription ${name} does not exist!`,
            ),
            404,
        );
        return;
    }
    if (req.query.noFlow || sub.noFlow) {
        failed(
            res,
            new RequestInvalidError(
                'NO_FLOW_INFO',
                'N/A',
                `Subscription ${name}: noFlow`,
            ),
            400,
        );
        return;
    }
    if (
        sub.source === 'local' &&
        !['localFirst', 'remoteFirst'].includes(sub.mergeSources)
    ) {
        if (sub.subUserinfo) {
            let subUserInfo;
            if (/^https?:\/\//.test(sub.subUserinfo)) {
                try {
                    subUserInfo = await getFlowHeaders(
                        undefined,
                        undefined,
                        undefined,
                        sub.proxy,
                        sub.subUserinfo,
                    );
                } catch (e) {
                    $.error(
                        `订阅 ${name} 使用自定义流量链接 ${
                            sub.subUserinfo
                        } 获取流量信息时发生错误: ${JSON.stringify(e)}`,
                    );
                }
            } else {
                subUserInfo = sub.subUserinfo;
            }
            try {
                const parsedFlow = parseFlowHeaders(subUserInfo);
                applyFlowQuotaAction(name, parsedFlow);
                success(res, {
                    ...parsedFlow,
                });
            } catch (e) {
                $.error(
                    `Failed to parse flow info for local subscription ${name}: ${
                        e.message ?? e
                    }`,
                );
                failed(
                    res,
                    new RequestInvalidError(
                        'NO_FLOW_INFO',
                        'N/A',
                        `Failed to parse flow info`,
                    ),
                );
            }
        } else {
            failed(
                res,
                new RequestInvalidError(
                    'NO_FLOW_INFO',
                    'N/A',
                    `Local subscription ${name} has no flow information!`,
                ),
            );
        }
        return;
    }
    try {
        url =
            `${url || sub.url}`
                .split(/[\r\n]+/)
                .map((i) => i.trim())
                .filter((i) => i.length)?.[0] || '';

        let $arguments = {};
        const rawArgs = url.split('#');
        url = url.split('#')[0];
        if (rawArgs.length > 1) {
            try {
                // 支持 `#${encodeURIComponent(JSON.stringify({arg1: "1"}))}`
                $arguments = JSON.parse(decodeURIComponent(rawArgs[1]));
            } catch (e) {
                for (const pair of rawArgs[1].split('&')) {
                    const key = pair.split('=')[0];
                    const value = pair.split('=')[1];
                    // 部分兼容之前的逻辑 const value = pair.split('=')[1] || true;
                    $arguments[key] =
                        value == null || value === ''
                            ? true
                            : decodeURIComponent(value);
                }
            }
        }
        if ($arguments.noFlow || !/^https?/.test(url)) {
            failed(
                res,
                new RequestInvalidError(
                    'NO_FLOW_INFO',
                    'N/A',
                    `Subscription ${name}: noFlow`,
                ),
            );
            return;
        }
        const flowHeaders = await getFlowHeaders(
            $arguments?.insecure ? `${url}#insecure` : url,
            $arguments.flowUserAgent,
            undefined,
            sub.proxy,
            $arguments.flowUrl,
            $arguments.flowHeaders,
        );
        if (!flowHeaders && !sub.subUserinfo) {
            failed(
                res,
                new InternalServerError(
                    'NO_FLOW_INFO',
                    'No flow info',
                    `Failed to fetch flow headers`,
                ),
            );
            return;
        }
        try {
            const remainingDays = getRmainingDays({
                resetDay: $arguments.resetDay,
                startDate: $arguments.startDate,
                cycleDays: $arguments.cycleDays,
            });
            let subUserInfo;
            if (/^https?:\/\//.test(sub.subUserinfo)) {
                try {
                    subUserInfo = await getFlowHeaders(
                        undefined,
                        undefined,
                        undefined,
                        sub.proxy,
                        sub.subUserinfo,
                    );
                } catch (e) {
                    $.error(
                        `订阅 ${name} 使用自定义流量链接 ${
                            sub.subUserinfo
                        } 获取流量信息时发生错误: ${JSON.stringify(e)}`,
                    );
                }
            } else {
                subUserInfo = sub.subUserinfo;
            }
            const result = {
                ...parseFlowHeaders(
                    [subUserInfo, flowHeaders].filter((i) => i).join('; '),
                ),
            };
            if (remainingDays != null) {
                result.remainingDays = remainingDays;
            }
            applyFlowQuotaAction(name, result);
            success(res, result);
        } catch (e) {
            $.error(
                `Failed to parse flow info for local subscription ${name}: ${
                    e.message ?? e
                }`,
            );
            failed(
                res,
                new RequestInvalidError(
                    'NO_FLOW_INFO',
                    'N/A',
                    `Failed to parse flow info`,
                ),
            );
        }
    } catch (err) {
        failed(
            res,
            new NetworkError(
                `URL_NOT_ACCESSIBLE`,
                `The URL for subscription ${name} is inaccessible.`,
            ),
        );
    }
}

// 从订阅文件内容中尝试提取名称(JSON 的 name / YAML 顶层 name)
function extractNameFromContent(raw) {
    const text = `${raw || ''}`.trim();
    if (!text) return '';
    try {
        const json = JSON.parse(text);
        const candidates = [
            json?.name,
            json?.['display-name'],
            json?.displayName,
        ];
        const found = candidates.find(
            (value) => typeof value === 'string' && value.trim(),
        );
        if (found) return found.trim();
    } catch (e) {
        // 非 JSON, 继续尝试 YAML
    }
    const match = text.match(/^name:\s*['"]?(.+?)['"]?\s*$/m);
    return match ? match[1].trim() : '';
}

// 新建单条订阅时, 根据来源 URL 自动获取订阅名称与流量信息(到期时间等)
async function getSubMeta(req, res) {
    try {
        const url = `${req.query.url || ''}`
            .split(/[\r\n]+/)
            .map((i) => i.trim())
            .filter((i) => i.length)?.[0] || '';
        if (!/^https?:\/\//i.test(url)) {
            failed(
                res,
                new RequestInvalidError(
                    'INVALID_URL',
                    'URL must start with http(s)://',
                ),
            );
            return;
        }

        let flowHeaders = '';
        try {
            flowHeaders = await getFlowHeaders(
                url,
                req.query.ua || undefined,
                undefined,
                undefined,
            );
        } catch (e) {
            $.error(
                `获取订阅信息失败 ${maskAgeSecretInUrl(url)}: ${
                    e.message ?? e
                }`,
            );
        }

        let flow;
        if (flowHeaders && /download=/.test(flowHeaders)) {
            try {
                flow = parseFlowHeaders(flowHeaders);
            } catch (e) {
                flow = undefined;
            }
        }

        let fallbackName = '';
        try {
            fallbackName = new URL(url).hostname.replace(/^www\./i, '');
        } catch (e) {
            fallbackName = '';
        }

        let name = parseProfileTitle(flowHeaders);
        if (!name) {
            try {
                const downloaded = await download(
                    url,
                    req.query.ua || undefined,
                    undefined,
                    undefined,
                    undefined,
                    undefined,
                    true,
                    undefined,
                    { returnRaw: true },
                );
                const raw =
                    typeof downloaded === 'string'
                        ? downloaded
                        : downloaded?.raw ?? downloaded?.result;
                name = extractNameFromContent(raw);
            } catch (e) {
                $.error(
                    `获取订阅内容名称失败 ${maskAgeSecretInUrl(url)}: ${
                        e.message ?? e
                    }`,
                );
            }
        }

        success(res, {
            name: `${name || fallbackName}`.replace(/\//g, '_').trim(),
            flow,
        });
    } catch (e) {
        failed(
            res,
            new NetworkError(
                'URL_NOT_ACCESSIBLE',
                `Failed to fetch subscription meta: ${e.message ?? e}`,
            ),
        );
    }
}

function createSubscription(req, res) {
    try {
        const sub = createSubscriptionItem(req.body);
        success(res, sub, 201);
    } catch (error) {
        failed(res, error);
    }
}

function getSubscription(req, res) {
    let { name } = req.params;
    let { raw } = req.query;
    const allSubs = $.read(SUBS_KEY);
    const sub = findByName(allSubs, name);
    if (!sub) {
        return res.status(404).json({
            status: 'failed',
            error: { type: 'ResourceNotFoundError', message: `Subscription ${name} does not exist!` },
        });
    }
    delete sub.subscriptions;
    if (sub) {
        if (raw) {
            res.set('content-type', 'application/json')
                .set('access-control-expose-headers', 'content-disposition')
                .set(
                    'content-disposition',
                    `attachment; filename="${encodeURIComponent(
                        `sub-store_subscription_${name}_${formatDateTime(
                            new Date(),
                        )}.json`,
                    )}"`,
                )
                .send(JSON.stringify(sub));
        } else {
            success(res, sub);
        }
    } else {
        failed(
            res,
            new ResourceNotFoundError(
                `SUBSCRIPTION_NOT_FOUND`,
                `Subscription ${name} does not exist`,
                404,
            ),
        );
    }
}

function updateSubscription(req, res) {
    let { name } = req.params;
    let sub = req.body;
    delete sub.subscriptions;
    const allSubs = $.read(SUBS_KEY);
    const oldSub = findByName(allSubs, name);
    if (oldSub) {
        if (!sub.name) sub.name = oldSub.name;
        const newSub = {
            ...oldSub,
            ...sub,
        };
        // 手动切换启用/停用时清除流量超额标记, 避免与自动停用状态混淆
        if (sub.status && sub.status !== oldSub.status) {
            delete newSub.flowExceeded;
        }
        normalizeAgePublicKeyConfig(newSub);
        normalizeEditorLanguageConfig(newSub);
        $.info(`正在更新订阅： ${name}`);
        // allow users to update the subscription name
        if (name !== sub.name) {
            // update all collections refer to this name
            const allCols = $.read(COLLECTIONS_KEY) || [];
            for (const collection of allCols) {
                const idx = collection.subscriptions.indexOf(name);
                if (idx !== -1) {
                    collection.subscriptions[idx] = sub.name;
                }
            }

            // update all artifacts referring this subscription
            const allArtifacts = $.read(ARTIFACTS_KEY) || [];
            for (const artifact of allArtifacts) {
                if (
                    artifact.type === 'subscription' &&
                    artifact.source == name
                ) {
                    artifact.source = sub.name;
                }
            }
            // update all files referring this subscription
            const allFiles = $.read(FILES_KEY) || [];
            for (const file of allFiles) {
                if (
                    file.sourceType === 'subscription' &&
                    file.sourceName == name
                ) {
                    file.sourceName = sub.name;
                }
            }

            $.write(allCols, COLLECTIONS_KEY);
            $.write(allArtifacts, ARTIFACTS_KEY);
            $.write(allFiles, FILES_KEY);
        }
        updateByName(allSubs, name, newSub);
        $.write(allSubs, SUBS_KEY);
        success(res, newSub);
    } else {
        failed(
            res,
            new ResourceNotFoundError(
                'RESOURCE_NOT_FOUND',
                `Subscription ${name} does not exist!`,
            ),
            404,
        );
    }
}

function deleteSubscription(req, res) {
    try {
        const { name } = req.params;
        $.info(`删除订阅：${name}...`);
        if (shouldArchiveDeletion(req.query.mode)) {
            archiveSubscription(name);
        }
        // 删除前先把完整对象存入回收站（软删除，支持后续恢复）
        stashSubscriptionToRecycleBin(name);
        deleteSubscriptionItem(name);
        success(res);
    } catch (error) {
        failed(res, error);
    }
}

function getAllSubscriptions(req, res) {
    const allSubs = $.read(SUBS_KEY);
    success(res, allSubs);
}

function replaceSubscriptions(req, res) {
    try {
        const allSubs = req.body;
        allSubs.forEach((sub) => {
            normalizeAgePublicKeyConfig(sub);
            normalizeEditorLanguageConfig(sub);
        });
        $.write(allSubs, SUBS_KEY);
        success(res);
    } catch (error) {
        failed(res, error);
    }
}

function createSubscriptionItem(rawSub) {
    const sub = {
        ...rawSub,
    };
    normalizeAgePublicKeyConfig(sub);
    normalizeEditorLanguageConfig(sub);
    delete sub.subscriptions;
    $.info(`正在创建订阅： ${sub.name}`);
    if (/\//.test(sub.name)) {
        throw new RequestInvalidError(
            'INVALID_NAME',
            `Subscription ${sub.name} is invalid`,
        );
    }
    const allSubs = $.read(SUBS_KEY);
    if (findByName(allSubs, sub.name)) {
        throw new RequestInvalidError(
            'DUPLICATE_KEY',
            `Subscription ${sub.name} already exists.`,
        );
    }
    insertByPosition(allSubs, sub, getCreateItemPosition());
    $.write(allSubs, SUBS_KEY);
    return sub;
}

function deleteSubscriptionItem(name) {
    const allSubs = $.read(SUBS_KEY);
    const sub = findByName(allSubs, name);
    if (!sub) {
        throw new ResourceNotFoundError(
            'RESOURCE_NOT_FOUND',
            `Subscription ${name} does not exist!`,
        );
    }
    deleteByName(allSubs, name);
    $.write(allSubs, SUBS_KEY);

    const allCols = $.read(COLLECTIONS_KEY) || [];
    for (const collection of allCols) {
        collection.subscriptions = collection.subscriptions.filter(
            (subscriptionName) => subscriptionName !== name,
        );
    }
    $.write(allCols, COLLECTIONS_KEY);
    return sub;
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

export { createSubscriptionItem, deleteSubscriptionItem };
