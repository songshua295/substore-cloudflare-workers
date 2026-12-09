import $ from '@/core/app';
import { success, failed } from './response';
import {
    getAdminToken,
    getWorkerConfig,
    updateWorkerConfig,
    verifyAdminToken,
    WORKER_CONFIG_KEY,
} from '@/worker/config';

function extractProvidedToken(req) {
    const header = req.headers?.authorization;
    if (header) {
        const match = header.match(/^Bearer\s+(.+)$/i);
        if (match) return match[1];
    }
    return req.query?.token;
}

function isAdmin(req) {
    return verifyAdminToken(extractProvidedToken(req));
}

function requireAdmin(req, res) {
    if (!getAdminToken()) {
        failed(res, {
            code: 'ADMIN_TOKEN_NOT_SET',
            message:
                '未配置管理员令牌。请先执行: wrangler secret put SUB_STORE_ADMIN_TOKEN',
        }, 403);
        return false;
    }
    if (!isAdmin(req)) {
        failed(res, {
            code: 'INVALID_ADMIN_TOKEN',
            message:
                '管理员令牌无效。通过 Authorization: Bearer <token> 或 ?token= 提供',
        }, 401);
        return false;
    }
    return true;
}

export default function register($app) {
    $app.route('/api/worker/config').get(getConfig).patch(patchConfig);
}

async function getConfig(req, res) {
    if (!requireAdmin(req, res)) return;
    try {
        success(res, {
            storageKey: WORKER_CONFIG_KEY,
            config: getWorkerConfig(),
        });
    } catch (e) {
        failed(res, {
            code: 'FAILED_TO_GET_WORKER_CONFIG',
            message: `获取配置失败: ${e.message ?? e}`,
        }, 500);
    }
}

async function patchConfig(req, res) {
    if (!requireAdmin(req, res)) return;
    try {
        const config = await updateWorkerConfig(req.body);
        $.info(
            `[WORKER CONFIG] 已更新字段: ${Object.keys(req.body || {}).join(', ')}`,
        );
        success(res, { config });
    } catch (e) {
        failed(res, {
            code: 'FAILED_TO_UPDATE_WORKER_CONFIG',
            message: e.message ?? String(e),
        }, 400);
    }
}
