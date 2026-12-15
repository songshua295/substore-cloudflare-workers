// 预编译 peggy 解析器：
// workerd 生产环境禁止 eval/new Function，而 peggy.generate() 默认 output:"parser"
// 内部使用 eval() 实例化解析器，导致线上报
// "EvalError: Code generation from strings disallowed for this context"。
// 因此在构建时把 grammar 预生成为自包含的解析器模块（format: commonjs，
// 无 require/eval），运行时直接 import 预生成模块，不再调用 peggy.generate。
//
// grammar 变更后需重新执行本脚本（pnpm build:worker 已自动前置执行）。
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import peggy from 'peggy';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PEGGY_DIR = path.join(
    __dirname,
    '..',
    'src',
    'core',
    'proxy-utils',
    'parsers',
    'peggy',
);
const OUT_DIR = path.join(PEGGY_DIR, 'generated');
const PARSERS = ['surge', 'qx', 'loon'];

for (const name of PARSERS) {
    const srcPath = path.join(PEGGY_DIR, `${name}.js`);
    const src = fs.readFileSync(srcPath, 'utf8');
    const match = /const grammars = String\.raw`([\s\S]*?)`;\s*\n/.exec(src);
    if (!match) {
        throw new Error(`[${name}] 未在 ${srcPath} 中找到 grammars 定义`);
    }
    const source = peggy.generate(match[1], {
        output: 'source',
        format: 'commonjs',
    });
    if (/\beval\s*\(|\bnew\s+Function\b/.test(source)) {
        throw new Error(`[${name}] 生成代码包含 eval/new Function，拒绝写入`);
    }
    fs.mkdirSync(OUT_DIR, { recursive: true });
    const outPath = path.join(OUT_DIR, `${name}.generated.js`);
    fs.writeFileSync(outPath, source);

    // 自检：模块可加载且 parse 可调用
    const mod = require(outPath);
    const parse = mod.parse ?? mod.default?.parse;
    if (typeof parse !== 'function') {
        throw new Error(`[${name}] 预生成模块缺少可调用的 parse 导出`);
    }
    try {
        parse('###not-a-valid-proxy###', {});
    } catch (e) {
        // 任何异常都说明函数真实运行了（期望为 peggy SyntaxError）
        if (!(e instanceof Error)) {
            throw new Error(`[${name}] parse 抛出非 Error 值: ${e}`);
        }
    }
    console.log(
        `[gen-peggy] ${name}: grammar ${match[1].length}B -> parser ${source.length}B`,
    );
}
console.log('[gen-peggy] 预编译完成');
