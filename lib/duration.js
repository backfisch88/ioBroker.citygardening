'use strict';

const { clamp } = require('./util');
const { MIN_DEMAND } = require('./demand');

const MIN_RUNTIME = 5;
const HEAT_TEMPERATURE = 35;
const HEAT_FACTOR = 1.25;

/**
 * Decides how long a zone has to run.
 *
 * @param {import('./types').DurationInput} input - Situation
 * @returns {{ seconds: number; reason: 'fixed' | 'weather' | 'moisture' | 'demand' | 'moist' }} Seconds, 0 if no water is needed
 */
function zoneDuration(input) {
    const { zone, maxSeconds, flow, moisture, force } = input;
    const limit = s => Math.round(clamp(s, MIN_RUNTIME, maxSeconds));
    const usesMoisture = (zone.control === 'calculated' || zone.control === 'sensor') && moisture !== null;
    if (usesMoisture && !force && moisture >= zone.moistureStart) {
        return { seconds: 0, reason: 'moist' };
    }
    if (input.fixedSeconds) {
        return { seconds: limit(input.fixedSeconds), reason: 'fixed' };
    }
    if (zone.control === 'combined') {
        const demand = input.demand ?? 0;
        if (demand < MIN_DEMAND && !force) {
            return { seconds: 0, reason: 'moist' };
        }
        if (demand >= MIN_DEMAND) {
            const seconds = zone.baseSeconds * (input.runsPerDay || 1) * demand * input.vacationFactor;
            return { seconds: limit(seconds), reason: 'demand' };
        }
    }
    if (zone.control === 'calculated' && moisture !== null) {
        const liters = (Math.max(0, zone.moistureTarget - moisture) / 100) * zone.soilStorage * zone.area;
        const seconds = flow > 0 ? (liters * 60000 * input.vacationFactor) / flow : 0;
        if (seconds >= MIN_RUNTIME) {
            return { seconds: limit(seconds), reason: 'moisture' };
        }
        if (!force) {
            return { seconds: 0, reason: 'moist' };
        }
    }
    const heat =
        input.heatBoost !== false && input.maxTemperature !== null && input.maxTemperature >= HEAT_TEMPERATURE
            ? HEAT_FACTOR
            : 1;
    const need = input.weatherFactor * heat * (input.growth ?? 1);
    const seconds = zone.baseSeconds * need * input.vacationFactor * (input.rowFactor || 1);
    return { seconds: limit(seconds), reason: 'weather' };
}

/**
 * New soil moisture after evaporation, rain and watering.
 *
 * @param {any} zone - Zone settings
 * @param {number} moisture - Current moisture in %
 * @param {object} change - What happened
 * @param {number} [change.evaporation] - Reference evaporation in mm
 * @param {number} [change.rain] - Rain in mm
 * @param {number} [change.liters] - Watering in liters
 * @returns {number} Moisture in %
 */
function updateMoisture(zone, moisture, { evaporation = 0, rain = 0, liters = 0 }) {
    const mm = liters / zone.area + (zone.rainExposed ? rain : 0) - evaporation * zone.plantFactor;
    return clamp(moisture + (mm / zone.soilStorage) * 100, 0, 100);
}

module.exports = { zoneDuration, updateMoisture, MIN_RUNTIME };
