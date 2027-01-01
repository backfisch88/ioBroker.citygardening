'use strict';

const { round, median } = require('./util');
const { MIN_RUNTIME } = require('./duration');
const { MIN_SECONDS } = require('./flowLearner');

const TICK_MS = 1000;
const VALVE_DELAY_MS = 2000;
const POWER_GRACE_MS = 15000;
const OFF_CHECK_MS = 10000;
const OFF_RETRIES = 3;
const OFF_MAX_CHECKS = 60;
const MEASURE_VALUES = 3;
const MEASURE_WINDOW_MS = 60000;
const MEASURE_TIMEOUT_MS = 6 * 60000;
const REFILL_CHECK_MS = 3 * 60000;
const REFILL_MIN_RISE = 1;

/** Runs pumps one after the other, watches them and measures the consumption. */
class Irrigator {
    /**
     * @param {object} config - Settings
     * @param {any[]} config.pumps - Pumps
     * @param {any[]} config.zones - Zones
     * @param {boolean} config.parallel - Different pumps may run at the same time
     * @param {number} config.settleSeconds - Waiting time until the water surface is calm
     * @param {any} config.refill - Refill settings
     * @param {import('./barrel').Barrel} barrel - Barrel
     * @param {import('./types').IrrigatorIo} io - Connection to the outside
     */
    constructor(config, barrel, io) {
        this.config = config;
        this.barrel = barrel;
        this.io = io;
        /** @type {import('./types').Job[]} */
        this.queue = [];
        /** @type {import('./types').Job[]} */
        this.active = [];
        this.measuring = false;
        this.measurementDisturbed = false;
        /** @type {{ from: number; values: number[] } | null} */
        this.collector = null;
        this.ignoreLevel = false;
        this.refillActive = false;
        this.refillLocked = false;
        this.refillCancel = false;
        this.refillAllowed = true;
        this.stopped = false;
        this.lastCommand = new Map();
    }

    /**
     * @returns {boolean} True if nothing runs and nothing waits
     */
    get idle() {
        return !this.active.length && !this.measuring && !this.refillActive;
    }

    /**
     * @param {string} zoneId - Zone
     * @returns {boolean} True if the zone runs or waits
     */
    isBusy(zoneId) {
        return [...this.active, ...this.queue].some(job => job.zone?.id === zoneId);
    }

    /**
     * Adds a watering to the queue.
     *
     * @param {any} zone - Zone
     * @param {number} seconds - Runtime
     * @param {string} source - Who wants to water
     * @returns {boolean} False if the zone is already running or waiting
     */
    add(zone, seconds, source) {
        if (this.stopped || this.isBusy(zone.id)) {
            return false;
        }
        const pump = this.config.pumps.find(p => p.id === zone.pumpId);
        if (!pump) {
            return false;
        }
        this.queue.push(this.createJob(zone, pump, seconds, source));
        this.io.emit('queue', null);
        this.process();
        return true;
    }

    /**
     * @param {any} zone - Zone or null
     * @param {any} pump - Pump
     * @param {number} seconds - Runtime
     * @param {string} source - Who wants to water
     * @returns {import('./types').Job} New job
     */
    createJob(zone, pump, seconds, source) {
        const limited = Math.min(Math.max(MIN_RUNTIME, Math.round(seconds)), pump.maxSeconds);
        return {
            zone,
            pump,
            source,
            seconds: limited,
            total: limited,
            notBefore: 0,
            cancel: null,
            running: false,
            disturbed: false,
            endsAt: 0,
            alreadyOn: false,
            waitedForWater: false,
            delivered: 0,
            ran: 0,
        };
    }

    /**
     * Takes over a pump that was switched on by hand, a wall switch or another script.
     *
     * @param {any} pump - Pump
     * @param {any} zone - Matching zone or null
     * @param {number} seconds - Time after which the pump is switched off
     */
    adopt(pump, zone, seconds) {
        if (this.stopped || this.active.some(job => job.pump.id === pump.id)) {
            return;
        }
        // echo of our own command
        if (this.io.now() - (this.lastCommand.get(pump.id) ?? -Infinity) < 5000) {
            return;
        }
        const job = this.createJob(zone, pump, seconds, 'external');
        job.alreadyOn = true;
        this.start(job);
    }

