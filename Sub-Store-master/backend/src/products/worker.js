import $ from '@/core/app';
import migrate from '@/utils/migration';
import serve from '@/restful';
import { consumeShareToken } from '@/restful/token';
import { SETTINGS_KEY } from '@/constants';
import { AGE_PUBLIC_KEY } from '@/utils/age';
import { initD1Storage, flushD1Storage, reloadD1Storage } from '@/runtime/d1';
import { runWorkerCron } from '@/worker/cron';
import {
    ensureWorkerConfig,
    getAdminToken,
    getWorkerConfig,
    verifyAdminToken,
} from '@/worker/config';

let backendReady = false;

// 生产排查：workerd 禁止字符串代码生成（eval/new Function）。
// 用 defineProperty 强制替换全局 eval 与 Function 构造器，捕获非法调用的
// 入参与调用堆栈，随 500 响应带出，用于精确定位残余的动态求值点。
// 定位完成后移除本段。
const evalTraces = [];
function __recordEvalTrace(caller, code, e) {
    evalTraces.push({
        caller: String(caller ?? ''),
        code: String(code ?? '').slice(0, 300),
        stack: String(new Error().stack ?? '').slice(0, 1200),
        error: String(e),
    });
    if (evalTraces.length > 10) evalTraces.shift();
}
try {
    const origEval = globalThis.eval;
    const patchedEval = function (code, ...rest) {
        try {
            return (0, origEval)(code, ...rest);
        } catch (e) {
            __recordEvalTrace('eval', code, e);
            throw e;
        }
    };
    Object.defineProperty(globalThis, 'eval', {
        value: patchedEval,
        writable: true,
        configurable: true,
    });
} catch (e) {
    evalTraces.push({ patch: 'eval', error: String(e) });
}
try {
    const origFunction = Function;
    const patchedFunction = function (...args) {
        try {
            // 裸调用 Function('...') 与 new Function('...') 等价
            return origFunction.apply(this, args);
        } catch (e) {
            __recordEvalTrace('Function', args.join(','), e);
            throw e;
        }
    };
    patchedFunction.prototype = origFunction.prototype;
    Object.defineProperty(globalThis, 'Function', {
        value: patchedFunction,
        writable: true,
        configurable: true,
    });
} catch (e) {
    evalTraces.push({ patch: 'Function', error: String(e) });
}
globalThis.__subStoreEvalTraces = evalTraces;
globalThis.__subStoreBuildMarker = 'evaltrace-v3';

async function ensureReady(env) {
    // 不缓存跨请求的初始化 Promise：workerd 默认禁止结算由已结束请求创建的
    // Promise（请求被取消/中止时初始化 Promise 会变成永远无法结算的僵尸，
    // 后续所有请求都会报 "created by a request that has since ended"）。
    // 这里只缓存布尔结果，初始化在当前请求内完成；失败时下个请求自动重试。
    if (backendReady) {
        return;
    }
    try {
        // nodejs_compat_populate_process_env fills process.env from
        // vars; this also covers secrets when that flag is absent.
        if (typeof process !== 'undefined' && process.env) {
            for (const [k, v] of Object.entries(env || {})) {
                if (typeof v === 'string' && process.env[k] === undefined) {
                    process.env[k] = v;
                }
            }
        }
        await initD1Storage($, env.DB);
        $.app = serve();
        migrate();
        await ensureWorkerConfig();
        // 启动期的初始化写入（空集合、秘密路径等）必须在首次请求的
        // reloadD1Storage 之前落盘，否则会被整体清空丢失
        await flushD1Storage($);
        $.info('[BACKEND] Workers backend initialized');
        backendReady = true;
    } catch (e) {
        $.error(`[BACKEND] init failed: ${e.message ?? e}`);
        throw e;
    }
}

async function assetsOr404(request, env) {
    if (env.ASSETS) {
        return env.ASSETS.fetch(request);
    }
    return new Response('Not Found', { status: 404 });
}

function stripBackendPathFromUrl(url, backendPath) {
    return (backendPath === '/' ? url : url.replace(backendPath, '')) || '/';
}

const SHARE_PATH_RE = /^\/share(\/|$)/;
// 前端登录模式: 同源 /api /download /share 直接路由，管理员令牌鉴权
const TOKEN_PATH_RE = /^\/(api|download|share)(\/|$)/;

