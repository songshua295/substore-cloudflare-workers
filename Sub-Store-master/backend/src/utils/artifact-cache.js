import $ from '@/core/app';
import { SETTINGS_KEY, DEFAULT_ARTIFACT_CACHE_TTL } from '@/constants';
import { hex_md5 } from '@/vendor/md5';

// 产物级缓存：缓存 produceArtifact 的最终产出（订阅/文件），
// 让反复预览/下载同一订阅时跳过最耗 CPU 的 parse/process/produce，
// 用于缓解 Cloudflare Workers 上因单请求计算过重导致的 Error 1102。
//
// 存储：复用 Sub-Store 的 D1 KV 读写（$.read/$.write，大值自动分块），
// 每条产物单独存一个 key，避免像单一大 JSON 那样每次整体重写。
// 过期：条目内嵌过期时间，读取时惰性判断；命中失败自动回退到真实生成。
// 失效：缓存 key 由「配置指纹」等输入计算得到，订阅/文件被编辑后指纹变化，
//       旧缓存自然不再命中；也可用请求参数 noCache=1 强制绕过。
const KEY_PREFIX = '#sub-store-artifact-cache-';

// 稳定序列化：保证不同 key 顺序得到相同字符串，避免哈希抖动
function stableStringify(value) {
    if (value === null || typeof value !== 'object') {
        return JSON.stringify(value) ?? 'null';
    }
    if (Array.isArray(value)) {
        return `[${value.map((item) => stableStringify(item)).join(',')}]`;
    }
    const keys = Object.keys(value).sort();
    return `{${keys
        .map((key) => `${JSON.stringify(key)}:${stableStringify(value[key])}`)
        .join(',')}}`;
}

// 去掉请求级易变字段（_req 内含 headers/query/ray 等），避免同一逻辑请求无法命中
function stripVolatile(options) {
    if (!options || typeof options !== 'object') return options;
    const clone = { ...options };
    delete clone._req;
    return clone;
}

function resolveTTL() {
    const settings = $.read(SETTINGS_KEY) || {};
    const seconds = Number(settings?.artifactCacheTtl);
    if (isFinite(seconds) && seconds > 0) {
        return seconds * 1000;
    }
    return DEFAULT_ARTIFACT_CACHE_TTL;
}

class ArtifactCache {
    // parts 里允许带一个 options 字段（会自动剔除 _req 等易变部分）
    buildKey(parts = {}) {
        const normalized = {};
        Object.keys(parts)
            .sort()
            .forEach((key) => {
                normalized[key] =
                    key === 'options' ? stripVolatile(parts[key]) : parts[key];
            });
        return KEY_PREFIX + hex_md5(stableStringify(normalized));
    }

    get(key) {
        if (!key) return null;
        let raw;
        try {
            raw = $.read(key);
        } catch (e) {
            return null;
        }
        if (!raw) return null;
        try {
            const entry = JSON.parse(raw);
            if (!entry || typeof entry !== 'object') return null;
            if (!entry.t || entry.t < Date.now()) {
                // 已过期：惰性失效（不立即删除，等下次写入覆盖，避免额外 D1 往返）
                return null;
            }
            return entry.v;
        } catch (e) {
            $.error(`解析产物缓存 ${key} 失败: ${e?.message ?? e}`);
            return null;
        }
    }

    set(key, value, ttl) {
        if (!key) return;
        const seconds = Number(ttl);
        const resolvedTTL = isFinite(seconds) && seconds > 0 ? seconds * 1000 : resolveTTL();
        try {
            $.write(
                JSON.stringify({ t: Date.now() + resolvedTTL, v: value }),
                key,
            );
        } catch (e) {
            $.error(`写入产物缓存失败: ${e?.message ?? e}`);
        }
    }
}

export default new ArtifactCache();
