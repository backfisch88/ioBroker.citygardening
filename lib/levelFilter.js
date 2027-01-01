'use strict';

const { median } = require('./util');

const CONFIRM_VALUES = 6;
const INVALID_LIMIT = 10;
const FLIP_WINDOW_MS = 30 * 60000;
const FLIP_LIMIT = 4;
const FLIP_LOCK_MS = 60 * 60000;

/**
 * Filters a noisy level sensor.
 *
 * Single spikes are dropped. A real change (fast filling, water taken out) is accepted as soon as the
 * last raw values lie on one line. A sensor that keeps flipping between two values is reported as faulty.
 */
class LevelFilter {
    /**
     * @param {object} options - Filter settings
     * @param {number} options.min - Smallest valid raw value
     * @param {number} options.max - Largest valid raw value
     * @param {number} options.maxJump - Largest change between two accepted values
     * @param {number} options.size - Number of values for the median
     */
    constructor({ min, max, maxJump, size }) {
        this.min = min;
        this.max = max;
        this.maxJump = maxJump;
        this.size = size;
        this.values = [];
        this.recent = [];
        this.last = null;
        this.invalid = 0;
        this.jumps = [];
        this.faultUntil = 0;
    }

    /** Forgets all values, e.g. after the pump was running. */
    reset() {
        this.values = [];
        this.recent = [];
        this.last = null;
    }

    /**
     * Is the sensor regarded as broken?
     *
     * @param {number} now - Current time in ms
     * @returns {boolean} True if the readings must not be used
     */
    isFaulty(now) {
        return this.invalid >= INVALID_LIMIT || now < this.faultUntil;
    }

    /**
     * Adds a raw value.
     *
     * @param {number | null} raw - Sensor value
     * @param {number} now - Time of the value in ms
     * @returns {number | null} New filtered value, or null if the raw value was not accepted
     */
    push(raw, now) {
        if (raw === null || raw < this.min || raw > this.max) {
            this.invalid++;
            return null;
        }
        this.invalid = 0;
        this.recent.push(raw);
        if (this.recent.length > CONFIRM_VALUES) {
            this.recent.shift();
        }
        if (this.last !== null && Math.abs(raw - this.last) > this.maxJump) {
            if (!this.isOnLine()) {
                return null;
            }
            this.registerJump(this.last, raw, now);
            if (now < this.faultUntil) {
                return null;
            }
            this.values = [];
        }
        this.last = raw;
        this.values.push(raw);
        if (this.values.length > this.size) {
            this.values.shift();
        }
        return median(this.values);
    }

    /**
     * Checks whether the last raw values form one line, i.e. a stable level or steady filling.
     *
     * @returns {boolean} True if the new level is trustworthy
     */
    isOnLine() {
        const v = this.recent;
        const n = v.length;
        if (n < CONFIRM_VALUES) {
            return false;
        }
        const meanX = (n - 1) / 2;
        const meanY = v.reduce((a, b) => a + b, 0) / n;
        let num = 0;
        let den = 0;
        v.forEach((y, x) => {
            num += (x - meanX) * (y - meanY);
            den += (x - meanX) ** 2;
        });
        const slope = num / den;
        return v.every((y, x) => Math.abs(y - (meanY + slope * (x - meanX))) <= this.maxJump / 2);
    }

    /**
     * Remembers accepted jumps and detects flipping between two levels.
     *
     * @param {number} from - Level before
     * @param {number} to - Level after
     * @param {number} now - Current time in ms
     */
    registerJump(from, to, now) {
        this.jumps = this.jumps.filter(j => now - j.ts < FLIP_WINDOW_MS);
        this.jumps.push({ ts: now, from, to });
        let flips = 0;
        for (let i = 1; i < this.jumps.length; i++) {
            const a = this.jumps[i - 1];
            const b = this.jumps[i];
            if (Math.abs(a.from - b.to) <= this.maxJump && Math.abs(a.to - b.from) <= this.maxJump) {
                flips++;
            }
        }
        if (flips >= FLIP_LIMIT) {
            this.faultUntil = now + FLIP_LOCK_MS;
            this.jumps = [];
        }
    }
}

module.exports = { LevelFilter };
