'use strict';

const { daysBetween } = require('./util');

/** After so many mild days a new frost is worth a message again */
const MILD_DAYS = 14;
const MILD_DISTANCE = 3;

/**
 * Decides whether to warn about frost: once per cold spell, not every day of the winter.
 *
 * @param {object} input - Situation
 * @param {string} input.today - Day key
 * @param {number | null} input.minTemperature - Lowest temperature of the next 24 hours
 * @param {number} input.limit - Frost protection from this temperature
 * @param {string} input.lastCold - Last cold day, empty if there was none
 * @returns {{ lastCold: string; warn: boolean }} New last cold day and whether to warn
 */
function checkFrost({ today, minTemperature, limit, lastCold }) {
    if (minTemperature === null || minTemperature > limit + MILD_DISTANCE) {
        return { lastCold, warn: false };
    }
    const isNew = !lastCold || daysBetween(lastCold, today) > MILD_DAYS;
    if (minTemperature <= limit) {
        return { lastCold: today, warn: isNew };
    }
    return { lastCold: isNew ? lastCold : today, warn: false };
}

module.exports = { checkFrost };
