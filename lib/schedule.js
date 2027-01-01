'use strict';

const SunCalc = require('suncalc');
const { dayKey, addDays, daysBetween } = require('./util');

/**
 * Parses HH:mm.
 *
 * @param {any} text - Time text
 * @returns {number | null} Minutes since midnight
 */
function parseTime(text) {
    const m = String(text ?? '')
        .trim()
        .match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/);
    if (!m || Number(m[1]) > 23 || Number(m[2]) > 59) {
        return null;
    }
    return Number(m[1]) * 60 + Number(m[2]);
}

/**
 * Point in time at which a row starts on a given day.
 *
 * @param {import('./types').ScheduleRow} row - Schedule row
 * @param {Date} day - Any time of the day
 * @param {import('./types').Location | null} location - Needed for sunrise and sunset
 * @returns {Date | null} Start or null if there is none
 */
function startTime(row, day, location) {
    const atMinutes = min => new Date(day.getFullYear(), day.getMonth(), day.getDate(), Math.floor(min / 60), min % 60);
    if (row.type === 'time') {
        const min = parseTime(row.time);
        return min === null ? null : atMinutes(min);
    }
    if (!location) {
        return null;
    }
    const noon = new Date(day.getFullYear(), day.getMonth(), day.getDate(), 12);
    const sun = SunCalc.getTimes(noon, location.latitude, location.longitude)[row.type];
    if (!sun || isNaN(sun.getTime())) {
        return null;
    }
    const moved = new Date(sun.getTime() + row.offset * 60000);
    let start = atMinutes(moved.getHours() * 60 + moved.getMinutes());
    if (dayKey(moved) !== dayKey(day)) {
        start = atMinutes(moved < day ? 0 : 1439);
    }
    const before = parseTime(row.notBefore);
    const after = parseTime(row.notAfter);
    if (before !== null && start < atMinutes(before)) {
        start = atMinutes(before);
    }
    if (after !== null && start > atMinutes(after)) {
        start = atMinutes(after);
    }
    return start;
}

/**
 * Does the row apply to this weekday?
 *
 * @param {import('./types').ScheduleRow} row - Schedule row
 * @param {Date} day - Any time of the day
 * @param {boolean} isHoliday - Public holiday
 * @returns {boolean} True if it applies
 */
function matchesDay(row, day, isHoliday) {
    if (!row.days.length) {
        return true;
    }
    if (isHoliday && row.days.includes('holiday')) {
        return true;
    }
    return row.days.includes(String(day.getDay() || 7));
}

/**
 * Checks weekday, holiday and the distance to the last start.
 *
 * @param {import('./types').ScheduleRow} row - Schedule row
 * @param {import('./types').ScheduleRow[]} all - All rows
 * @param {Date} day - Any time of the day
 * @param {boolean} isHoliday - Public holiday
 * @param {string | undefined} lastDay - Day of the last start of this row
 * @returns {boolean} True if the row is active on this day
 */
function isActiveOn(row, all, day, isHoliday, lastDay) {
    if (!matchesDay(row, day, isHoliday)) {
        return false;
    }
    if (isHoliday && row.days.length && !row.days.includes('holiday')) {
        // a zone with its own plan for holidays does not follow the weekday plan on that day
        const hasHolidayPlan = all.some(r => r.days.includes('holiday') && r.zones.some(z => row.zones.includes(z)));
        if (hasHolidayPlan) {
            return false;
        }
    }
    if (row.everyDays > 1 && lastDay) {
        return daysBetween(lastDay, dayKey(day)) >= row.everyDays;
    }
    return true;
}

/**
 * Rows whose start time lies in the interval (from, to].
 *
 * @param {import('./types').ScheduleRow[]} rows - Schedule rows
 * @param {object} context - Current situation
 * @param {Date} context.from - Time of the last check
 * @param {Date} context.to - Now
 * @param {import('./types').Location | null} context.location - Location for the sun times
 * @param {boolean} context.isHoliday - Public holiday today
 * @param {Record<string, string>} context.lastDays - Day of the last start per row key
 * @returns {import('./types').ScheduleRow[]} Rows to start now
 */
function dueRows(rows, { from, to, location, isHoliday, lastDays }) {
    return rows.filter(row => {
        const start = startTime(row, to, location);
        return !!start && start > from && start <= to && isActiveOn(row, rows, to, isHoliday, lastDays[row.key]);
    });
}

/**
 * Next planned start of a zone.
 *
 * @param {import('./types').ScheduleRow[]} rows - Schedule rows
 * @param {string} zoneId - Zone
 * @param {object} context - Current situation
 * @param {Date} context.now - Now
 * @param {import('./types').Location | null} context.location - Location for the sun times
 * @param {boolean} context.isHoliday - Public holiday today
 * @param {Record<string, string>} context.lastDays - Day of the last start per row key
 * @param {(date: Date) => boolean} [context.isPaused] - Starts to leave out
 * @param {(row: import('./types').ScheduleRow, day: number) => boolean} [context.isSkipped] - Known reasons against a row, day 0 is today
 * @returns {{ row: import('./types').ScheduleRow; start: Date } | null} Next start within 31 days
 */
function nextStart(rows, zoneId, { now, location, isHoliday, lastDays, isPaused, isSkipped }) {
    for (let d = 0; d <= 31; d++) {
        const day = addDays(new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12), d);
        /** @type {{ row: import('./types').ScheduleRow; start: Date } | null} */
        let best = null;
        for (const row of rows) {
            if (!row.zones.includes(zoneId) || isSkipped?.(row, d)) {
                continue;
            }
            const start = startTime(row, day, location);
            if (!start || start <= now || isPaused?.(start) || (best && best.start <= start)) {
                continue;
            }
            if (isActiveOn(row, rows, day, d === 0 && isHoliday, lastDays[row.key])) {
                best = { row, start };
            }
        }
        if (best) {
            return best;
        }
    }
    return null;
}

/**
 * Position of the sun.
 *
 * @param {Date} date - Point in time
 * @param {import('./types').Location} location - Location
 * @returns {{ azimuth: number; altitude: number }} Degrees, azimuth clockwise from north
 */
function sunPosition(date, location) {
    return SunCalc.getPosition(date, location.latitude, location.longitude);
}

module.exports = { parseTime, startTime, isActiveOn, dueRows, nextStart, sunPosition };
