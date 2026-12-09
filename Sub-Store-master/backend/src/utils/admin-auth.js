import $ from '@/core/app';
import { SETTINGS_KEY } from '@/constants';
import { ENV } from '@/vendor/open-api';

// 管理员令牌解析顺序：环境变量 SUB_STORE_ADMIN_TOKEN > settings.adminToken
// 两者都未配置时后端保持开放模式（不校验令牌）

function readEnv(name) {
    try {
        return process.env[name];
    } catch {
        return undefined;
    }
}

export function getEnvAdminToken() {
    if (!ENV().isNode) return undefined;
    const token = readEnv('SUB_STORE_ADMIN_TOKEN');
    return token && token.trim() ? token.trim() : undefined;
}

export function getStoredAdminToken() {
    const settings = $.read(SETTINGS_KEY) || {};
    const token = settings.adminToken;
    return typeof token === 'string' && token.trim() ? token.trim() : undefined;
}

export function setStoredAdminToken(token) {
    const settings = $.read(SETTINGS_KEY) || {};
    settings.adminToken = token;
    $.write(settings, SETTINGS_KEY);
}

export function resolveAdminToken() {
    return getEnvAdminToken() || getStoredAdminToken();
}

export function extractProvidedToken(req) {
    const header = req.headers?.authorization;
    if (header) {
        const match = header.match(/^Bearer\s+(.+)$/i);
        if (match) return match[1].trim();
    }
    const query = req.query?.token;
    return typeof query === 'string' && query.trim() ? query.trim() : undefined;
}

export function verifyProvidedToken(provided) {
    const admin = resolveAdminToken();
    if (!admin || !provided) return false;
    const crypto = eval("require('crypto')");
    const a = crypto.createHash('sha256').update(String(provided)).digest();
    const b = crypto.createHash('sha256').update(admin).digest();
    return crypto.timingSafeEqual(a, b);
}

// 客户端可直接访问（无需登录）的公开 API：订阅/组合直链
const PUBLIC_API_PATTERN = /^\/api\/(sub|collection)\/[^/]+$/;

export function isPublicApiPath(method, path) {
    return method === 'GET' && PUBLIC_API_PATTERN.test(path);
}
