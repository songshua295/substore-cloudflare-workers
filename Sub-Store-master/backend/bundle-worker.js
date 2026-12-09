#!/usr/bin/env node
const fs = require('fs');
const path = require('path');
const { build } = require('esbuild');

const { builtinModules } = require('module');
const builtinModuleNames = new Set(
    builtinModules.map((name) => name.replace(/^node:/, '')),
);

function normalizeSpecifier(specifier) {
    return specifier.replace(/^node:/, '');
}

const nodeBuiltinExternalPlugin = {
    name: 'node-builtin-external',
    setup(build) {
        build.onResolve({ filter: /.*/ }, (args) => {
            if (
                args.path !== 'buffer' &&
                builtinModuleNames.has(normalizeSpecifier(args.path))
            ) {
                return { path: args.path, external: true };
            }
        });
    },
};

!(async () => {
    const stage1 = await build({
        entryPoints: [path.join('src', 'products', 'worker.js')],
        bundle: true,
        minify: true,
        sourcemap: false,
        platform: 'browser',
        format: 'esm',
        outfile: 'dist/worker-stage1.js',
        plugins: [nodeBuiltinExternalPlugin],
        metafile: true,
    });
    const bundled = Object.keys(stage1.metafile.inputs || {}).length;
    console.log(`[worker] stage1 bundled ${bundled} modules`);

    let content = fs.readFileSync('dist/worker-stage1.js', 'utf8');
    // resolve the geoip2-node eval boundary so the Workers bundle includes it
    const geoipEval = `eval(\`require("@maxmind/geoip2-node")\`)`;
    const geoipEval2 = `eval('require("@maxmind/geoip2-node")')`;
    if (
        !content.includes(geoipEval) &&
        !content.includes(geoipEval2)
    ) {
        throw new Error('missing geoip2-node eval boundary in worker artifact');
    }
    content = content.replace(geoipEval, `require("@maxmind/geoip2-node")`);
    content = content.replace(geoipEval2, `require("@maxmind/geoip2-node")`);
    // jsrsasign 模块顶层生成随机值，Workers 全局作用域禁止，
    // 必须替换为真实 require 保持调用时才初始化
    const rsEval = `eval('require("jsrsasign")')`;
    if (!content.includes(rsEval)) {
        throw new Error('missing jsrsasign eval boundary in worker artifact');
    }
    content = content.replace(rsEval, `require("jsrsasign")`);
    // bundle shoutrrr-ts so push notifications work in Workers
    const shoutrrrImport = `eval('import("shoutrrr-ts")')`;
    if (!content.includes(shoutrrrImport)) {
        throw new Error('missing shoutrrr import boundary in worker artifact');
    }
    content = content.replace(shoutrrrImport, `import("shoutrrr-ts")`);
    fs.writeFileSync('dist/worker-stage2.js', content, 'utf8');

    await build({
        entryPoints: ['dist/worker-stage2.js'],
        bundle: true,
        minify: true,
        sourcemap: false,
        platform: 'node',
        format: 'esm',
        outfile: 'dist/worker-bundle.js',
        metafile: true,
    });
    console.log('[worker] built dist/worker-bundle.js');
})()
    .catch((e) => {
        console.error(e);
        process.exitCode = 1;
    })
    .finally(() => {
        console.log('done');
    });
