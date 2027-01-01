'use strict';

/**
 * Limits a number to a range.
 *
 * @param {number} value - Value to limit
 * @param {number} min - Lower bound
 * @param {number} max - Upper bound
 * @returns {number} Limited value
 */
function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
}

/**
 * Rounds a number.
 *
 * @param {number} value - Value to round
 * @param {number} [digits] - Number of decimals
 * @returns {number} Rounded value
 */
function round(value, digits = 2) {
    const f = 10 ** digits;
    return Math.round((value + Number.EPSILON) * f) / f;
}

/**
 * Median of a list of numbers.
 *
 * @param {number[]} values - Numbers, at least one
 * @returns {number} Median
 */
function median(values) {
    const sorted = values.slice().sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/**
 * Converts any state or config value to a finite number.
 *
 * @param {any} value - Raw value
 * @param {number | null} [fallback] - Returned if the value is not a number
 * @returns {any} Number or fallback
 */
function toNumber(value, fallback = null) {
    if (value === null || value === undefined || value === '' || typeof value === 'boolean') {
        return fallback;
    }
    const n = typeof value === 'number' ? value : Number(String(value).trim().replace(',', '.'));
    return Number.isFinite(n) ? n : fallback;
}

/**
 * Interprets switch values of different adapters (true, 1, "ON", "open", ...).
 *
 * @param {any} value - Raw value
 * @returns {boolean} Switch position
 */
function toBool(value) {
    if (typeof value === 'string') {
        return ['true', '1', 'on', 'open', 'opened', 'yes'].includes(value.trim().toLowerCase());
    }
    return !!value;
}

/**
 * Local calendar day as YYYY-MM-DD.
 *
 * @param {Date} date - Point in time
 * @returns {string} Day key
 */
function dayKey(date) {
    const p = n => String(n).padStart(2, '0');
    return `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}`;
}

/**
 * Same wall clock time, a number of calendar days later. Safe over DST changes.
 *
 * @param {Date} date - Start
 * @param {number} days - Days to add
 * @returns {Date} New date
 */
function addDays(date, days) {
    const d = new Date(date.getTime());
    d.setDate(d.getDate() + days);
    return d;
}

/**
 * Midnight of a day.
 *
 * @param {Date} date - Point in time
 * @returns {Date} Start of this day
 */
function startOfDay(date) {
    return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

/**
 * Number of calendar days between two day keys.
 *
 * @param {string} from - Earlier day, YYYY-MM-DD
 * @param {string} to - Later day, YYYY-MM-DD
 * @returns {number} Days
 */
function daysBetween(from, to) {
    return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000);
}

/**
 * Local date and time as YYYY-MM-DD HH:mm.
 *
 * @param {Date} date - Point in time
 * @returns {string} Formatted value
 */
function formatDateTime(date) {
    const p = n => String(n).padStart(2, '0');
    return `${dayKey(date)} ${p(date.getHours())}:${p(date.getMinutes())}`;
}

/**
 * Reads dates written by users: timestamp, YYYY-MM-DD, YYYY-MM-DD HH:mm or DD.MM.YYYY [HH:mm].
 *
 * @param {any} value - Raw value
 * @returns {Date | null} Date or null
 */
function parseDate(value) {
    if (value === null || value === undefined || value === '' || typeof value === 'boolean') {
        return null;
    }
    if (typeof value === 'number' || /^\d{12,}$/.test(String(value))) {
        const d = new Date(Number(value));
        return isNaN(d.getTime()) ? null : d;
    }
    const text = String(value).trim();
    const iso = text.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T ](\d{1,2}):(\d{2}))?/);
    const de = text.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})(?:,? (\d{1,2}):(\d{2}))?/);
    if (!iso && !de) {
        return null;
    }
    const [y, m, d, h, min] = iso
        ? [iso[1], iso[2], iso[3], iso[4], iso[5]]
        : [de?.[3], de?.[2], de?.[1], de?.[4], de?.[5]];
    const date = new Date(Number(y), Number(m) - 1, Number(d), Number(h || 0), Number(min || 0));
    return date.getMonth() === Number(m) - 1 ? date : null;
}

/**
 * Human readable duration.
 *
 * @param {number} seconds - Duration
 * @returns {string} e.g. "2:05 min" or "45 s"
 */
function formatSeconds(seconds) {
    const s = Math.max(0, Math.round(seconds));
    return s < 60 ? `${s} s` : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')} min`;
}

module.exports = {
    clamp,
    round,
    median,
    toNumber,
    toBool,
    dayKey,
    addDays,
    startOfDay,
    daysBetween,
    formatDateTime,
    parseDate,
    formatSeconds,
};
