'use strict';

const { clamp } = require('./util');

const DIRECTIONS = { n: 0, ne: 45, e: 90, se: 135, s: 180, sw: 225, w: 270, nw: 315 };
/** A wall behind the zone hides half of the sky */
const SKY_VIEW = 0.5;

/**
 * Part of the sky in which the sun reaches a zone.
 *
 * @param {any} zone - Zone settings of the user
 * @param {(value: any, fallback: number, min: number, max: number) => number} num - Reads numbers
 * @returns {import('./types').SunWindow | null} Window, null for a zone in the open
 */
function sunWindow(zone, num) {
    const direction = String(zone.sunDirection || 'all');
    if (direction === 'custom') {
        return {
            from: num(zone.sunFrom, 90, 0, 360),
            to: num(zone.sunTo, 270, 0, 360),
            minAltitude: num(zone.sunMinAltitude, 0, 0, 90),
            maxAltitude: num(zone.sunMaxAltitude, 90, 0, 90),
            roofLight: num(zone.roofLight, 0, 0, 100) / 100,
        };
    }
    if (!(direction in DIRECTIONS)) {
        return null;
    }
    const middle = DIRECTIONS[/** @type {keyof typeof DIRECTIONS} */ (direction)];
    return {
        from: (middle + 270) % 360,
        to: (middle + 90) % 360,
        minAltitude: num(zone.sunMinAltitude, 0, 0, 90),
        maxAltitude: num(zone.sunMaxAltitude, 90, 0, 90),
        roofLight: num(zone.roofLight, 0, 0, 100) / 100,
    };
}

/**
 * Share of the direct sunlight that reaches the zone.
 *
 * @param {import('./types').SunWindow | null} window - Window of the zone
 * @param {{ azimuth: number; altitude: number }} sun - Position of the sun in degrees, azimuth clockwise from north
 * @returns {number} 1 for free sun, 0 for shade, something between under a translucent roof
 */
function directShare(window, sun) {
    if (sun.altitude <= 0) {
        return 0;
    }
    if (!window) {
        return 1;
    }
    const { from, to, minAltitude, maxAltitude, roofLight } = window;
    const inDirection =
        from <= to ? sun.azimuth >= from && sun.azimuth <= to : sun.azimuth >= from || sun.azimuth <= to;
    if (!inDirection || sun.altitude < minAltitude) {
        return 0;
    }
    return sun.altitude <= maxAltitude ? 1 : roofLight;
}

/**
 * Does the sun reach the zone?
 *
 * @param {import('./types').SunWindow | null} window - Window of the zone
 * @param {{ azimuth: number; altitude: number }} sun - Position of the sun in degrees
 * @returns {boolean} True for direct sun under a clear sky
 */
function isInSun(window, sun) {
    return directShare(window, sun) > 0;
}

/**
 * Share of the radiation that comes from the whole sky and not directly from the sun, after Erbs.
 *
 * @param {number} radiation - Radiation in the open
 * @param {number} clearSky - Radiation of a clear sky
 * @returns {number} 0.165 to 1
 */
function diffuseShare(radiation, clearSky) {
    if (clearSky <= 0) {
        return 1;
    }
    const k = clamp((0.75 * radiation) / clearSky, 0, 1);
    if (k <= 0.22) {
        return 1 - 0.09 * k;
    }
    return k > 0.8 ? 0.165 : 0.9511 - 0.1604 * k + 4.388 * k ** 2 - 16.638 * k ** 3 + 12.336 * k ** 4;
}

/**
 * Radiation that reaches the plants of a zone.
 *
 * @param {import('./types').SunWindow | null} window - Window of the zone
 * @param {{ azimuth: number; altitude: number }} sun - Position of the sun
 * @param {number} radiation - Radiation in the open in W/m²
 * @param {number} clearSky - Radiation of a clear sky in W/m²
 * @returns {number} Radiation in W/m²
 */
function zoneRadiation(window, sun, radiation, clearSky) {
    if (!window) {
        return radiation;
    }
    const diffuse = radiation * diffuseShare(radiation, clearSky);
    return diffuse * SKY_VIEW + (radiation - diffuse) * directShare(window, sun);
}

module.exports = { sunWindow, directShare, isInSun, zoneRadiation };
