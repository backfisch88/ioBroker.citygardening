'use strict';

const { clamp } = require('./util');

/** Converts sensor readings to usable liters. Usable means: what the pump can really take out. */
class BarrelModel {
    /**
     * @param {import('./types').BarrelConfig} config - Barrel settings
     */
    constructor(config) {
        this.config = config;
        this.hasGeometry = config.levelType === 'distance' || config.levelType === 'height';
        if (this.hasGeometry) {
            const byDistance = config.levelType === 'distance';
            this.minHeight = Math.max(0, byDistance ? this.heightOf(config.distanceEmpty) : config.heightEmpty);
            this.maxHeight = Math.max(
                this.minHeight,
                byDistance ? this.heightOf(config.distanceFull) : config.heightFull,
            );
            this.emptyVolume = this.volumeAt(this.minHeight);
            this.capacity = Math.max(0, this.volumeAt(this.maxHeight) - this.emptyVolume);
        } else {
            this.minHeight = 0;
            this.maxHeight = 0;
            this.emptyVolume = 0;
            this.capacity = Math.max(0, config.capacity || 0);
        }
    }

    /**
     * Water height for a sensor reading.
     *
     * @param {number} reading - Sensor value in cm
     * @returns {number} Height above the bottom in cm
     */
    heightOf(reading) {
        const c = this.config;
        return c.levelType === 'distance' ? c.sensorToBottom - reading + c.sensorOffset : reading + c.sensorOffset;
    }

    /**
     * Geometric volume below a water height.
     *
     * @param {number} height - Water height in cm
     * @returns {number} Liters
     */
    volumeAt(height) {
        const c = this.config;
        const h = Math.max(0, height);
        if (c.shape === 'table') {
            return interpolate(c.table, h);
        }
        if (c.shape === 'box') {
            return (c.length * c.width * h) / 1000;
        }
        // truncated cone, a cylinder is the special case of equal diameters
        const r0 = c.diameterBottom / 2;
        const rTop = (c.diameterTop || c.diameterBottom) / 2;
        const r = c.barrelHeight > 0 ? r0 + ((rTop - r0) * h) / c.barrelHeight : r0;
        return (Math.PI * h * (r0 * r0 + r0 * r + r * r)) / 3000;
    }

    /**
     * Usable liters for a sensor reading.
     *
     * @param {number} reading - Filtered sensor value
     * @returns {number} Liters between 0 and the capacity
     */
    usableLiters(reading) {
        if (this.hasGeometry) {
            return clamp(this.volumeAt(this.heightOf(reading)) - this.emptyVolume, 0, this.capacity);
        }
        if (this.config.levelType === 'percent') {
            return (clamp(reading, 0, 100) / 100) * this.capacity;
        }
        return clamp(reading, 0, this.capacity || Infinity);
    }

    /**
     * Fill level of the usable range.
     *
     * @param {number} liters - Usable liters
     * @returns {number} 0 to 100
     */
    percent(liters) {
        return this.capacity > 0 ? clamp((liters / this.capacity) * 100, 0, 100) : 0;
    }
}

/**
 * Linear interpolation in a calibration table. Extrapolates above the last point with the last slope.
 *
 * @param {{ cm: number; l: number }[]} table - Points sorted by height
 * @param {number} height - Water height in cm
 * @returns {number} Liters
 */
function interpolate(table, height) {
    if (!table.length) {
        return 0;
    }
    const points = table[0].cm > 0 ? [{ cm: 0, l: 0 }, ...table] : table;
    if (points.length === 1) {
        return points[0].l;
    }
    let i = points.findIndex(p => p.cm >= height);
    if (i === -1) {
        i = points.length - 1;
    }
    i = Math.max(1, i);
    const a = points[i - 1];
    const b = points[i];
    return Math.max(0, a.l + ((height - a.cm) / (b.cm - a.cm)) * (b.l - a.l));
}

module.exports = { BarrelModel };
