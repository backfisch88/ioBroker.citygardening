'use strict';

const { round } = require('./util');

const KEEP = 10;
const MIN_RAIN = 1;
const MIN_LITERS = 1;
const MAX_YIELD = 200;
/** Smallest rise that counts, below it is noise of the sensor */
const STEP = 0.5;
/** So much rain without any water is no coincidence */
const DRY_RAIN = 5;

/** Learns how many liters one millimeter of rain brings into the barrel. */
class RainYield {
    /**
     * @param {any} [saved] - Saved data
     */
    constructor(saved) {
        /** @type {{ l: number; mm: number }[]} */
        this.values = Array.isArray(saved?.values) ? saved.values : [];
        /** @type {{ start: number; startRain: number; top: number; topRain: number; rain: number; drawn: number; spoiled: boolean; endedAt: number } | null} */
        this.event = saved?.event || null;
    }

    /**
     * @returns {number | null} Liters per mm, null as long as nothing was learned
     */
    get litersPerMm() {
        const mm = this.values.reduce((sum, v) => sum + v.mm, 0);
        return mm > 0 ? this.values.reduce((sum, v) => sum + v.l, 0) / mm : null;
    }

    /**
     * Sets a value of the user.
     *
     * @param {number} litersPerMm - Yield, 0 to learn again
     */
    set(litersPerMm) {
        const l = Math.min(Math.max(litersPerMm, 0), MAX_YIELD);
        this.values = l > 0 ? [{ l: round(l * 5, 3), mm: 5 }] : [];
    }

    /**
     * It starts to rain.
     *
     * @param {number} liters - Level
     * @param {number} rain - Total of the rain so far in mm
     */
    start(liters, rain) {
        this.event = {
            start: liters,
            startRain: rain,
            top: liters,
            topRain: rain,
            rain,
            drawn: 0,
            spoiled: false,
            endedAt: 0,
        };
    }

    /**
     * Follows the level. Only the time until the last rise counts, because a full barrel takes no more water.
     *
     * @param {number} liters - Level
     * @param {number} rain - Total of the rain so far in mm
     */
    update(liters, rain) {
        const { event } = this;
        if (!event) {
            return;
        }
        event.rain = rain;
        const gross = liters + event.drawn;
        if (gross >= event.top + STEP) {
            event.top = gross;
            event.topRain = rain;
        }
    }

    /**
     * Water was pumped out while it rains.
     *
     * @param {number} liters - Consumption
     */
    addDrawn(liters) {
        if (this.event) {
            this.event.drawn += liters;
        }
    }

    /** The barrel is also filled in another way, so this rain proves nothing. */
    spoil() {
        if (this.event) {
            this.event.spoiled = true;
        }
    }

    /**
     * Evaluates the rain.
     *
     * @param {number} capacity - Usable capacity in liters, 0 if unknown
     * @returns {{ result: 'learned' | 'dry' | 'ignored'; liters: number; rain: number }} Result
     */
    finish(capacity) {
        const { event } = this;
        this.event = null;
        if (!event || event.spoiled) {
            return { result: 'ignored', liters: 0, rain: 0 };
        }
        const liters = event.top - event.start;
        const rain = event.topRain - event.startRain;
        const total = event.rain - event.startRain;
        if (liters < MIN_LITERS) {
            const hadSpace = capacity > 0 && event.start < capacity * 0.7;
            const isDry = hadSpace && total >= DRY_RAIN && (this.litersPerMm ?? 0) * total >= 5;
            return { result: isDry ? 'dry' : 'ignored', liters, rain: total };
        }
        if (rain < MIN_RAIN || liters / rain > MAX_YIELD) {
            return { result: 'ignored', liters, rain };
        }
        this.values.push({ l: round(liters, 2), mm: round(rain, 2) });
        this.values = this.values.slice(-KEEP);
        return { result: 'learned', liters, rain };
    }

    /**
     * @returns {any} Data to save
     */
    toJSON() {
        return { values: this.values, event: this.event };
    }
}

module.exports = { RainYield };
