import { AwsClient } from 'aws4fetch';
import $ from '@/core/app';

// S3 兼容存储同步（SigV4），兼容 Cloudflare R2 / Backblaze B2 / 阿里云 OSS 等。
// aws4fetch 在 Workers 与 Node 18+ 均可用。
export function normalizeS3Endpoint(endpoint) {
    const trimmed = `${endpoint ?? ''}`.trim().replace(/\/+$/, '');
    if (!trimmed) return '';
    if (!/^https?:\/\//i.test(trimmed)) return `https://${trimmed}`;
    return trimmed;
}

// 对象键 = 同步路径/文件名；路径里的 / 作为目录分隔符保留
export function buildS3ObjectKey({ syncPath, name }) {
    const segments = `${syncPath ?? ''}`
        .split('/')
        .map((segment) => segment.trim())
        .filter((segment) => segment.length > 0);
    segments.push(`${name ?? ''}`.trim());
    return segments.join('/');
}

export function encodeS3Key(key) {
    return `${key}`
        .split('/')
        .map((segment) => encodeURIComponent(segment))
        .join('/');
}

export default class S3Sync {
    constructor({
        endpoint,
        region,
        bucket,
        accessKeyId,
        secretAccessKey,
        pathStyle,
    }) {
        this.endpoint = normalizeS3Endpoint(endpoint);
        this.bucket = `${bucket ?? ''}`.trim();
        this.region = `${region ?? ''}`.trim() || 'auto';
        this.accessKeyId = `${accessKeyId ?? ''}`.trim();
        this.secretAccessKey = `${secretAccessKey ?? ''}`;
        this.pathStyle = pathStyle !== false;
        this.client = new AwsClient({
            accessKeyId: this.accessKeyId,
            secretAccessKey: this.secretAccessKey,
            service: 's3',
            region: this.region,
        });
    }

    validate() {
        const missing = [];
        if (!this.endpoint) missing.push('endpoint');
        if (!this.bucket) missing.push('bucket');
        if (!this.accessKeyId) missing.push('accessKeyId');
        if (!this.secretAccessKey) missing.push('secretAccessKey');
        if (missing.length > 0) {
            throw new Error(`S3 平台缺少配置: ${missing.join(', ')}`);
        }
    }

    requestUrl(key) {
        const encoded = encodeS3Key(key);
        if (this.pathStyle) {
            return `${this.endpoint}/${encodeURIComponent(this.bucket)}/${encoded}`;
        }
        const url = new URL(this.endpoint);
        return `${url.protocol}//${this.bucket}.${url.host}${url.port ? `:${url.port}` : ''}/${encoded}`;
    }

    // 可公开访问的对象直链（用于订阅链接）
    objectUrl(key, publicBaseUrl) {
        const base = `${publicBaseUrl ?? ''}`.trim().replace(/\/+$/, '');
        if (base) return `${base}/${encodeS3Key(key)}`;
        return this.requestUrl(key);
    }

    async putObject(key, content, contentType = 'text/plain; charset=utf-8') {
        this.validate();
        const resp = await this.client.fetch(this.requestUrl(key), {
            method: 'PUT',
            body: content,
            headers: { 'Content-Type': contentType },
        });
        if (!resp.ok) {
            const body = await resp.text().catch(() => '');
            throw new Error(
                `S3 上传失败: HTTP ${resp.status} ${body.slice(0, 300)}`,
            );
        }
        return resp;
    }

    async deleteObject(key) {
        this.validate();
        const resp = await this.client.fetch(this.requestUrl(key), {
            method: 'DELETE',
        });
        // 404 视为已删除
        if (!resp.ok && resp.status !== 404) {
            const body = await resp.text().catch(() => '');
            throw new Error(
                `S3 删除失败: HTTP ${resp.status} ${body.slice(0, 300)}`,
            );
        }
        return resp;
    }
}

export function createS3SyncFromPlatform(platform) {
    const s3 = platform?.s3 || {};
    return new S3Sync({
        endpoint: s3.endpoint,
        region: s3.region,
        bucket: s3.bucket,
        accessKeyId: s3.accessKeyId,
        secretAccessKey: s3.secretAccessKey,
        pathStyle: s3.pathStyle,
    });
}

export function logS3Error(context, error) {
    $.error(`${context}: ${error?.message ?? error}`);
}