async function handleRequest(request, env) {
    const url = new URL(request.url);
    const pathname = url.pathname;
    // 每个 isolate 在请求开始时从 D1 重载，避免读到其它 isolate 写入前的旧内存缓存
    try {
        await reloadD1Storage($);
    } catch (e) {
        $.error(`[STORAGE] reload failed: ${e.message ?? e}`);
    }
    const config = getWorkerConfig();
    // 优先级: 环境变量 > D1 存储 (#worker-config)，首次启动自动生成秘密路径
    const fe_be_path = config?.backendPath || '';
    const adminTokenSet = Boolean(getAdminToken());
    const providedToken =
        url.searchParams.get('token') ||
        (request.headers.get('authorization') || '').replace(
            /^Bearer\s+/i,
            '',
        );

    let backendRequest = false;
    let dispatchUrl = request.url;
    let effectivePath = pathname;
    let extraQuery;
    let shareToken;
    let shareAgeHeader;

    if (fe_be_path && fe_be_path !== '/') {
        if (
            pathname === fe_be_path ||
            pathname.startsWith(`${fe_be_path}/`)
        ) {
            backendRequest = true;
            dispatchUrl = stripBackendPathFromUrl(request.url, fe_be_path);
            effectivePath = stripBackendPathFromUrl(pathname, fe_be_path);
        }
    }

    // 前端登录模式: 无需秘密路径, /api /download /share 同源直达。
    // /api /download 需要管理员令牌（后端未配置令牌时保持开放以兼容旧用法）；
    // /share 由分享令牌自行鉴权，不要求管理员令牌。
    if (!backendRequest && TOKEN_PATH_RE.test(pathname)) {
        const needsAdmin = adminTokenSet && !SHARE_PATH_RE.test(pathname);
        if (!needsAdmin || verifyAdminToken(providedToken)) {
            backendRequest = true;
            if (pathname.startsWith('/api/') && !url.searchParams.has('share')) {
                extraQuery = 'share=true';
            }
        } else {
            return new Response(
                JSON.stringify({
                    status: 'failed',
                    error: {
                        code: 'UNAUTHORIZED',
                        message: '需要管理员令牌',
                    },
                }),
                {
                    status: 401,
                    headers: { 'Content-Type': 'application/json' },
                },
            );
        }
    }

    if (backendRequest && SHARE_PATH_RE.test(effectivePath)) {
        const tokenStr = url.searchParams.get('token');
        if (tokenStr) {
            const token = consumeShareToken({
                token: tokenStr,
                pathname: effectivePath,
            });
            if (token) {
                shareToken = token;
                if (token?.[AGE_PUBLIC_KEY]) {
                    shareAgeHeader = token[AGE_PUBLIC_KEY];
                }
            } else {
                const settings = $.read(SETTINGS_KEY) || {};
                if (settings?.appearanceSetting?.invalidShareFakeNode) {
                    dispatchUrl = dispatchUrl.replace(
                        /\/share\/.*?\//,
                        '/share/sub/',
                    );
                    dispatchUrl = new URL(dispatchUrl);
                    dispatchUrl.searchParams.set('_fakeNode', 'true');
                    dispatchUrl = dispatchUrl.href;
                } else if (!fe_be_path || fe_be_path === '/') {
                    return new Response(null, { status: 404 });
                }
            }
        }
    }

    if (!backendRequest) {
        return assetsOr404(request, env);
    }

    let finalUrl = dispatchUrl;
    if (extraQuery) {
        finalUrl = finalUrl + (finalUrl.includes('?') ? '&' : '?') + extraQuery;
    }

    const method = request.method;
    const rawBody = ['GET', 'HEAD'].includes(method)
        ? ''
        : await request.text();
    const headers = Object.fromEntries(request.headers.entries());
    if (shareAgeHeader) {
        headers['x-sub-store-share-age-public-key'] = shareAgeHeader;
    }
    // 同源请求（官方前端随 Worker 静态资产部署）浏览器会带 Origin 头，
    // 会命中 CORS 白名单；同源请求不存在跨域风险，直接放行。
    if (headers.origin && headers.origin === url.origin) {
        delete headers.origin;
    }

    const reqLike = {
        method,
        url: finalUrl,
        path: pathname,
        headers,
        body: rawBody,
        rawBody,
        socket: {
            remoteAddress: request.headers.get('cf-connecting-ip') || '',
        },
        subStoreShareToken: shareToken,
    };

    const resp = await $.app.handle(reqLike);
    try {
        await flushD1Storage($);
    } catch (e) {
        $.error(`[STORAGE] flush failed: ${e.message ?? e}`);
    }
    return resp;
}

export default {
    async fetch(request, env) {
        try {
            await ensureReady(env);
        } catch (e) {
            return new Response(
                JSON.stringify({
                    status: 'failed',
                    message: `Backend init failed: ${e.message ?? e}`,
                }),
                {
                    status: 500,
                    headers: { 'Content-Type': 'application/json' },
                },
            );
        }
        try {
            return await handleRequest(request, env);
        } catch (e) {
            console.error(e);
            return new Response(
                JSON.stringify({
                    status: 'failed',
                    message: `Internal Server Error: ${e.message ?? e}`,
                    build: globalThis.__subStoreBuildMarker,
                    ...(globalThis.__subStoreEvalTraces?.length
                        ? { evalTraces: globalThis.__subStoreEvalTraces }
                        : {}),
                }),
                {
                    status: 500,
                    headers: { 'Content-Type': 'application/json' },
                },
            );
        }
    },

    async scheduled(controller, env) {
        await ensureReady(env);
        try {
            await reloadD1Storage($);
            await runWorkerCron();
        } catch (e) {
            $.error(`[SCHEDULED] error: ${e.message ?? e}`);
        } finally {
            await flushD1Storage($);
        }
    },
};
