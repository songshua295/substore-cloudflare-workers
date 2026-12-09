import $ from '@/core/app';
import { failed, success } from './response';
import { RequestInvalidError } from '@/restful/errors';
import {
    getEnvAdminToken,
    getStoredAdminToken,
    setStoredAdminToken,
} from '@/utils/admin-auth';

function maskToken(token) {
    if (!token) return '';
    if (token.length <= 6) return '******';
    return `${token.slice(0, 3)}${'*'.repeat(
        Math.min(token.length - 6, 12),
    )}${token.slice(-3)}`;
}

function tokenInfo() {
    const envToken = getEnvAdminToken();
    const storedToken = getStoredAdminToken();
    const current = envToken || storedToken;
    return {
        configured: Boolean(current),
        source: envToken ? 'env' : storedToken ? 'settings' : 'none',
        masked: maskToken(current),
    };
}

export default function register($app) {
    $app.route('/api/admin/token').get(getTokenInfo).patch(patchToken);
}

function getTokenInfo(req, res) {
    try {
        success(res, tokenInfo());
    } catch (e) {
        failed(res, {
            code: 'FAILED_TO_GET_TOKEN_INFO',
            message: `获取令牌信息失败: ${e.message ?? e}`,
        });
    }
}

async function patchToken(req, res) {
    try {
        if (getEnvAdminToken()) {
            throw new RequestInvalidError(
                'ADMIN_TOKEN_LOCKED_BY_ENV',
                '环境变量 SUB_STORE_ADMIN_TOKEN 已设置, 无法通过接口修改管理员令牌',
            );
        }
        const raw = req.body?.token;
        const token = typeof raw === 'string' ? raw.trim() : '';
        if (!token) {
            throw new RequestInvalidError(
                'INVALID_ADMIN_TOKEN',
                '新令牌不能为空',
            );
        }
        if (token.length < 6) {
            throw new RequestInvalidError(
                'INVALID_ADMIN_TOKEN',
                '新令牌长度至少为 6 位',
            );
        }
        setStoredAdminToken(token);
        $.info('[ADMIN TOKEN] 管理员令牌已更新');
        success(res, tokenInfo());
    } catch (e) {
        failed(res, e);
    }
}
