'use strict';

const { LevelFilter } = require('./levelFilter');
const { clamp, median, round } = require('./util');

const QUICK_VALUES = 3;
const MIN_RISE_VALUES = 5;
const RISE_WINDOW_MS = 10 * 60000;
const RISE_PERCENT = 1;

/**
 * Knows how much water is in the barrel, either from a sensor or by counting the consumption.
 */
class Barrel {
    /**
     * @param {import('./barrelModel').BarrelModel} model - Geometry
     * @param {object} options - Settings
     * @param {number} options.min - Smallest valid sensor value
     * @param {number} options.max - Largest valid sensor value
     * @param {number} options.maxJump - Largest step between two sensor values
     * @param {number} options.filterSize - Number of values for the median
     * @param {number} options.overflowPercent - Overflow warning
     * @param {number | null} [saved] - Last known liters
     */
    constructor(model, options, saved = null) {
        this.model = model;
        this.options = options;
        this.hasSensor = model.config.levelType !== 'none';
        this.filter = new LevelFilter({
            min: options.min,
            max: options.max,
            maxJump: options.maxJump,
            size: options.filterSize,
        });
        /** Usable liters, null if unknown */
        this.liters = typeof saved === 'number' ? clamp(saved, 0, model.capacity || Infinity) : null;
        this.filtered = null;
        this.quick = [];
        this.overflow = false;
        this.lastReading = 0;
    }

    /**
     * @returns {number | null} Fill level in %
     */
    get percent() {
        return this.liters === null || !this.model.capacity ? null : round(this.model.percent(this.liters), 0);
    }

    /**
     * Fast fill level from the last few raw values, used while water is running in.
     *
     * @returns {number | null} Fill level in %
     */
    get quickPercent() {
        const last = this.quick.slice(-QUICK_VALUES);
        return last.length === QUICK_VALUES ? median(last.map(q => q.percent)) : null;
    }

    /**
     * Takes over a sensor value.
     *
     * @param {number | null} raw - Sensor value
     * @param {number} now - Time in ms
     * @param {boolean} [onlyRise] - Ignore values below the current level, e.g. while it rains
     * @returns {boolean} True if the level has been updated
     */
    addReading(raw, now, onlyRise = false) {
        const filtered = this.filter.push(raw, now);
        if (raw !== null && raw >= this.options.min && raw <= this.options.max) {
            this.lastReading = now;
            this.quick.push({ ts: now, percent: this.model.percent(this.model.usableLiters(raw)) });
            this.quick = this.quick.filter(q => now - q.ts <= RISE_WINDOW_MS).slice(-200);
        }
        if (filtered === null || this.filter.isFaulty(now)) {
            return false;
        }
        const liters = this.model.usableLiters(filtered);
        // a rise needs several values, a single wrong one must not push the level up for good
        const tooFew = this.filter.values.length < Math.min(MIN_RISE_VALUES, this.options.filterSize);
        if (onlyRise && this.liters !== null && (liters < this.liters || tooFew)) {
            return false;
        }
        this.filtered = filtered;
        this.liters = liters;
        return true;
    }

    /**
     * Detects an overflow threat: the level is high and still rising.
     *
     * @param {number} now - Time in ms
     * @returns {boolean} True exactly once per filling
     */
    checkOverflow(now) {
        const percent = this.quickPercent;
        if (percent === null || this.filter.isFaulty(now)) {
            return false;
        }
        if (percent < this.options.overflowPercent - 5) {
            this.overflow = false;
            return false;
        }
        if (this.overflow || percent < this.options.overflowPercent || this.rise < RISE_PERCENT) {
            return false;
        }
        this.overflow = true;
        return true;
    }

    /**
     * @returns {number} Rise of the level within the last 10 minutes in %
     */
    get rise() {
        const percent = this.quickPercent;
        if (percent === null || this.quick.length <= QUICK_VALUES) {
            return 0;
        }
        return percent - median(this.quick.slice(0, QUICK_VALUES).map(q => q.percent));
    }

    /** Starts over with fresh sensor values, e.g. because the water was moving. */
    restartFilter() {
        this.filter.reset();
        this.quick = [];
    }

    /**
     * Books water taken out by a pump.
     *
     * @param {number} liters - Consumption
     */
    consume(liters) {
        if (this.liters !== null) {
            this.liters = Math.max(0, this.liters - liters);
        }
    }

    /** The user has filled the barrel. */
    setFull() {
        if (this.model.capacity) {
            this.liters = this.model.capacity;
        }
        this.overflow = false;
    }

    /**
     * Sets the level by hand.
     *
     * @param {number} liters - Usable liters
     */
    setLiters(liters) {
        this.liters = clamp(liters, 0, this.model.capacity || Infinity);
    }
}

module.exports = { Barrel };
