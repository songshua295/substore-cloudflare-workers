import $ from '@/core/app';
import { customAlphabet, urlAlphabet } from 'nanoid';
import { validateCron } from '@/utils/cron-parser';

// Worker 运行时配置：全部存储在 D1（'#worker-config' 行），首次启动自动生成。
// 唯一需要手动配置的是 wrangler secret SUB_STORE_ADMIN_TOKEN（管理员令牌，
// 用于访问 /acceptance 与 /api/worker/config）。环境变量仍可覆盖任意字段。

export const WORKER_CONFIG_KEY = '#worker-config';

const CONFIG_FIELDS = [
    {
        key: 'backendPath',
        env: 'SUB_STORE_FRONTEND_BACKEND_PATH',
        description: '后端秘密路径（路径即密码），"/" 表示开放 /api 模式',
    },
    { key: 'syncCron', env: 'SUB_STORE_BACKEND_SYNC_CRON', description: '同步全部产物 cron（UTC）' },
    { key: 'produceCron', env: 'SUB_STORE_PRODUCE_CRON', description: '定时生成 cron 列表: cron,type,name;...' },
    { key: 'downloadCron', env: 'SUB_STORE_BACKEND_DOWNLOAD_CRON', description: 'Gist 下载还原 cron（UTC）' },
    { key: 'uploadCron', env: 'SUB_STORE_BACKEND_UPLOAD_CRON', description: 'Gist 上传备份 cron（UTC）' },
    { key: 'mmdbCron', env: 'SUB_STORE_MMDB_CRON', description: 'MMDB 数据库下载 cron（UTC）' },
    { key: 'mmdbCountryUrl', env: 'SUB_STORE_MMDB_COUNTRY_URL', description: '国家 MMDB 下载地址' },
    { key: 'mmdbAsnUrl', env: 'SUB_STORE_MMDB_ASN_URL', description: 'ASN MMDB 下载地址' },
];

let cachedConfig = null;

// Workers 运行时禁止 eval，必须直接引用 process.env（nodejs_compat 提供）
function readEnv(name) {
    try {
        return process.env[name];
    } catch {
        return undefined;
    }
}

export function getAdminToken() {
    return readEnv('SUB_STORE_ADMIN_TOKEN');
}

export function verifyAdminToken(provided) {
    const admin = getAdminToken();
    if (!admin || !provided) return false;
    const a = Buffer.from(String(provided));
    const b = Buffer.from(admin);
    let diff = a.length ^ b.length;
    for (let i = 0; i < a.length && i < b.length; i++) {
        diff |= a[i] ^ b[i];
    }
    return diff === 0;
}

function generateBackendPath() {
    return `/${customAlphabet(urlAlphabet, 16)()}`;
}

function buildEffectiveConfig(stored) {
    const effective = { _sources: {}, _descriptions: {} };
    for (const field of CONFIG_FIELDS) {
        const envVal = readEnv(field.env);
        effective._descriptions[field.key] = field.description;
        if (envVal != null && `${envVal}`.trim() !== '') {
            effective[field.key] = `${envVal}`;
            effective._sources[field.key] = `env:${field.env}`;
        } else if (stored[field.key] != null) {
            effective[field.key] = stored[field.key];
            effective._sources[field.key] = 'd1';
        } else {
            effective[field.key] = '';
            effective._sources[field.key] = 'default';
        }
    }
    return effective;
}

function validateField(key, value) {
    if (key === 'backendPath') {
        if (!/^\/[^\s]*$|^\/$/.test(value) || value.length > 128) {
            throw new Error(
                'backendPath 必须以 / 开头、不含空白且不超过 128 字符',
            );
        }
        return;
    }
    if (key.endsWith('Cron') && value !== '') {
        if (!validateCron(value)) {
            throw new Error(`cron 表达式无效: ${value}`);
        }
        return;
    }
    if (key.startsWith('mmdb') && key.endsWith('Url') && value !== '') {
        if (!/^https?:\/\//i.test(value)) {
            throw new Error(`${key} 必须是 http(s):// 地址`);
        }
    }
}

// 在 ensureReady 中调用：读取/生成配置并写入 D1
export async function ensureWorkerConfig() {
    const stored = $.read(WORKER_CONFIG_KEY) || {};
    let dirty = false;
    if (!stored.backendPath) {
        stored.backendPath = generateBackendPath();
        dirty = true;
        $.info(
            `[WORKER CONFIG] 已生成后端秘密路径, 通过 /acceptance 或管理接口查看`,
        );
    }
    cachedConfig = buildEffectiveConfig(stored);
    if (dirty) {
        $.write(stored, WORKER_CONFIG_KEY);
    }
    return cachedConfig;
}

export function getWorkerConfig() {
    return cachedConfig;
}

export async function updateWorkerConfig(patch = {}) {
    const stored = $.read(WORKER_CONFIG_KEY) || {};
    const updates = {};
    for (const field of CONFIG_FIELDS) {
        if (!(field.key in patch)) continue;
        let value = patch[field.key];
        if (value === null || value === undefined) {
            value = field.key === 'backendPath' ? null : '';
        }
        value = `${value ?? ''}`.trim();
        if (value === '' && field.key === 'backendPath') {
            value = generateBackendPath();
        }
        if (value !== '') {
            validateField(field.key, value);
        }
        const envVal = readEnv(field.env);
        if (envVal != null && `${envVal}`.trim() !== '') {
            throw new Error(
                `${field.key} 正在被环境变量 ${field.env} 覆盖, 请删除该环境变量后再修改`,
            );
        }
        updates[field.key] = value;
    }
    if (Object.keys(updates).length === 0) {
        throw new Error(
            `没有可更新的字段, 支持的字段: ${CONFIG_FIELDS.map((f) => f.key).join(', ')}`,
        );
    }
    const newStored = { ...stored, ...updates };
    $.write(newStored, WORKER_CONFIG_KEY);
    cachedConfig = buildEffectiveConfig(newStored);
    return cachedConfig;
}
