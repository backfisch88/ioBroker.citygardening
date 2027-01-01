'use strict';

/**
 * Reads a day of the year such as 01.11. or 1.3.
 *
 * @param {any} text - User input DD.MM.
 * @returns {number | null} Month * 100 + day, comparable within a year
 */
function parseDay(text) {
    const match = String(text ?? '')
        .trim()
        .match(/^(\d{1,2})\.\s?(\d{1,2})\.?$/);
    if (!match) {
        return null;
    }
    const day = Number(match[1]);
    const month = Number(match[2]);
    const date = new Date(2024, month - 1, day);
    return month >= 1 && date.getMonth() === month - 1 && date.getDate() === day ? month * 100 + day : null;
}

/**
 * Is a date within a period that may include New Year? Both ends belong to it.
 *
 * @param {Date} date - Day to check
 * @param {number} from - First day
 * @param {number} to - Last day
 * @returns {boolean} True if it is inside
 */
function isInPeriod(date, from, to) {
    const day = (date.getMonth() + 1) * 100 + date.getDate();
    return from <= to ? day >= from && day <= to : day >= from || day <= to;
}

/**
 * Decides about the winter break, by date, by temperature or by both.
 *
 * With a date the break ends on its own after the last day. If the temperature counts too, it also has to be warm
 * enough. With the temperature alone there is only a hint in spring, because one warm day is no proof.
 *
 * @param {object} input - Situation
 * @param {Date} input.now - Now
 * @param {string} input.today - Day key of today
 * @param {{ from: number; to: number } | null} input.period - Winter break by date
 * @param {{ winter: number; spring: number } | null} input.limits - Winter break by temperature in °C
 * @param {number | null} input.maxTemperature - Maximum temperature of today
 * @param {boolean} input.southern - Southern hemisphere
 * @param {import('./types').SeasonState} input.state - Current state
 * @returns {{ state: import('./types').SeasonState; event: 'cold' | 'date' | 'over' | 'hint' | null }} New state and what happened
 */
function updateSeason({ now, today, period, limits, maxTemperature, southern, state }) {
    const next = { ...state };
    const inPeriod = !!period && isInPeriod(now, period.from, period.to);
    if (!inPeriod) {
        next.skipPeriod = false;
    }
    const month = southern ? ((now.getMonth() + 6) % 12) + 1 : now.getMonth() + 1;
    const isCold = !!limits && maxTemperature !== null && (month >= 10 || month <= 3) && maxTemperature < limits.winter;
    if (!next.winterBreak) {
        if (inPeriod && !next.skipPeriod) {
            return { state: { ...next, winterBreak: true, springHint: false }, event: 'date' };
        }
        if (isCold && next.endedOn !== today) {
            return { state: { ...next, winterBreak: true, springHint: false }, event: 'cold' };
        }
        return { state: next, event: null };
    }
    const isWarm = !limits || maxTemperature === null || maxTemperature >= limits.spring;
    if (period && !inPeriod && isWarm) {
        return { state: { ...next, winterBreak: false }, event: 'over' };
    }
    if (!period && limits && maxTemperature !== null && isWarm && month >= 2 && month <= 6 && !next.springHint) {
        return { state: { ...next, springHint: true }, event: 'hint' };
    }
    return { state: next, event: null };
}

module.exports = { parseDay, updateSeason };
