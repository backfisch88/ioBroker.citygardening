'use strict';

const { zoneDuration } = require('./duration');
const { isActiveOn } = require('./schedule');
const { addDays, round } = require('./util');

/**
 * Estimates the consumption of tomorrow for every zone.
 *
 * @param {object} input - Situation
 * @param {any[]} input.zones - Active zones, each with learner, maxSeconds and growthFactor
 * @param {import('./types').ScheduleRow[]} input.schedule - Schedule
 * @param {Date} input.now - Now
 * @param {number | null} input.maxTemperature - Maximum temperature of tomorrow
 * @param {number} input.weatherFactor - Evaporation factor of tomorrow
 * @param {number} input.evaporation - Evaporation per day in mm
 * @param {number} input.vacationFactor - 1 or less
 * @param {boolean} [input.heatBoost] - Longer runtime on very hot days
 * @returns {Record<string, number>} Liters per zone
 */
function estimateZones({
    zones,
    schedule,
    now,
    maxTemperature,
    weatherFactor,
    evaporation,
    vacationFactor,
    heatBoost,
}) {
    const tomorrow = addDays(now, 1);
    /** @type {Record<string, number>} */
    const result = {};
    for (const zone of zones) {
        const growth = zone.growthFactor ?? 1;
        let liters = 0;
        result[zone.id] = 0;
        const rows = schedule.filter(
            row =>
                row.zones.includes(zone.id) &&
                isActiveOn({ ...row, everyDays: 1 }, schedule, tomorrow, false, undefined) &&
                (row.minTemperature === null || maxTemperature === null || maxTemperature >= row.minTemperature),
        );
        if (!rows.length) {
            continue;
        }
        if (zone.control === 'combined') {
            const normal = (zone.baseSeconds * zone.runsPerDay * zone.learner.flow) / 60000;
            const share = zone.evaporation ? zone.evaporation / zone.normalEvaporation : weatherFactor;
            result[zone.id] = round(normal * share * growth * vacationFactor, 3);
            continue;
        }
        if (zone.control === 'calculated') {
            const mm = (zone.evaporation ?? evaporation) * zone.plantFactor * growth;
            result[zone.id] = round(mm * zone.area * vacationFactor, 3);
            continue;
        }
        for (const row of rows) {
            const { seconds } = zoneDuration({
                zone,
                maxSeconds: zone.maxSeconds,
                flow: zone.learner.flow,
                weatherFactor,
                maxTemperature,
                vacationFactor,
                growth,
                heatBoost,
                moisture: null,
                rowFactor: row.factor,
                fixedSeconds: row.fixedSeconds,
            });
            liters += (seconds * zone.learner.flow) / 60000 / row.everyDays;
        }
        result[zone.id] = round(liters, 3);
    }
    return result;
}

/**
 * Consumption per day to calculate with. A hot day is not underestimated, and neither is what was really used.
 *
 * @param {number} tomorrow - Estimated consumption of tomorrow
 * @param {number[]} lastDays - Consumption of the last days
 * @returns {number} Liters per day, 0 if there is none
 */
function dailyNeed(tomorrow, lastDays) {
    const average = lastDays.length >= 3 ? lastDays.reduce((a, b) => a + b, 0) / lastDays.length : 0;
    const need = Math.max(tomorrow, average);
    return need < 0.05 ? 0 : need;
}

module.exports = { estimateZones, dailyNeed };
