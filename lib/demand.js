'use strict';

const { clearSkyRadiation, evaporationPerHour, DEFAULT_CLOUD_FACTOR } = require('./weather');
const { zoneRadiation } = require('./sunlight');
const { sunPosition } = require('./schedule');
const { clamp } = require('./util');

/** Less than this share of a normal day is not worth a start */
const MIN_DEMAND = 0.15;
/** The soil cannot dry out further than this, in normal days */
const MAX_DEMAND = 3;
const NORMAL_TEMPERATURE = 22;

/**
 * Evaporation of a normal summer day at a zone. The basic duration is made for such a day.
 *
 * @param {import('./types').SunWindow | null} window - Sun on the zone
 * @param {import('./types').Location | null} location - Location
 * @returns {number} Evaporation in mm
 */
function normalEvaporation(window, location) {
    const month = location && location.latitude < 0 ? 0 : 6;
    let sum = 0;
    for (let hour = 0; hour < 24; hour++) {
        const sun = location ? sunPosition(new Date(Date.UTC(2026, month, 15, hour, 30)), location) : null;
        const clearSky = sun ? clearSkyRadiation(sun.altitude) : 300;
        const radiation = clearSky * DEFAULT_CLOUD_FACTOR;
        const localHour = location ? hour + location.longitude / 15 : hour;
        sum += evaporationPerHour({
            temperature: NORMAL_TEMPERATURE - 5 * Math.cos(((localHour - 3) * Math.PI) / 12),
            humidity: 60,
            radiation,
            clearSky,
            received: sun ? zoneRadiation(window, sun, radiation, clearSky) : radiation,
        });
    }
    return sum;
}

/**
 * How many basic durations does the schedule deliver on a normal summer day?
 *
 * @param {import('./types').ScheduleRow[]} schedule - Start times
 * @param {string} zoneId - Zone
 * @returns {number} Sum of the factors, 1 without any start time
 */
function normalRuns(schedule, zoneId) {
    const sum = schedule
        .filter(
            row =>
                row.zones.includes(zoneId) &&
                !row.once &&
                !row.fixedSeconds &&
                (row.minTemperature === null || row.minTemperature <= NORMAL_TEMPERATURE + 5),
        )
        .reduce((total, row) => {
            const weekdays = row.days.filter(day => day !== 'holiday').length;
            const share = row.days.length ? weekdays / 7 : 1;
            return total + (row.factor * share) / row.everyDays;
        }, 0);
    return sum || 1;
}

/**
 * Changes the water demand of a zone.
 *
 * @param {number} demand - Demand in normal days
 * @param {number} change - Evaporation (positive), rain or watering (negative) in normal days
 * @returns {number} New demand
 */
function updateDemand(demand, change) {
    return clamp(demand + change, 0, MAX_DEMAND);
}

module.exports = { normalEvaporation, normalRuns, updateDemand, MIN_DEMAND };
