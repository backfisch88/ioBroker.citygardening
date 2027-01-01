'use strict';

const { median, round } = require('./util');

const MIN_SECONDS = 20;
const MIN_LITERS = 0.3;
const MIN_FLOW = 50;
const MAX_FLOW = 100000;
const AVERAGE_OF = 8;
const KEEP = 20;
const TRUSTED_FROM = 3;
const MAX_DEVIATION = 0.4;
const LEAK_FACTOR = 1.8;
const CLOG_FACTOR = 0.3;

/** Learns the flow of one zone from the consumption measured in the barrel. */
class FlowLearner {
    /**
     * @param {number} defaultFlow - Used until something was learned, in ml/min
     * @param {{ values?: number[]; outliers?: number[] }} [saved] - Saved values
     */
    constructor(defaultFlow, saved) {
        this.defaultFlow = defaultFlow;
        /** Added to the learned flow, set by the user */
        this.correction = 0;
        this.values = Array.isArray(saved?.values) ? saved.values : [];
        this.outliers = Array.isArray(saved?.outliers) ? saved.outliers : [];
    }

    /**
     * @returns {number} Flow with the correction of the user in ml/min
     */
    get flow() {
        return Math.max(1, this.learned + this.correction);
    }

    /**
     * @returns {number} Learned flow in ml/min
     */
    get learned() {
        const last = this.values.slice(-AVERAGE_OF);
        return last.length ? round(last.reduce((a, b) => a + b, 0) / last.length, 0) : this.defaultFlow;
    }

    /**
     * @returns {boolean} True if there are enough values for leak and clog warnings
     */
    get trusted() {
        return this.values.length >= TRUSTED_FROM;
    }

    /**
     * Sets a flow the user has measured by hand.
     *
     * @param {number} mlPerMin - Flow
     */
    set(mlPerMin) {
        this.values = Array(TRUSTED_FROM).fill(round(mlPerMin, 0));
        this.outliers = [];
    }

    /** Back to the default flow. */
    clear() {
        this.values = [];
        this.outliers = [];
    }

    /**
     * Evaluates one run.
     *
     * @param {number} seconds - Runtime
     * @param {number} liters - Measured consumption
     * @returns {import('./types').FlowResult} Result
     */
    evaluate(seconds, liters) {
        const mlPerMin = seconds > 0 ? (liters * 60000) / seconds : 0;
        const expected = (this.learned * seconds) / 60000;
        /** @type {import('./types').FlowResult} */
        const result = { result: 'ignored', anomaly: null, mlPerMin: round(mlPerMin, 0), expected };
        if (seconds < MIN_SECONDS) {
            return result;
        }
        if (this.trusted && expected >= 2 * MIN_LITERS) {
            if (liters > expected * LEAK_FACTOR) {
                result.anomaly = 'leak';
            } else if (liters < expected * CLOG_FACTOR) {
                result.anomaly = 'clog';
            }
        }
        if (liters < MIN_LITERS || mlPerMin < MIN_FLOW || mlPerMin > MAX_FLOW) {
            return result;
        }
        if (this.trusted && Math.abs(mlPerMin - this.learned) / this.learned > MAX_DEVIATION) {
            result.result = 'outlier';
            this.outliers.push(round(mlPerMin, 0));
            const last = this.outliers.slice(-TRUSTED_FROM);
            const mid = median(last);
            // three equal "outliers" in a row: the installation was changed, so learn again
            if (last.length === TRUSTED_FROM && last.every(v => Math.abs(v - mid) / mid <= 0.15)) {
                this.values = last;
                this.outliers = [];
                result.result = 'learned';
            }
            return result;
        }
        this.outliers = [];
        this.values.push(round(mlPerMin, 0));
        this.values = this.values.slice(-KEEP);
        result.result = 'learned';
        return result;
    }

    /**
     * @returns {{ values: number[]; outliers: number[] }} Data to save
     */
    toJSON() {
        return { values: this.values, outliers: this.outliers.slice(-TRUSTED_FROM) };
    }
}

module.exports = { FlowLearner, MIN_SECONDS };
