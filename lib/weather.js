'use strict';

const { clamp } = require('./util');

const SOLAR_CONSTANT = 1367;
const DEFAULT_CLOUD_FACTOR = 0.6;
const DEFAULT_WIND = 1;
const LUX_PER_WATT = 120;
/** Evaporation of a normal summer day in mm, gives the factor 1 */
const REFERENCE_ET = 4;

/**
 * Simple evaporation factor from temperature and humidity.
 *
 * @param {number} temperature - Mean of current and maximum temperature in °C
 * @param {number} humidity - Relative humidity in %
 * @returns {number} 0.7 to 1.4
 */
function dryAirFactor(temperature, humidity) {
    const dryness = (1 - clamp(humidity, 1, 100) / 100) * (temperature / 30);
    if (dryness < 0.3) {
        return 0.7;
    }
    if (dryness < 0.6) {
        return 1;
    }
    return dryness < 0.9 ? 1.2 : 1.4;
}

/**
 * Saturation vapour pressure.
 *
 * @param {number} temperature - Temperature in °C
 * @returns {number} Pressure in kPa
 */
function saturation(temperature) {
    return 0.6108 * Math.exp((17.27 * temperature) / (temperature + 237.3));
}

/**
 * Solar radiation of a clear sky.
 *
 * @param {number} altitude - Sun altitude in degrees
 * @returns {number} Radiation in W/m²
 */
function clearSkyRadiation(altitude) {
    return altitude > 0 ? 0.75 * SOLAR_CONSTANT * Math.sin((altitude * Math.PI) / 180) : 0;
}

/**
 * Reference evapotranspiration for one hour, Penman-Monteith after FAO-56, equation 53.
 *
 * @param {object} input - Weather values
 * @param {number} input.temperature - Temperature in °C
 * @param {number} input.humidity - Relative humidity in %
 * @param {number | null} [input.wind] - Wind speed in m/s, a light breeze is used if unknown
 * @param {number | null} [input.radiation] - Solar radiation in W/m², estimated from the sun if unknown
 * @param {number} input.clearSky - Radiation of a clear sky in W/m²
 * @param {number} [input.received] - Radiation that reaches the plants in W/m², if it differs
 * @returns {number} Evaporation in mm per hour
 */
function evaporationPerHour({ temperature, humidity, wind, radiation, clearSky, received }) {
    const toMj = 0.0036;
    const t = clamp(temperature, -20, 50);
    const u = clamp(wind ?? DEFAULT_WIND, 0, 20);
    const rs = (radiation ?? clearSky * DEFAULT_CLOUD_FACTOR) * toMj;
    const rso = clearSky * toMj;
    const es = saturation(t);
    const ea = es * (clamp(humidity, 1, 100) / 100);
    const delta = (4098 * es) / (t + 237.3) ** 2;
    const gamma = 0.0674;
    const cloudiness = rso > 0.05 ? clamp(rs / rso, 0.3, 1) : 0.6;
    const longwave = 2.043e-10 * (t + 273.16) ** 4 * (0.34 - 0.14 * Math.sqrt(ea)) * (1.35 * cloudiness - 0.35);
    const net = 0.77 * (received === undefined ? rs : received * toMj) - longwave;
    const ground = net > 0 ? 0.1 * net : 0.5 * net;
    const et =
        (0.408 * delta * (net - ground) + gamma * (37 / (t + 273)) * u * (es - ea)) / (delta + gamma * (1 + 0.34 * u));
    return Math.max(0, et);
}

/** Sums up the evaporation of the last 24 hours. */
class EvaporationLog {
    /**
     * @param {{ h: number; mm: number }[]} [buckets] - Saved hours
     */
    constructor(buckets = []) {
        this.buckets = Array.isArray(buckets) ? buckets : [];
    }

    /**
     * @param {number} mm - Evaporation since the last call
     * @param {number} now - Current time in ms
     */
    add(mm, now) {
        const h = Math.floor(now / 3600000);
        this.buckets = this.buckets.filter(b => b.h > h - 24);
        const bucket = this.buckets.find(b => b.h === h);
        if (bucket) {
            bucket.mm += mm;
        } else {
            this.buckets.push({ h, mm });
        }
    }

    /**
     * @returns {number | null} mm in 24 hours, null as long as less than 20 hours are known
     */
    get daily() {
        return this.buckets.length >= 20 ? this.buckets.reduce((sum, b) => sum + b.mm, 0) : null;
    }
}

/**
 * Converts the evaporation of a day to a runtime factor.
 *
 * @param {number} mm - Evaporation per day
 * @returns {number} 0.6 to 1.6
 */
function evaporationFactor(mm) {
    return clamp(mm / REFERENCE_ET, 0.6, 1.6);
}

module.exports = {
    dryAirFactor,
    clearSkyRadiation,
    evaporationPerHour,
    evaporationFactor,
    EvaporationLog,
    DEFAULT_CLOUD_FACTOR,
    LUX_PER_WATT,
};