    /**
     * Stops running and waiting jobs.
     *
     * @param {string | null} zoneId - Only this zone, null for everything
     * @param {string} reason - Reason for the log
     */
    stop(zoneId, reason) {
        const concerns = job => zoneId === null || job.zone?.id === zoneId;
        this.queue = this.queue.filter(job => !concerns(job));
        for (const job of this.active.filter(concerns)) {
            job.cancel = reason;
        }
        if (zoneId === null) {
            this.refillCancel = true;
        }
        this.io.emit('queue', null);
    }

    /**
     * A pump was switched off from outside.
     *
     * @param {string} pumpId - Pump
     */
    pumpWentOff(pumpId) {
        for (const job of this.active) {
            if (job.pump.id === pumpId && job.running) {
                job.cancel = job.cancel || 'external';
            }
        }
    }

    /**
     * Sensor value while a measurement is waiting for it.
     *
     * @param {number} raw - Valid sensor value
     */
    addReading(raw) {
        if (this.collector && this.io.now() >= this.collector.from) {
            this.collector.values.push(raw);
        }
    }

    /** Starts the next jobs if possible. */
    process() {
        if (this.stopped || this.refillActive) {
            return;
        }
        const now = this.io.now();
        for (const job of [...this.queue]) {
            if (!this.config.parallel && (this.active.length || this.measuring)) {
                return;
            }
            if (job.notBefore > now || this.active.some(a => a.pump.id === job.pump.id)) {
                continue;
            }
            if (this.barrelEmpty() && !job.waitedForWater && this.canRefill()) {
                if (this.idle) {
                    job.waitedForWater = true;
                    void this.refill();
                }
                return;
            }
            this.queue = this.queue.filter(q => q !== job);
            this.start(job);
        }
    }

    /**
     * @param {import('./types').Job} job - Job to run
     */
    start(job) {
        this.active.push(job);
        if (this.active.length > 1 || this.measuring || this.refillActive) {
            this.active.forEach(a => (a.disturbed = true));
            this.measurementDisturbed = true;
        }
        this.run(job)
            .catch(error => this.io.emit('error', error))
            .finally(() => {
                this.active = this.active.filter(a => a !== job);
                this.io.emit('queue', null);
                this.process();
            });
    }

    /**
     * @returns {boolean} True if the pump must not run
     */
    barrelEmpty() {
        return !this.ignoreLevel && this.barrel.liters !== null && this.barrel.liters <= 0.05;
    }

    /**
     * Runs one part of a job.
     *
     * @param {import('./types').Job} job - Job
     */
    async run(job) {
        const { io, barrel } = this;
        const { pump, zone } = job;
        if (this.barrelEmpty()) {
            if (job.alreadyOn) {
                await this.switchOff(job);
            }
            io.emit('blocked', { job, reason: 'empty' });
            return;
        }
        const part = this.nextPart(job);
        const startLiters = barrel.liters;
        if (io.fillingByHand()) {
            job.disturbed = true;
        }
        if (!job.alreadyOn) {
            if (zone?.valveState) {
                await io.setValve(zone, true);
                await io.sleep(VALVE_DELAY_MS);
            }
            if (!job.cancel) {
                this.lastCommand.set(pump.id, io.now());
                job.running = true;
                await io.setPump(pump, true);
            }
        }
        job.running = !job.cancel;
        const startedAt = io.now();
        job.endsAt = startedAt + part * 1000;
        io.emit('start', { job, seconds: part });

        let fault = null;
        while (!job.cancel && io.now() < job.endsAt) {
            await io.sleep(Math.min(TICK_MS, job.endsAt - io.now()));
            const elapsed = (io.now() - startedAt) / 1000;
            const used = this.litersFor(zone, pump, elapsed);
            if (!this.ignoreLevel && startLiters !== null && used >= startLiters) {
                fault = 'empty';
                break;
            }
            if (this.hasNoLoad(pump, startedAt)) {
                fault = 'noLoad';
                break;
            }
            if (io.fillingByHand()) {
                job.disturbed = true;
            }
            io.emit('tick', { job, used });
        }
        const seconds = job.running ? Math.round((io.now() - startedAt) / 1000) : 0;
        // from now on a switched off pump is our own doing
        job.running = false;
        job.endsAt = 0;
        await this.switchOff(job);

        const estimated = fault === 'noLoad' ? 0 : this.litersFor(zone, pump, seconds);
        barrel.consume(estimated);
        job.ran += seconds;
        job.seconds = Math.max(0, job.seconds - part);
        io.emit('stopped', { job, seconds, fault });

        const measured = fault === 'noLoad' ? null : await this.measure(job, startLiters, seconds);
        const liters = measured ?? estimated;
        job.delivered += liters;
        io.emit('consumed', { job, seconds, liters, measured: measured !== null, disturbed: job.disturbed });

        if (!fault && !job.cancel && job.seconds >= 1) {
            job.notBefore = io.now() + (zone?.cyclePause || 0) * 1000;
            job.disturbed = false;
            this.queue.push(job);
            io.sleep(Math.max(0, job.notBefore - io.now()) + 10)
                .then(() => this.process())
                .catch(() => undefined);
            return;
        }
        io.emit('finished', { job, fault });
    }

