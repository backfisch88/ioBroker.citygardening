'use strict';

/**
 * Water demand over the life of the plants, 1 is fully grown.
 *
 * The curves follow the crop coefficients of FAO-56: a young plant needs about half, ripening fruit needs less again.
 */
const CURVES = {
    vegetables: { start: 0.5, young: 20, grown: 70, ripe: 120, end: 150, last: 0.7 },
    flowers: { start: 0.6, young: 10, grown: 45, ripe: 150, end: 170, last: 0.8 },
    herbs: { start: 0.7, young: 10, grown: 40, ripe: 150, end: 170, last: 0.8 },
};
/** Later the plants are gone or resting */
const SEASON_DAYS = 240;

/**
 * Share of the full water demand on a day.
 *
 * @param {string} kind - Kind of the plants, none for a constant demand
 * @param {number} planted - Day of planting as month * 100 + day
 * @param {Date} date - Day
 * @returns {number} 0.5 to 1
 */
function growthFactor(kind, planted, date) {
    const curve = CURVES[/** @type {keyof typeof CURVES} */ (kind)];
    if (!curve) {
        return 1;
    }
    const plantedIn = year => Date.UTC(year, Math.floor(planted / 100) - 1, planted % 100);
    const today = Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
    const year = date.getFullYear();
    const last = plantedIn(year) <= today ? plantedIn(year) : plantedIn(year - 1);
    const days = (today - last) / 86400000;
    const between = (from, to, a, b) => a + ((days - from) / (to - from)) * (b - a);
    if (days > SEASON_DAYS || days <= curve.young) {
        return curve.start;
    }
    if (days < curve.grown) {
        return between(curve.young, curve.grown, curve.start, 1);
    }
    if (days <= curve.ripe) {
        return 1;
    }
    return days < curve.end ? between(curve.ripe, curve.end, 1, curve.last) : curve.last;
}

module.exports = { growthFactor };
