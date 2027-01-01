'use strict';

const { round } = require('./util');

/** Forecasts are often too optimistic, so only this share of the rain is counted on */
const RAIN_TRUST = 0.7;
const MAX_DAYS = 365;
/** A zone never gets less than this */
const MIN_SHARE = { high: 0.7, normal: 0.5, low: 0.3 };

/**
 * How long does the water last, including the rain that is expected?
 *
 * @param {object} input - Situation
 * @param {number} input.liters - Usable liters now
 * @param {number} input.need - Consumption per day in liters
 * @param {number[]} [input.rain] - Expected water from rain in liters for the next days, each for 24 hours
 * @param {number} [input.capacity] - Usable capacity, 0 if unknown
 * @param {number} [input.limit] - Stop after this number of days
 * @returns {number} Days
 */
function lastsFor({ liters, need, rain = [], capacity = 0, limit = MAX_DAYS }) {
    let level = liters;
    for (let day = 0; day < limit; day++) {
        // the rain may come at the end of the day only
        if (level < need) {
            return day + Math.max(0, level) / need;
        }
        level += (rain[day] || 0) * RAIN_TRUST - need;
        if (capacity > 0) {
            level = Math.min(level, capacity);
        }
    }
    return limit;
}

/**
 * Divides the water if it does not last long enough. Important zones are reduced last.
 *
 * @param {object} input - Situation
 * @param {number | null} input.liters - Usable liters now
 * @param {{ id: string; need: number; priority: 'high' | 'normal' | 'low' }[]} input.zones - Zones with liters per day
 * @param {number[]} [input.rain] - Expected water from rain in liters
 * @param {number} [input.capacity] - Usable capacity
 * @param {number} input.days - The water has to last so long
 * @returns {{ share: number; zones: Record<string, number> }} Share of the normal amount, 1 if there is enough
 */
function divideWater({ liters, zones, rain, capacity, days }) {
    const total = zones.reduce((sum, z) => sum + z.need, 0);
    const enough = { share: 1, zones: Object.fromEntries(zones.map(z => [z.id, 1])) };
    if (liters === null || total <= 0) {
        return enough;
    }
    let percent = 100;
    while (
        percent > 0 &&
        lastsFor({ liters, need: (total * percent) / 100, rain, capacity, limit: Math.ceil(days) }) < days
    ) {
        percent--;
    }
    if (percent === 100) {
        return enough;
    }
    /** @type {Record<string, number>} */
    const shares = {};
    let left = (total * percent) / 100 - zones.reduce((sum, z) => sum + z.need * MIN_SHARE[z.priority], 0);
    for (const priority of /** @type {const} */ (['high', 'normal', 'low'])) {
        const group = zones.filter(z => z.priority === priority);
        const min = MIN_SHARE[priority];
        const wanted = group.reduce((sum, z) => sum + z.need * (1 - min), 0);
        const granted = wanted > 0 ? Math.min(1, Math.max(0, left) / wanted) : 0;
        left -= granted * wanted;
        group.forEach(z => (shares[z.id] = round(min + granted * (1 - min), 2)));
    }
    const given = zones.reduce((sum, z) => sum + z.need * shares[z.id], 0);
    return { share: round(given / total, 2), zones: shares };
}

module.exports = { lastsFor, divideWater };