    /**
     * Length of the next part, respects the interval settings of the zone.
     *
     * @param {import('./types').Job} job - Job
     * @returns {number} Seconds
     */
    nextPart(job) {
        const on = job.alreadyOn ? 0 : job.zone?.cycleRun || 0;
        return on > 0 && job.seconds - on >= MIN_RUNTIME ? on : job.seconds;
    }

    /**
     * @param {any} zone - Zone or null
     * @param {any} pump - Pump
     * @param {number} seconds - Runtime
     * @returns {number} Estimated liters
     */
    litersFor(zone, pump, seconds) {
        const flow = zone ? zone.learner.flow : pump.defaultFlow;
        return (flow * seconds) / 60000;
    }

    /**
     * Detects a pump that is switched on but draws no power. Only fresh readings count, because many
     * devices report their power only every few minutes.
     *
     * @param {any} pump - Pump
     * @param {number} startedAt - Start in ms
     * @returns {boolean} True if the pump does not work
     */
    hasNoLoad(pump, startedAt) {
        const power = pump.powerState ? this.io.power(pump) : null;
        return !!power && power.ts >= startedAt + POWER_GRACE_MS && power.value < pump.minPower;
    }

    /**
     * Switches the pump and the valve off and checks the result.
     *
     * @param {import('./types').Job} job - Job
     */
    async switchOff(job) {
        const { io } = this;
        this.lastCommand.set(job.pump.id, io.now());
        await io.setPump(job.pump, false);
        if (job.zone?.valveState) {
            await io.sleep(VALVE_DELAY_MS);
            await io.setValve(job.zone, false);
        }
        void this.verifyOff(job.pump);
    }

    /**
     * Repeats the switch-off command if the pump is still running.
     *
     * @param {any} pump - Pump
     */
    async verifyOff(pump) {
        const { io } = this;
        let commandAt = io.now();
        let attempts = 0;
        for (let check = 0; check < OFF_MAX_CHECKS; check++) {
            await io.sleep(OFF_CHECK_MS);
            if (this.active.some(job => job.running && job.pump.id === pump.id)) {
                return;
            }
            const power = pump.powerState ? io.power(pump) : null;
            const isFresh = !!power && power.ts > commandAt + 3000;
            const draws = isFresh && power.value >= pump.minPower;
            if (!io.isPumpOn(pump) && !draws) {
                if (isFresh || !pump.powerState) {
                    return;
                }
                // the switch says off, but a slow power meter has not confirmed it yet
                continue;
            }
            if (attempts >= OFF_RETRIES) {
                io.emit('stuck', { pump });
                return;
            }
            attempts++;
            commandAt = io.now();
            this.lastCommand.set(pump.id, commandAt);
            await io.setPump(pump, false);
        }
    }

