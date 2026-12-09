// jsrsasign 模块顶层会调用 crypto.getRandomValues 播种随机池，
// Workers 全局作用域禁止生成随机值，因此必须在调用时惰性 require
// （bundle-worker.js 会把该 eval 边界替换为真实 require 并保持延迟执行）
export function generateFingerprint(caStr) {
    const rs = eval('require("jsrsasign")');
    const hex = rs.pemtohex(caStr);
    const fingerPrint = rs.KJUR.crypto.Util.hashHex(hex, 'sha256');
    return fingerPrint.match(/.{2}/g).join(':').toUpperCase();
}

export default {
    generateFingerprint,
};
