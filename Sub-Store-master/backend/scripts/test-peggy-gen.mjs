import fs from 'fs';
import path from 'path';
import peggy from 'peggy';

const peggyDir = 'c:/Users/t295/Desktop/substore/Sub-Store-master/backend/src/core/proxy-utils/parsers/peggy';

for (const name of ['surge', 'qx', 'loon']) {
    const src = fs.readFileSync(path.join(peggyDir, `${name}.js`), 'utf8');
    const m = /const grammars = String\.raw`([\s\S]*?)`;\s*\n/.exec(src);
    if (!m) {
        console.log(name, '=> GRAMMAR NOT FOUND');
        continue;
    }
    const grammar = m[1];
    console.log(name, '| grammar length:', grammar.length);
    try {
        const source = peggy.generate(grammar, { output: 'source', format: 'commonjs' });
        fs.writeFileSync(`C:/Users/t295/AppData/Local/Temp/peggy-test/${name}.generated.js`, source);
        console.log(name, '| generated length:', source.length);
        console.log(name, '| has require(:', /\brequire\(/.test(source));
        console.log(name, '| has import(:', /\bimport\(/.test(source));
        console.log(name, '| has eval(:', /\beval\(/.test(source));
        console.log(name, '| head:', source.slice(0, 200).replace(/\n/g, ' '));
        console.log(name, '| tail:', source.slice(-200).replace(/\n/g, ' '));
    } catch (e) {
        console.log(name, '| GENERATE FAILED:', e.message);
    }
}
