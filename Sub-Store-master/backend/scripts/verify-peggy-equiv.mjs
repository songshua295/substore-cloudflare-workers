// 临时验证：确认预生成的解析器模块与运行时 peggy.generate 输出逐字节一致
import fs from 'node:fs';
import path from 'node:path';
import peggy from 'peggy';

const PEGGY_DIR = path.join(
    'src',
    'core',
    'proxy-utils',
    'parsers',
    'peggy',
);
let ok = true;
for (const name of ['surge', 'qx', 'loon']) {
    const src = fs.readFileSync(path.join(PEGGY_DIR, `${name}.js`), 'utf8');
    const grammar = /const grammars = String\.raw`([\s\S]*?)`;\s*\n/.exec(src)[1];
    const runtimeSource = peggy.generate(grammar, {
        output: 'source',
        format: 'commonjs',
    });
    const preSource = fs.readFileSync(
        path.join(PEGGY_DIR, 'generated', `${name}.generated.js`),
        'utf8',
    );
    const same = runtimeSource === preSource;
    ok = ok && same;
    console.log(
        `[verify-peggy] ${name}: ${same ? 'IDENTICAL' : 'MISMATCH'} (runtime ${runtimeSource.length}B vs prebuilt ${preSource.length}B)`,
    );
}
if (!ok) process.exit(1);
console.log('[verify-peggy] 全部一致');
