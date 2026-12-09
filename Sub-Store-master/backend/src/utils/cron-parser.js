// Minimal 5/6-field cron expression parser for the Workers runtime.
// Fields: [second] minute hour day-of-month month day-of-week (UTC).
const FIELD_RANGES = {
    second: [0, 59],
    minute: [0, 59],
    hour: [0, 23],
    dom: [1, 31],
    month: [1, 12],
    dow: [0, 7],
};

const ALIASES = {
    '@hourly': '0 * * * *',
    '@daily': '0 0 * * *',
    '@midnight': '0 0 * * *',
    '@weekly': '0 0 * * 0',
    '@monthly': '0 0 1 * *',
    '@yearly': '0 0 1 1 *',
    '@annually': '0 0 1 1 *',
};

const MONTH_NAMES = {
    jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6,
    jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12,
};
const DOW_NAMES = {
    sun: 0, mon: 1, tue: 2, wed: 3, thu: 4, fri: 5, sat: 6,
};

function normalizeName(value, names) {
    return names[value.toLowerCase()] ?? value;
}

function parsePart(part, min, max) {
    const values = new Set();
    for (const piece of part.split(',')) {
        const trimmed = piece.trim();
        if (!trimmed) throw new Error(`Invalid cron field part: "${piece}"`);
        let [range, stepStr] = trimmed.split('/');
        const step = stepStr != null ? parseInt(stepStr, 10) : 1;
        if (!Number.isInteger(step) || step < 1) {
            throw new Error(`Invalid cron step: "${piece}"`);
        }
        let start = min;
        let end = max;
        if (range !== '*' && range !== '?') {
            const [loStr, hiStr] = range.split('-');
            const lo = parseInt(normalizeName(loStr, { ...MONTH_NAMES, ...DOW_NAMES }), 10);
            const hi = hiStr != null
                ? parseInt(normalizeName(hiStr, { ...MONTH_NAMES, ...DOW_NAMES }), 10)
                : lo;
            if (!Number.isInteger(lo) || !Number.isInteger(hi)) {
                throw new Error(`Invalid cron range: "${piece}"`);
            }
            start = lo;
            end = hi;
        }
        if (start < min || end > max || start > end) {
            throw new Error(`Cron value out of range: "${piece}"`);
        }
        for (let v = start; v <= end; v += step) values.add(v);
    }
    return values;
}

function parseCron(expr) {
    let normalized = `${expr || ''}`.trim();
    if (ALIASES[normalized.toLowerCase()]) {
        normalized = ALIASES[normalized.toLowerCase()];
    }
    const fields = normalized.split(/\s+/);
    if (fields.length < 5 || fields.length > 6) {
        throw new Error(`Cron expression must have 5 or 6 fields: ${expr}`);
    }
    const hasSecond = fields.length === 6;
    const [second, minute, hour, dom, month, dow] = hasSecond
        ? fields
        : [null, ...fields];
    return {
        second: second != null ? parsePart(second, ...FIELD_RANGES.second) : null,
        minute: parsePart(minute, ...FIELD_RANGES.minute),
        hour: parsePart(hour, ...FIELD_RANGES.hour),
        dom: parsePart(dom, ...FIELD_RANGES.dom),
        month: parsePart(month, ...FIELD_RANGES.month),
        dow: (() => {
            const values = parsePart(dow, ...FIELD_RANGES.dow);
            // 7 is also Sunday
            if (values.has(7)) values.add(0);
            return values;
        })(),
    };
}

export function validateCron(expr) {
    parseCron(expr);
}

// Standard cron semantics: if both dom and dow are restricted, match either.
export function cronMatches(expr, date = new Date()) {
    const cron = parseCron(expr);
    const second = date.getUTCSeconds();
    const minute = date.getUTCMinutes();
    const hour = date.getUTCHours();
    const dom = date.getUTCDate();
    const month = date.getUTCMonth() + 1;
    const dow = date.getUTCDay();

    if (cron.second && !cron.second.has(second)) return false;
    if (!cron.minute.has(minute)) return false;
    if (!cron.hour.has(hour)) return false;
    if (!cron.month.has(month)) return false;
    const domRestricted = !(cron.dom.size === FIELD_RANGES.dom[1] - FIELD_RANGES.dom[0] + 1);
    const dowRestricted = !(cron.dow.size === 7);
    const domMatch = cron.dom.has(dom);
    const dowMatch = cron.dow.has(dow);
    if (domRestricted && dowRestricted) {
        if (!domMatch && !dowMatch) return false;
    } else if (domRestricted && !domMatch) {
        return false;
    } else if (dowRestricted && !dowMatch) {
        return false;
    }
    return true;
}