    /**
     * Measures the consumption with the level sensor as soon as the water is calm.
     *
     * @param {import('./types').Job} job - Job
     * @param {number | null} startLiters - Level before the start
     * @param {number} seconds - Runtime
     * @returns {Promise<number | null>} Liters or null if they could not be measured
     */
    async measure(job, startLiters, seconds) {
        const { io, barrel } = this;
        const possible =
            barrel.hasSensor &&
            !this.ignoreLevel &&
            !io.raining() &&
            startLiters !== null &&
            !job.disturbed &&
            !this.config.parallel &&
            seconds >= MIN_SECONDS &&
            !barrel.filter.isFaulty(io.now());
        if (!barrel.hasSensor) {
            return null;
        }
        this.measuring = true;
        this.measurementDisturbed = false;
        io.emit('measuring', { job });
        try {
            await io.sleep(this.config.settleSeconds * 1000);
            barrel.restartFilter();
            if (!possible) {
                return null;
            }
            const from = io.now();
            this.collector = { from, values: [] };
            const { values } = this.collector;
            while (values.length < MEASURE_VALUES) {
                const waited = io.now() - from;
                if (waited >= MEASURE_TIMEOUT_MS || (values.length && waited >= MEASURE_WINDOW_MS)) {
                    break;
                }
                await io.sleep(TICK_MS);
            }
            if (!values.length || this.measurementDisturbed || io.fillingByHand() || io.raining()) {
                return null;
            }
            values.forEach(value => barrel.addReading(value, io.now()));
            const consumed = startLiters - barrel.model.usableLiters(median(values));
            return consumed >= 0 ? round(consumed, 3) : null;
        } finally {
            this.collector = null;
            this.measuring = false;
        }
    }

    /**
     * @returns {boolean} True if the barrel may be refilled from the water supply
     */
    canRefill() {
        const { refill } = this.config;
        return (
            !!refill?.valveState &&
            this.refillAllowed &&
            !this.refillLocked &&
            !this.refillActive &&
            !this.ignoreLevel &&
            this.barrel.hasSensor &&
            this.barrel.liters !== null &&
            !this.barrel.filter.isFaulty(this.io.now())
        );
    }

    /** Refills the barrel if it is low and nothing else is going on. */
    checkRefill() {
        const percent = this.barrel.percent;
        if (!this.stopped && this.idle && percent !== null && percent <= this.config.refill?.startPercent) {
            if (this.canRefill()) {
                void this.refill();
            }
        }
    }

    /** Opens the water supply until the barrel is full enough. Every doubt ends in a closed valve. */
    async refill() {
        const { io, barrel } = this;
        const { refill } = this.config;
        this.refillActive = true;
        this.refillCancel = false;
        let result = 'timeout';
        const startPercent = barrel.percent ?? 0;
        try {
            barrel.restartFilter();
            const startedAt = io.now();
            io.emit('refillStart', { percent: startPercent });
            await io.setRefill(true);
            while (io.now() - startedAt < refill.maxMinutes * 60000) {
                await io.sleep(TICK_MS);
                const now = io.now();
                const percent = barrel.quickPercent;
                if (this.refillCancel) {
                    result = 'cancelled';
                    break;
                }
                if (barrel.filter.isFaulty(now)) {
                    result = 'sensor';
                    break;
                }
                if (percent !== null && percent >= refill.stopPercent) {
                    result = 'ok';
                    break;
                }
                if (now - Math.max(barrel.lastReading, startedAt) >= REFILL_CHECK_MS) {
                    result = 'sensor';
                    break;
                }
                if (now - startedAt >= REFILL_CHECK_MS) {
                    if (percent === null) {
                        result = 'sensor';
                        break;
                    }
                    if (percent - startPercent < REFILL_MIN_RISE) {
                        result = 'noRise';
                        break;
                    }
                }
            }
        } finally {
            await io.setRefill(false);
            this.refillActive = false;
        }
        this.refillLocked = !['ok', 'cancelled'].includes(result);
        io.emit('refillEnd', { result, percent: barrel.quickPercent ?? barrel.percent });
        this.process();
    }

    /**
     * Ends everything at once. Used when the adapter stops.
     *
     * @returns {Promise<void>[]} Running switch commands
     */
    shutdown() {
        this.stopped = true;
        this.queue = [];
        /** @type {Promise<void>[]} */
        const commands = [];
        for (const job of this.active.filter(j => j.running)) {
            job.cancel = 'shutdown';
            commands.push(this.io.setPump(job.pump, false));
        }
        for (const job of this.active.filter(j => j.zone?.valveState)) {
            commands.push(this.io.setValve(job.zone, false));
        }
        if (this.refillActive) {
            commands.push(this.io.setRefill(false));
        }
        return commands;
    }
}

module.exports = { Irrigator };
