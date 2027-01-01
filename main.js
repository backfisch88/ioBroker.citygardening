'use strict';

/*
 * Created with @iobroker/create-adapter v4.3.0
 */

const utils = require('@iobroker/adapter-core');
const { normalizeConfig } = require('./lib/config');
const { BarrelModel } = require('./lib/barrelModel');
const { Barrel } = require('./lib/barrel');
const { FlowLearner } = require('./lib/flowLearner');
const { Irrigator } = require('./lib/irrigator');
const { zoneDuration, updateMoisture } = require('./lib/duration');
const { estimateZones, dailyNeed } = require('./lib/forecast');
const { lastsFor, divideWater } = require('./lib/supply');
const { OnlineWeather, forecastUrl } = require('./lib/onlineWeather');
const { RainYield } = require('./lib/rainYield');
const { growthFactor } = require('./lib/growth');
const { checkFrost } = require('./lib/frost');
const { dueRows, nextStart, sunPosition, startTime, isActiveOn } = require('./lib/schedule');
const weather = require('./lib/weather');
const { updateSeason } = require('./lib/season');
const { isInSun, zoneRadiation } = require('./lib/sunlight');
const { normalEvaporation, normalRuns, updateDemand } = require('./lib/demand');
const { commonObjects, pumpObjects, zoneObjects } = require('./lib/objects');
const { createTranslator } = require('./lib/texts');
const { buildMessage } = require('./lib/notifier');
const { CitygardeningDeviceManagement } = require('./lib/deviceManager');
const {
    toNumber,
    toBool,
    round,
    median,
    dayKey,
    addDays,
    startOfDay,
    daysBetween,
    formatDateTime,
    formatSeconds,
    parseDate,
} = require('./lib/util');

const CHECK_INTERVAL_MS = 10000;
const EVAPORATION_INTERVAL_MS = 5 * 60000;
const WEATHER_MAX_AGE_MS = 12 * 3600000;
const DEFAULT_EVAPORATION = 3;
const HISTORY_DAYS = 60;
const RUN_HISTORY = 80;
const FILLING_PERCENT = 5;
const MEASURE_TIMEOUT_MS = 6 * 60000;
const TEST_RUN_SECONDS = 60;
const ONLINE_INTERVAL_MS = 30 * 60000;
const ONLINE_RETRY_MS = 5 * 60000;
const LEVEL_AFTER_RAIN_MS = 10 * 60000;
const DAY_MS = 86400000;
const TEST_SCHEDULE = { factor: 1, fixedSeconds: 0 };

class Citygardening extends utils.Adapter {
    /**
     * @param {Partial<utils.AdapterOptions>} [options] - Adapter options
     */
    constructor(options) {
        super({
            ...options,
            name: 'citygardening',
        });
        /** @type {any} */
        this.cfg = null;
        // both are created in onReady, before anything uses them
        /** @type {Barrel} */
        this.barrel = /** @type {any} */ (null);
        /** @type {Irrigator} */
        this.irrigator = /** @type {any} */ (null);
        /**
         * Values of states of other adapters
         *
         * @type {Map<string, { val: any; ts: number }>}
         */
        this.foreign = new Map();
        /**
         * Value types of the switches
         *
         * @type {Map<string, string>}
         */
        this.switchTypes = new Map();
        /** @type {import('./lib/types').Location | null} */
        this.location = null;
        this.t = createTranslator('en');
        // saved over restarts
        this.data = this.emptyData();
        this.controls = { automatic: true, vacation: false, ignoreSensor: false };
        /** @type {Record<string, boolean>} */
        this.zoneEnabled = {};
        /** @type {Record<string, number>} */
        this.manualDuration = {};
        this.lastCheck = new Date();
        this.forceLevelUntil = 0;
        this.wasRaining = false;
        this.online = new OnlineWeather();
        this.onlineFailed = false;
        this.abort = new AbortController();
        this.rainYield = new RainYield();
        this.ready = false;
        this.sensorFault = false;
        /** @type {Record<string, boolean>} pump id -> a fault was reported */
        this.pumpFaults = {};
        /** @type {{ points: { cm: number; l: number }[]; busy: boolean } | null} */
        this.calibration = null;
        /** @type {{ values: number[] } | null} */
        this.calibrationReadings = null;
        this.saveTimer = undefined;
        /** @type {any[]} */
        this.runs = [];
        this.fillNotified = false;
        /** @type {{ since: number; values: number } | null} */
        this.measureRequest = null;

        this.deviceManagement = new CitygardeningDeviceManagement(this);
        this.on('ready', this.onReady.bind(this));
        this.on('stateChange', this.onStateChange.bind(this));
        this.on('message', this.onMessage.bind(this));
        this.on('unload', this.onUnload.bind(this));
    }

    /**
     * @returns {any} Data of a new instance
     */
    emptyData() {
        return {
            liters: null,
            zones: {},
            days: [],
            evaporation: [],
            evaporationTs: 0,
            rainCounter: null,
            rainUntil: 0,
            rainTotal: 0,
            rainYield: null,
            lastDays: {},
            lastZone: {},
            onceDone: {},
            active: {},
            flags: {},
            pauseFrom: 0,
            pauseUntil: 0,
            vacationUntil: '',
            winterBreak: false,
        };
    }

    // ---------------------------------------------------------------- start

    /** Is called when databases are connected and adapter received configuration. */
    async onReady() {
        const { config, problems } = normalizeConfig(this.config);
        this.cfg = config;
        problems.forEach(problem => this.log.warn(problem));

        await this.readSystemConfig();
        await this.createObjects();
        await this.loadData();

        const { barrel, barrelOptions } = config;
        this.barrel = new Barrel(new BarrelModel(barrel), barrelOptions, this.data.liters);
        for (const zone of config.zones) {
            const pump = this.pumpOf(zone);
            const saved = (this.data.zones[zone.id] ||= {});
            zone.maxSeconds = pump.maxSeconds;
            zone.learner = new FlowLearner(pump.defaultFlow, saved.flow);
            zone.learner.correction = saved.correction || 0;
            // a changed setting replaces the value set by state
            if (saved.baseSetting !== zone.baseSeconds) {
                saved.baseSetting = zone.baseSeconds;
                saved.baseSeconds = zone.baseSeconds;
            }
            zone.baseSeconds = saved.baseSeconds;
            zone.evaporationLog = new weather.EvaporationLog(saved.evaporation);
            zone.normalEvaporation = normalEvaporation(zone.sun, this.location);
            zone.runsPerDay = normalRuns(config.schedule, zone.id);
            saved.demand ??= 0.5;
            saved.moisture ??= (zone.moistureStart + zone.moistureTarget) / 2;
        }
        const keys = this.cfg.schedule.filter(row => row.once).map(row => row.key);
        this.data.onceDone = Object.fromEntries(
            Object.entries(this.data.onceDone).filter(([key]) => keys.includes(key)),
        );
        this.evaporationLog = new weather.EvaporationLog(this.data.evaporation);
        this.rainYield = new RainYield(this.data.rainYield);
        this.wasRaining = !!this.rainYield.event && !this.rainYield.event.endedAt;

        this.irrigator = new Irrigator(config, this.barrel, {
            now: () => Date.now(),
            sleep: ms => this.sleep(ms),
            setPump: (pump, on) => this.switchForeign(pump.switchState, on),
            setValve: (zone, on) => this.switchForeign(zone.valveState, on),
            setRefill: on => this.switchForeign(config.refill.valveState, on),
            isPumpOn: pump => toBool(this.foreign.get(pump.switchState)?.val),
            power: pump => this.powerOf(pump),
            fillingByHand: () => !!config.fillContactState && this.contactOpen(),
            raining: () => this.isRaining(),
            emit: (event, payload) => this.onIrrigatorEvent(event, payload),
        });
        this.irrigator.ignoreLevel = this.controls.ignoreSensor;
        this.irrigator.refillLocked = !!this.data.refillLocked;
        this.irrigator.refillAllowed = !this.data.winterBreak;

        await this.subscribeForeign();
        this.subscribeStates('control.*');
        this.subscribeStates('zones.*');
        this.subscribeStates('barrel.*');

        await this.cleanUpAfterRestart();
        this.takeInitialLevel();
        this.ready = true;
        this.lastCheck = new Date();
        this.updateEvaporation();
        this.publishSchedule();
        await this.publishAll();
        this.setInterval(() => this.check(), CHECK_INTERVAL_MS);
        this.setInterval(() => this.updateEvaporation(), EVAPORATION_INTERVAL_MS);
        void this.updateOnlineWeather();
        this.log.info(
            config.zones.length
                ? `Ready with ${config.pumps.length} pump(s), ${config.zones.length} zone(s) and ${config.schedule.length} schedule(s)`
                : 'No zones configured yet. Please open the settings of this instance.',
        );
    }

    /** Language and location. */
    async readSystemConfig() {
        const system = await this.getForeignObjectAsync('system.config');
        /** @type {any} */
        const common = system?.common || {};
        this.t = createTranslator(common.language || 'en');
        const own = this.config.useSystemLocation === false;
        const latitude = toNumber(own ? this.config.latitude : common.latitude);
        const longitude = toNumber(own ? this.config.longitude : common.longitude);
        if (latitude !== null && longitude !== null && (latitude || longitude)) {
            this.location = { latitude, longitude };
        } else if (this.schedule.some(row => row.type !== 'time')) {
            this.log.warn('No location is set, schedules for sunrise and sunset do not work');
        }
        if (this.cfg.weather.online && !this.location) {
            this.log.warn('No location is set, so the weather cannot be loaded from the internet');
        }
    }

    /** Creates all objects and removes those of deleted pumps and zones. */
    async createObjects() {
        const { pumps, zones } = this.cfg;
        const definitions = [
            ...commonObjects(this.cfg),
            ...pumps.flatMap(pumpObjects),
            ...zones.flatMap(z => zoneObjects(z, this.cfg.division)),
        ];
        for (const [id, type, common] of definitions) {
            await this.extendObject(
                id,
                { type, common, native: {} },
                {
                    preserve: { common: ['name'] },
                },
            );
            if (type === 'state' && common.def !== undefined) {
                const state = await this.getStateAsync(id);
                if (!state) {
                    await this.setState(id, { val: common.def, ack: true });
                }
            }
        }
        const wanted = new Set(definitions.map(([id]) => `${this.namespace}.${id}`));
        const existing = await this.getAdapterObjectsAsync();
        for (const id of Object.keys(existing)) {
            const own = id.substring(this.namespace.length + 1);
            if (/^(zones|pumps|barrel)\./.test(own) && !wanted.has(id)) {
                await this.delObjectAsync(own);
            }
        }
    }

    /** Reads the saved data and the switches of the user. */
    async loadData() {
        const state = await this.getStateAsync('info.data');
        try {
            this.data = { ...this.emptyData(), ...JSON.parse(String(state?.val || '{}')) };
        } catch {
            this.log.warn('The saved data is damaged, starting with new data');
        }
        try {
            const runs = JSON.parse(String((await this.getStateAsync('statistics.runs'))?.val || '[]'));
            this.runs = Array.isArray(runs) ? runs : [];
        } catch {
            this.runs = [];
        }
        const read = async (id, fallback) => (await this.getStateAsync(id))?.val ?? fallback;
        this.controls.automatic = toBool(await read('control.automatic', true));
        this.controls.vacation = toBool(await read('control.vacation', false));
        if (this.cfg.barrel.levelType !== 'none') {
            this.controls.ignoreSensor = toBool(await read('barrel.ignoreSensor', false));
        }
        for (const zone of this.cfg.zones) {
            this.zoneEnabled[zone.id] = zone.enabled && toBool(await read(`zones.${zone.id}.enabled`, true));
            this.manualDuration[zone.id] = toNumber(await read(`zones.${zone.id}.manualDuration`, 60), 60);
        }
    }

    /** Subscribes to all states selected in the settings. */
    async subscribeForeign() {
        const { pumps, zones, barrel, refill, holidayState, fillContactState } = this.cfg;
        const w = this.cfg.weather;
        const switches = [...pumps.map(p => p.switchState), ...zones.map(z => z.valveState), refill.valveState].filter(
            Boolean,
        );
        const sensors = [
            ...pumps.map(p => p.powerState),
            ...zones.map(z => z.moistureState),
            barrel.levelState,
            holidayState,
            fillContactState,
            this.cfg.rainFed ? this.cfg.rainingState : '',
            w.temperature,
            w.temperatureMax,
            w.temperatureMaxTomorrow,
            w.humidity,
            w.humidityTomorrow,
            w.wind,
            w.brightness,
            w.temperatureMin,
            w.rainToday,
            w.rainTomorrow,
            w.rainCounter,
        ].filter(Boolean);
        for (const id of new Set([...switches, ...sensors])) {
            try {
                const object = await this.getForeignObjectAsync(id);
                if (!object) {
                    this.log.warn(`State ${id} does not exist`);
                }
                if (switches.includes(id)) {
                    this.switchTypes.set(id, /** @type {any} */ (object?.common)?.type || 'boolean');
                }
                const state = await this.getForeignStateAsync(id);
                if (state) {
                    this.foreign.set(id, { val: state.val, ts: state.ts });
                }
                await this.subscribeForeignStatesAsync(id);
            } catch (error) {
                this.log.warn(`Cannot use state ${id}: ${error.message}`);
            }
        }
    }

    /** Switches off what was running when the adapter was stopped. */
    async cleanUpAfterRestart() {
        const active = this.data.active || {};
        this.data.active = {};
        for (const pump of this.cfg.pumps) {
            const isOn = toBool(this.foreign.get(pump.switchState)?.val);
            const before = active[pump.id];
            if (before) {
                const zone = this.cfg.zones.find(z => z.id === before.zone);
                if (isOn) {
                    this.log.warn(`Pump "${pump.name}" was still running after the restart and is switched off`);
                    await this.switchForeign(pump.switchState, false);
                    void this.irrigator.verifyOff(pump);
                }
                if (zone?.valveState) {
                    await this.switchForeign(zone.valveState, false);
                }
                const planned = Math.max(0, before.until - before.since) / 1000;
                const seconds = Math.min(planned, (Date.now() - before.since) / 1000);
                const liters = this.irrigator.litersFor(zone, pump, seconds);
                this.barrel.consume(liters);
                if (zone) {
                    this.bookConsumption(zone, seconds, liters);
                }
                this.forceLevelUntil = Date.now() + 10 * 60000;
            } else if (isOn) {
                this.adoptPump(pump);
            }
        }
        if (this.cfg.refill.valveState && toBool(this.foreign.get(this.cfg.refill.valveState)?.val)) {
            this.log.warn('The refill valve was still open after the restart and is closed');
            await this.switchForeign(this.cfg.refill.valveState, false);
        }
    }

    /** Uses the last sensor value if it is not too old. */
    takeInitialLevel() {
        const state = this.foreign.get(this.cfg.barrel.levelState);
        if (state && this.irrigator.idle && Date.now() - state.ts < this.cfg.sensorTimeoutHours * 3600000) {
            this.barrel.addReading(this.levelFrom(state.val), Date.now());
        }
        this.forceLevelUntil = Math.max(this.forceLevelUntil, Date.now() + 2 * 60000);
    }

    // ---------------------------------------------------------------- helpers

    /**
     * @param {any} zone - Zone
     * @returns {any} Pump of the zone
     */
    pumpOf(zone) {
        return this.cfg.pumps.find(p => p.id === zone.pumpId);
    }

    /**
     * @returns {import('./lib/types').ScheduleRow[]} Start times without the one-time ones that are done
     */
    get schedule() {
        return this.cfg.schedule.filter(row => !row.once || !this.data.onceDone[row.key]);
    }

    /**
     * Waits. Never resolves after the adapter was stopped.
     *
     * @param {number} ms - Time
     * @returns {Promise<void>} Resolves after the time
     */
    sleep(ms) {
        return new Promise(resolve => {
            this.setTimeout(() => resolve(), Math.max(0, ms));
        });
    }

    /**
     * Switches a state of another adapter.
     *
     * @param {string} id - State
     * @param {boolean} on - Position
     */
    async switchForeign(id, on) {
        const type = this.switchTypes.get(id);
        const val = type === 'number' ? Number(on) : type === 'string' ? (on ? 'ON' : 'OFF') : on;
        this.log.debug(`Switch ${id} to ${val}`);
        await this.setForeignStateAsync(id, { val, ack: false });
    }

    /**
     * @param {any} pump - Pump
     * @returns {{ value: number; ts: number } | null} Power reading
     */
    powerOf(pump) {
        const state = this.foreign.get(pump.powerState);
        const power = toNumber(state?.val);
        return state && power !== null ? { value: power, ts: state.ts } : null;
    }

    /**
     * @param {string} id - State
     * @param {number} [maxAge] - Oldest acceptable value in ms
     * @returns {number | null} Number or null
     */
    numberOf(id, maxAge = WEATHER_MAX_AGE_MS) {
        const state = id ? this.foreign.get(id) : undefined;
        return state && Date.now() - state.ts <= maxAge ? toNumber(state.val) : null;
    }

    /**
     * Weather value, from the own state or from the internet.
     *
     * @param {string} name - Name in the weather settings
     * @param {number} [maxAge] - Oldest acceptable value of the own state in ms
     * @returns {number | null} Value, wind in m/s and brightness in W/m²
     */
    weatherOf(name, maxAge) {
        const w = this.cfg.weather;
        const own = this.numberOf(w[name], maxAge);
        if (own === null) {
            return this.online.value(name, Date.now());
        }
        return own * (name === 'wind' ? w.windFactor : name === 'brightness' ? w.brightnessFactor : 1);
    }

    /**
     * @param {any} raw - Raw state value
     * @returns {number | null} Sensor value in cm, % or liters
     */
    levelFrom(raw) {
        const reading = toNumber(raw);
        const isLength = ['distance', 'height'].includes(this.cfg.barrel.levelType);
        return reading === null ? null : reading * (isLength ? this.cfg.barrel.unitFactor : 1);
    }

    /**
     * @returns {boolean} True if the filling contact is open
     */
    contactOpen() {
        return toBool(this.foreign.get(this.cfg.fillContactState)?.val);
    }

    /**
     * @returns {boolean} Public holiday today
     */
    isHoliday() {
        return !!this.cfg.holidayState && toBool(this.foreign.get(this.cfg.holidayState)?.val);
    }

    /**
     * @param {Date} date - Point in time
     * @returns {boolean} True if the automatic is paused then
     */
    isPausedAt(date) {
        return date.getTime() >= this.data.pauseFrom && date.getTime() < this.data.pauseUntil;
    }

    /**
     * @returns {number} Runtime factor of the vacation mode
     */
    get vacationFactor() {
        return this.controls.vacation ? this.cfg.vacationFactor : 1;
    }

    /**
     * @returns {string} Level for messages
     */
    levelText() {
        const { liters, percent } = this.barrel;
        if (liters === null) {
            return this.t('levelUnknown');
        }
        const text = this.t('{liters} L', { liters: round(liters, 1) });
        return percent === null ? text : `${text} (${percent} %)`;
    }

    /** Saves the data, collected for a few seconds. */
    save() {
        if (!this.saveTimer) {
            this.saveTimer = this.setTimeout(() => {
                this.saveTimer = undefined;
                void this.writeData();
            }, 3000);
        }
    }

    /** Writes the data at once. */
    async writeData() {
        this.data.liters = this.barrel?.liters ?? this.data.liters;
        this.data.evaporation = this.evaporationLog?.buckets || [];
        this.data.rainYield = this.rainYield.toJSON();
        for (const zone of this.cfg?.zones || []) {
            if (zone.learner) {
                this.data.zones[zone.id].flow = zone.learner.toJSON();
                this.data.zones[zone.id].evaporation = zone.evaporationLog.buckets;
            }
        }
        await this.setState('info.data', { val: JSON.stringify(this.data), ack: true });
    }

    /**
     * Sends a message to all configured messengers.
     *
     * @param {'info' | 'warn'} type - Importance
     * @param {string} key - Text
     * @param {Record<string, any>} [values] - Values for the text
     */
    notify(type, key, values) {
        const text = this.t(key, values);
        if (type === 'warn') {
            this.log.warn(createTranslator('en')(key, values).replace(/\n/g, ' '));
        }
        void this.setState('status.lastMessage', { val: text, ack: true });
        for (const target of this.cfg.notifications) {
            if (type === 'info' && target.level === 'warn') {
                continue;
            }
            const { command, payload } = buildMessage(target, { title: this.t('title'), text, type });
            this.sendTo(target.instance, command, payload);
        }
    }

    /**
     * Does something only once per day.
     *
     * @param {string} flag - Name
     * @returns {boolean} True for the first call of a day
     */
    oncePerDay(flag) {
        const today = dayKey(new Date());
        if (this.data.flags[flag] === today) {
            return false;
        }
        this.data.flags[flag] = today;
        this.save();
        return true;
    }

    // ---------------------------------------------------------------- weather

    /**
     * Evaporation factor for the runtime.
     *
     * @param {boolean} [tomorrow] - Use the forecast
     * @returns {{ factor: number; maxTemperature: number | null }} Factor
     */
    weatherFactor(tomorrow = false) {
        const today = this.weatherOf('temperatureMax');
        const now = this.weatherOf('temperature');
        const max = tomorrow ? (this.weatherOf('temperatureMaxTomorrow') ?? today) : today;
        const humidity = (tomorrow ? this.weatherOf('humidityTomorrow') : null) ?? this.weatherOf('humidity') ?? 60;
        const maxTemperature = max ?? now;
        if (maxTemperature === null) {
            return { factor: 1, maxTemperature: null };
        }
        const w = this.cfg.weather;
        const measured = this.evaporationLog?.daily ?? null;
        if (!tomorrow && (w.wind || w.brightness || w.online) && measured !== null) {
            return { factor: weather.evaporationFactor(measured), maxTemperature };
        }
        const mean = tomorrow ? maxTemperature : ((now ?? maxTemperature) + maxTemperature) / 2;
        return { factor: weather.dryAirFactor(mean, humidity), maxTemperature };
    }

    /** Loads the forecast from the internet for everything without an own sensor, again and again. */
    async updateOnlineWeather() {
        if (!this.cfg.weather.online || !this.location) {
            return;
        }
        let ok = false;
        try {
            const signal = AbortSignal.any([this.abort.signal, AbortSignal.timeout(20000)]);
            const response = await fetch(forecastUrl(this.location), { signal });
            /** @type {any} */
            const json = await response.json();
            this.online.set(json, Date.now());
            ok = true;
        } catch (error) {
            if (this.abort.signal.aborted) {
                return;
            }
            this.log[this.onlineFailed ? 'debug' : 'warn'](`Cannot load the weather from Open-Meteo: ${error.message}`);
        }
        this.onlineFailed = !ok;
        this.publish('weather.online', ok);
        this.setTimeout(() => void this.updateOnlineWeather(), ok ? ONLINE_INTERVAL_MS : ONLINE_RETRY_MS);
        if (ok) {
            void this.publishAll();
        }
    }

    /** Adds the evaporation since the last call and dries out the soil. */
    updateEvaporation() {
        const now = Date.now();
        const last = this.data.evaporationTs || now;
        this.data.evaporationTs = now;
        const hours = Math.min(Math.max(0, now - last) / 3600000, 14 * 24);
        const temperature = this.weatherOf('temperature') ?? this.weatherOf('temperatureMax');
        const wind = this.weatherOf('wind', 3600000);
        const brightness = this.weatherOf('brightness', 3600000);
        const sun = this.location ? sunPosition(new Date(now), this.location) : null;
        const calculated = this.cfg.zones.filter(z => z.control === 'calculated' || z.control === 'combined');
        /** @type {Record<string, number>} */
        const perZone = {};
        let mm;
        if (temperature === null || hours > 1) {
            mm = ((this.evaporationLog?.daily ?? DEFAULT_EVAPORATION) * hours) / 24;
            for (const zone of calculated) {
                const { daily } = zone.evaporationLog;
                const normal = mm * (zone.normalEvaporation / normalEvaporation(null, this.location));
                perZone[zone.id] = daily === null ? normal : (daily * hours) / 24;
            }
        } else {
            const clearSky = sun ? weather.clearSkyRadiation(sun.altitude) : 300;
            const radiation = brightness ?? clearSky * weather.DEFAULT_CLOUD_FACTOR;
            const input = {
                temperature,
                humidity: this.weatherOf('humidity') ?? 60,
                wind,
                radiation,
                clearSky,
            };
            mm = hours * weather.evaporationPerHour(input);
            this.evaporationLog?.add(mm, now);
            for (const zone of calculated) {
                const received = sun ? zoneRadiation(zone.sun, sun, radiation, clearSky) : radiation;
                perZone[zone.id] = hours * weather.evaporationPerHour({ ...input, received });
                zone.evaporationLog.add(perZone[zone.id], now);
            }
        }
        const rain = this.takeRain(last, now);
        this.data.rainTotal = round((this.data.rainTotal || 0) + rain, 3);
        for (const zone of calculated) {
            const saved = this.data.zones[zone.id];
            const evaporation = (perZone[zone.id] || 0) * this.growthOf(zone);
            if (zone.control === 'combined') {
                const change = evaporation - (zone.rainExposed ? rain : 0);
                saved.demand = updateDemand(saved.demand, change / zone.normalEvaporation);
            } else {
                saved.moisture = updateMoisture(zone, saved.moisture, { evaporation, rain });
            }
        }
        this.save();
    }

    /**
     * Rain since the last call, from a counter that may be reset at midnight or from the internet.
     *
     * @param {number} from - Time of the last call in ms
     * @param {number} to - Now in ms
     * @returns {number} Rain in mm
     */
    takeRain(from, to) {
        if (!this.cfg.weather.rainCounter) {
            return this.online.isFresh(to) ? this.online.rainBetween(from, to) : 0;
        }
        const counter = this.numberOf(this.cfg.weather.rainCounter);
        if (counter === null) {
            return 0;
        }
        const last = this.data.rainCounter;
        this.data.rainCounter = counter;
        if (last === null || last === undefined) {
            return 0;
        }
        const rain = counter >= last ? counter - last : counter;
        return rain <= 100 ? rain : 0;
    }

    /**
     * @param {any} zone - Zone
     * @param {Date} [date] - Day
     * @returns {number} Share of the demand of fully grown plants
     */
    growthOf(zone, date = new Date()) {
        return growthFactor(zone.growth, zone.plantedOn, date);
    }

    /**
     * Soil moisture of a zone.
     *
     * @param {any} zone - Zone
     * @returns {number | null} Moisture in %, null if unknown
     */
    moistureOf(zone) {
        if (zone.control === 'calculated') {
            return this.data.zones[zone.id].moisture;
        }
        const state = zone.control === 'sensor' ? this.foreign.get(zone.moistureState) : undefined;
        if (!state || Date.now() - state.ts > 2 * 86400000) {
            return null;
        }
        if (typeof state.val === 'boolean') {
            return state.val !== zone.moistureInvert ? 100 : 0;
        }
        const moisture = toNumber(state.val);
        return moisture !== null && zone.moistureInvert ? 100 - moisture : moisture;
    }

    // ---------------------------------------------------------------- automatic

    /** Regular check: schedule, warnings, next runs. */
    check() {
        const now = new Date();
        const from = this.lastCheck;
        this.lastCheck = now;
        this.updateSeason();
        this.updateFrost();
        if (dayKey(from) !== dayKey(now)) {
            this.tuneBaseDuration();
        }
        // after a standby or a clock change old start times are not made up for
        if (now > from && now.getTime() - from.getTime() < 5 * 60000) {
            const context = {
                from,
                to: now,
                location: this.location,
                isHoliday: this.isHoliday(),
                lastDays: this.data.lastDays,
            };
            for (const row of dueRows(this.schedule, context)) {
                this.runSchedule(row);
            }
            const report = startTime(/** @type {any} */ ({ type: 'time', time: this.cfg.reportTime }), now, null);
            if (this.cfg.report && report && report > from && report <= now) {
                this.sendReport();
            }
        }
        // no pump may run without supervision, not even if its switch-on message was missed
        for (const pump of this.cfg.pumps) {
            if (toBool(this.foreign.get(pump.switchState)?.val)) {
                this.adoptPump(pump);
            }
        }
        this.irrigator.process();
        this.irrigator.checkRefill();
        this.checkRain();
        this.checkWarnings();
        void this.publishAll();
    }

    /**
     * Starts all zones of a schedule row.
     *
     * @param {import('./lib/types').ScheduleRow} row - Schedule row
     */
    runSchedule(row) {
        let started = false;
        for (const id of row.zones) {
            const zone = this.cfg.zones.find(z => z.id === id);
            const decision = this.decide(zone, row);
            if (decision.seconds && this.irrigator.add(zone, decision.seconds, 'schedule')) {
                started = true;
                this.data.zones[id].share = decision.share;
            } else if (decision.seconds) {
                decision.key = 'r_busy';
            }
            this.reportDecision(zone, decision.key, decision.values);
            if (decision.key === 'r_rain') {
                this.notify('info', 'skippedRain', { zone: zone.name, ...decision.values });
            }
        }
        if (started) {
            this.data.lastDays[row.key] = dayKey(new Date());
        }
        if (row.once) {
            this.data.onceDone[row.key] = dayKey(new Date());
        }
        this.save();
    }

    /**
     * Decides whether a zone is watered by the automatic.
     *
     * @param {any} zone - Zone
     * @param {import('./lib/types').ScheduleRow} row - Schedule row
     * @param {Date} [start] - Start time, now if not set
     * @returns {{ seconds: number; key: string; values: Record<string, any>; share?: number }} Decision
     */
    decide(zone, row, start = new Date()) {
        const no = (key, values = {}) => ({ seconds: 0, key, values });
        if (!this.controls.automatic) {
            return no('r_automaticOff');
        }
        if (this.data.winterBreak) {
            return no('r_winter');
        }
        if (this.isPausedAt(start)) {
            return no('r_paused');
        }
        if (!this.zoneEnabled[zone.id]) {
            return no('r_zoneOff');
        }
        const isToday = dayKey(start) === dayKey(new Date());
        const { maxTemperature } = this.weatherFactor(!isToday);
        if (row.minTemperature !== null && maxTemperature !== null && maxTemperature < row.minTemperature) {
            return no('r_temperature', { temperature: round(maxTemperature, 1) });
        }
        const temperature = this.temperatureAt(start);
        if (this.cfg.frost && temperature !== null && temperature <= this.cfg.frostTemperature) {
            return no('r_frost', { temperature: round(temperature, 1) });
        }
        const rain = this.weatherOf('rainToday');
        if (isToday && zone.rainExposed && rain !== null && rain >= this.cfg.weather.rainThreshold) {
            return no('r_rain', { rain: round(rain, 1) });
        }
        const share = row.fixedSeconds ? 1 : (this.division().zones[zone.id] ?? 1);
        const { seconds } = this.calculateDuration(zone, row, false, share);
        if (!seconds && zone.control === 'combined') {
            return no('r_demand', { demand: round(this.data.zones[zone.id].demand * 100, 0) });
        }
        if (!seconds) {
            return no('r_moist', { moisture: round(this.moistureOf(zone) ?? 0, 0) });
        }
        const duration = formatSeconds(seconds);
        return share < 1
            ? { seconds, share, key: 'r_shared', values: { duration, share: round(share * 100, 0) } }
            : { seconds, share, key: 'r_started', values: { duration } };
    }

    /**
     * @param {Date} date - Point in time
     * @returns {number | null} Temperature now, or the forecast for later
     */
    temperatureAt(date) {
        const now = Date.now();
        if (date.getTime() - now > 3600000) {
            return this.online.isFresh(now) ? this.online.at('temperature', date.getTime()) : null;
        }
        return this.weatherOf('temperature');
    }

    /**
     * @param {any} zone - Zone
     * @param {{ factor: number; fixedSeconds: number }} row - Schedule row
     * @param {boolean} [force] - Ignore the soil moisture
     * @param {number} [share] - Share of the normal amount if the water is divided
     * @returns {{ seconds: number }} Runtime
     */
    calculateDuration(zone, row, force = false, share = 1) {
        const { factor, maxTemperature } = this.weatherFactor();
        return zoneDuration({
            zone,
            maxSeconds: zone.maxSeconds,
            flow: zone.learner.flow,
            weatherFactor: factor,
            maxTemperature,
            vacationFactor: this.vacationFactor * share,
            growth: this.growthOf(zone),
            moisture: this.moistureOf(zone),
            demand: this.data.zones[zone.id].demand,
            runsPerDay: zone.runsPerDay,
            heatBoost: this.cfg.heatBoost,
            rowFactor: row.factor,
            fixedSeconds: row.fixedSeconds,
            force,
        });
    }

    /**
     * Publishes why a zone was watered or not.
     *
     * @param {any} zone - Zone
     * @param {string} key - Text
     * @param {Record<string, any>} [values] - Values for the text
     */
    reportDecision(zone, key, values) {
        const text = this.t(key, values);
        (this.data.zones[zone.id] ||= {}).lastResult = `${formatDateTime(new Date())} ${text}`;
        this.log.info(`Zone "${zone.name}": ${createTranslator('en')(key, values)}`);
        void this.setState(`zones.${zone.id}.lastResult`, {
            val: `${formatDateTime(new Date())} ${text}`,
            ack: true,
        });
        void this.setState('status.lastDecision', { val: `${zone.name}: ${text}`, ack: true });
    }

    /** Starts the winter break on cold days and reminds of its end in spring. */
    updateSeason() {
        const { cfg, data } = this;
        const maxTemperature = this.weatherOf('temperatureMax');
        const { state, event } = updateSeason({
            now: new Date(),
            today: dayKey(new Date()),
            period: cfg.winterPeriod,
            limits: cfg.season ? { winter: cfg.winterTemperature, spring: cfg.springTemperature } : null,
            maxTemperature,
            southern: !!this.location && this.location.latitude < 0,
            state: {
                winterBreak: data.winterBreak,
                endedOn: data.flags.winterEnded || '',
                skipPeriod: !!data.flags.skipPeriod,
                springHint: !!data.flags.springHint,
            },
        });
        data.winterBreak = state.winterBreak;
        data.flags.skipPeriod = state.skipPeriod;
        data.flags.springHint = state.springHint;
        if (!event) {
            return;
        }
        this.irrigator.refillCancel = this.irrigator.refillCancel || state.winterBreak;
        const texts = { cold: 'winter', date: 'winterDate', over: 'winterOver', hint: 'spring' };
        this.notify('info', texts[event], {
            temperature: round(maxTemperature ?? 0, 1),
            date: String(this.config.winterTo || ''),
        });
        this.save();
    }

    /** Warns once per cold spell and keeps the water supply closed in the frost. */
    updateFrost() {
        const { cfg, data, irrigator } = this;
        const temperature = this.weatherOf('temperature');
        const isCold = cfg.frost && temperature !== null && temperature <= cfg.frostTemperature;
        irrigator.refillAllowed = !data.winterBreak && !isCold;
        irrigator.refillCancel = irrigator.refillCancel || isCold;
        const now = new Date();
        // a message in the middle of the night would be too late anyway
        if (!cfg.frost || now.getHours() < 9 || now.getHours() > 21) {
            return;
        }
        const values = [temperature, this.weatherOf('temperatureMin')].filter(value => value !== null);
        const { lastCold, warn } = checkFrost({
            today: dayKey(now),
            minTemperature: values.length ? Math.min(...values) : null,
            limit: cfg.frostTemperature,
            lastCold: data.flags.lastCold || '',
        });
        if (warn) {
            this.notify('warn', cfg.rainFed ? 'frostRain' : 'frost', { temperature: round(Math.min(...values), 1) });
        }
        if (lastCold !== data.flags.lastCold) {
            data.flags.lastCold = lastCold;
            this.save();
        }
    }

    /** Level, sensor and forecast warnings. */
    checkWarnings() {
        const { barrel, data, cfg } = this;
        const now = Date.now();
        if (data.vacationUntil && dayKey(new Date()) > data.vacationUntil) {
            data.vacationUntil = '';
            this.controls.vacation = false;
            void this.setState('control.vacation', { val: false, ack: true });
            void this.setState('control.vacationUntil', { val: '', ack: true });
            this.save();
        }
        if (barrel.hasSensor && !this.controls.ignoreSensor) {
            const faulty = barrel.filter.isFaulty(now);
            if (faulty && !this.sensorFault && this.oncePerDay('sensorFault')) {
                this.notify('warn', 'sensorFault');
            }
            this.sensorFault = faulty;
            const reading = this.foreign.get(cfg.barrel.levelState);
            const hours = reading ? (now - reading.ts) / 3600000 : 0;
            if (hours > cfg.sensorTimeoutHours && this.oncePerDay('sensorSilent')) {
                this.notify('warn', 'sensorSilent', { hours: Math.round(hours) });
            }
        }
        if (this.measureRequest && now - this.measureRequest.since > MEASURE_TIMEOUT_MS) {
            this.measureRequest = null;
            this.notify('warn', 'measureFailed');
        }
        const percent = barrel.percent;
        if (percent === null || this.controls.ignoreSensor || data.winterBreak || !this.irrigator.idle) {
            return;
        }
        if (percent <= cfg.lowPercent && !data.flags.low) {
            data.flags.low = true;
            const liters = this.expectedRain(2);
            this.notify('warn', 'low', {
                level: this.levelText(),
                rain: liters >= 1 ? this.t('lowRain', { liters: round(liters, 0) }) : '',
            });
            this.save();
        } else if (percent > cfg.lowPercent + 10 && data.flags.low) {
            data.flags.low = false;
            this.save();
        }
        const { days, division } = this.forecast();
        if (division.share < 1 && !data.flags.divided && this.oncePerDay('division')) {
            this.notify('info', 'divided', {
                days: this.divisionDays,
                zones: cfg.zones
                    .filter(z => division.zones[z.id] !== undefined)
                    .map(z => `${z.name} ${round(division.zones[z.id] * 100, 0)} %`)
                    .join(', '),
            });
        }
        data.flags.divided = division.share < 1;
        if (days !== null && days <= cfg.warnDays && this.controls.automatic && this.oncePerDay('daysLeft')) {
            this.notify('warn', 'daysLeft', { days, level: this.levelText() });
        }
    }

    /**
     * Rain of the next days in mm, each for 24 hours from now on.
     *
     * @returns {number[]} Rain per day
     */
    rainForecast() {
        const now = Date.now();
        const days = this.online.isFresh(now)
            ? Array.from({ length: 7 }, (_, i) => this.online.rainBetween(now + i * DAY_MS, now + (i + 1) * DAY_MS))
            : [];
        const own = this.numberOf(this.cfg.weather.rainTomorrow);
        if (own !== null) {
            days[0] = own;
        }
        return days;
    }

    /**
     * @returns {number[]} Water from rain for the next days in liters, empty as long as the yield is unknown
     */
    rainLiters() {
        const { litersPerMm } = this.rainYield;
        return this.cfg.rainFed && litersPerMm ? this.rainForecast().map(mm => mm * litersPerMm) : [];
    }

    /**
     * @param {number} days - Number of days
     * @returns {number} Water from rain that still fits into the barrel, in liters
     */
    expectedRain(days) {
        const liters = this.rainLiters()
            .slice(0, days)
            .reduce((a, b) => a + b, 0);
        const { liters: level, model } = this.barrel;
        return level === null || !model.capacity ? liters : Math.min(liters, Math.max(0, model.capacity - level));
    }

    /**
     * @returns {number} So many days the water has to last
     */
    get divisionDays() {
        const until = this.controls.vacation ? this.data.vacationUntil : '';
        const vacation = until ? daysBetween(dayKey(new Date()), until) + 1 : 0;
        return Math.min(Math.max(this.cfg.divisionDays, vacation), 60);
    }

    /**
     * @returns {{ tomorrow: number; days: number | null; until: string; division: { share: number; zones: Record<string, number> } }} Forecast
     */
    forecast() {
        const active = this.controls.automatic && !this.data.winterBreak;
        if (!active) {
            return { tomorrow: 0, days: null, until: '', division: { share: 1, zones: {} } };
        }
        const { factor, maxTemperature } = this.weatherFactor(true);
        const date = addDays(new Date(), 1);
        const zones = this.cfg.zones
            .filter(z => this.zoneEnabled[z.id])
            .map(z => ({ ...z, evaporation: z.evaporationLog.daily, growthFactor: this.growthOf(z, date) }));
        const needs = estimateZones({
            zones,
            schedule: this.schedule,
            now: new Date(),
            maxTemperature,
            weatherFactor: factor,
            evaporation: this.evaporationLog?.daily ?? DEFAULT_EVAPORATION * factor,
            vacationFactor: this.vacationFactor,
            heatBoost: this.cfg.heatBoost,
        });
        const { liters, model } = this.barrel;
        const rain = this.rainLiters();
        const division =
            this.cfg.division && !this.cfg.refill.valveState
                ? divideWater({
                      liters,
                      zones: zones.map(z => ({ id: z.id, need: needs[z.id], priority: z.priority })),
                      rain,
                      capacity: model.capacity,
                      days: this.divisionDays,
                  })
                : { share: 1, zones: {} };
        const total = Object.values(needs).reduce((a, b) => a + b, 0);
        const tomorrow = round(total * division.share, 2);
        // the last days say nothing about the consumption as soon as the water is divided
        const need = division.share < 1 ? tomorrow : dailyNeed(tomorrow, this.lastDailyLiters(7));
        const days =
            liters === null || !need ? null : round(lastsFor({ liters, need, rain, capacity: model.capacity }), 1);
        const until = days === null ? '' : dayKey(addDays(new Date(), Math.floor(days)));
        return { tomorrow, days, until, division };
    }

    /**
     * @returns {{ share: number; zones: Record<string, number> }} How the water is divided
     */
    division() {
        return this.forecast().division;
    }

    /** Sends the daily report. */
    sendReport() {
        const { days } = this.forecast();
        const rain = this.expectedRain(1);
        this.notify('info', 'report', {
            liters: round(this.litersOf(dayKey(new Date())), 1),
            runs: this.data.flags.runsDay === dayKey(new Date()) ? this.data.flags.runs : 0,
            level: this.levelText(),
            days: days === null ? '' : this.t('reportDays', { days }),
            rain: rain >= 1 ? this.t('reportRain', { liters: round(rain, 0) }) : '',
            next: this.nextRunText() || this.t('nextNone'),
        });
    }

    // ---------------------------------------------------------------- consumption

    /**
     * Books the water of a zone.
     *
     * @param {any} zone - Zone
     * @param {number} seconds - Runtime
     * @param {number} liters - Consumption
     * @param {number} [share] - Share of the normal amount if the water is divided
     */
    bookConsumption(zone, seconds, liters, share = 1) {
        const today = dayKey(new Date());
        let day = this.data.days.find(d => d.date === today);
        if (!day) {
            day = { date: today, zones: {} };
            this.data.days.push(day);
            this.data.days = this.data.days.slice(-HISTORY_DAYS);
        }
        const entry = (day.zones[zone.id] ||= { l: 0, s: 0 });
        entry.l = round(entry.l + liters, 3);
        entry.s = Math.round(entry.s + seconds);
        const saved = this.data.zones[zone.id];
        // if the water is divided the smaller amount is enough, otherwise the next run would make up for it
        const reduced = this.vacationFactor * share;
        if (zone.control === 'calculated') {
            saved.moisture = updateMoisture(zone, saved.moisture, { liters: liters / reduced });
        } else if (zone.control === 'combined') {
            const normal = zone.baseSeconds * zone.runsPerDay * reduced;
            saved.demand = updateDemand(saved.demand, -seconds / normal);
        }
        this.save();
    }

    /**
     * @param {string} date - Day key
     * @param {string} [zoneId] - Only this zone
     * @returns {number} Liters
     */
    litersOf(date, zoneId) {
        const day = this.data.days.find(d => d.date === date);
        /** @type {[string, { l: number }][]} */
        const entries = Object.entries(day?.zones || {});
        return entries.filter(([id]) => !zoneId || id === zoneId).reduce((sum, [, e]) => sum + e.l, 0);
    }

    /**
     * Consumption of the last complete days.
     *
     * @param {number} count - Number of days
     * @returns {number[]} Liters per day, only since the first recorded day
     */
    lastDailyLiters(count) {
        const first = this.data.days[0]?.date;
        const result = [];
        for (let i = 1; i <= count; i++) {
            const date = dayKey(addDays(new Date(), -i));
            if (first && date >= first) {
                result.push(this.litersOf(date));
            }
        }
        return result;
    }

    /** Counts the runs of today for the daily report. */
    countRun() {
        const today = dayKey(new Date());
        const { flags } = this.data;
        flags.runs = flags.runsDay === today ? flags.runs + 1 : 1;
        flags.runsDay = today;
    }

    /**
     * Remembers a run for the history.
     *
     * @param {any} job - Job
     * @param {string | null} fault - Fault
     */
    addRun(job, fault) {
        this.runs.push({
            time: formatDateTime(new Date()),
            zone: job.zone?.name || job.pump.name,
            source: job.source,
            seconds: job.ran,
            liters: round(job.delivered, 2),
            measured: !!job.measured,
            flow: job.zone ? job.zone.learner.flow : job.pump.defaultFlow,
            fault: fault || '',
        });
        this.runs = this.runs.slice(-RUN_HISTORY);
        void this.setState('statistics.runs', { val: JSON.stringify(this.runs), ack: true });
    }

    /**
     * Trend of the last 3 days against the 3 days before, like a moving average.
     *
     * @returns {number} Liters per day
     */
    get trend() {
        const days = this.lastDailyLiters(6);
        const mean = list => list.reduce((a, b) => a + b, 0) / list.length;
        return days.length === 6 ? round(mean(days.slice(0, 3)) - mean(days.slice(3)), 2) : 0;
    }

    /** Follows the consumption with the basic duration, in small steps and at most once a week. */
    tuneBaseDuration() {
        const days = this.lastDailyLiters(30);
        const last = this.data.flags.baseTuned;
        // less water because of a low barrel is no sign of a smaller demand
        if (
            !this.cfg.autoBase ||
            this.data.flags.divided ||
            days.length < 10 ||
            (last && daysBetween(last, dayKey(new Date())) < 7)
        ) {
            return;
        }
        const mean = list => list.reduce((a, b) => a + b, 0) / list.length;
        const short = mean(days.slice(0, 3));
        const long = mean(days);
        if (short <= 0 || long <= 0 || (short <= long * 1.25 && short >= long * 0.75)) {
            return;
        }
        for (const zone of this.cfg.zones.filter(z => z.control === 'weather' || z.control === 'sensor')) {
            const saved = this.data.zones[zone.id];
            const before = zone.baseSeconds;
            const wanted = before * (short > long ? 1.05 : 0.95);
            const after = Math.round(Math.min(Math.max(wanted, saved.baseSetting / 2), saved.baseSetting * 2));
            if (after !== before) {
                zone.baseSeconds = after;
                saved.baseSeconds = after;
                this.notify('info', 'baseChanged', {
                    zone: zone.name,
                    before,
                    after,
                    short: round(short, 1),
                    long: round(long, 1),
                });
            }
        }
        this.data.flags.baseTuned = dayKey(new Date());
        this.save();
    }

    // ---------------------------------------------------------------- events of the irrigator

    /**
     * @param {string} event - Event
     * @param {any} data - Details
     */
    onIrrigatorEvent(event, data) {
        const job = data?.job;
        const zone = job?.zone;
        const label = zone?.name || job?.pump?.name;
        switch (event) {
            case 'start': {
                const now = Date.now();
                this.data.active[job.pump.id] = {
                    zone: zone?.id || null,
                    since: now,
                    until: now + data.seconds * 1000,
                };
                void this.writeData();
                if (job.ran === 0) {
                    this.countRun();
                    this.log.info(`"${label}" runs for ${job.total} s (${job.source})`);
                    this.notify('info', 'started', {
                        zone: label,
                        duration: formatSeconds(job.total),
                        level: this.levelText(),
                    });
                }
                break;
            }
            case 'stopped':
                delete this.data.active[job.pump.id];
                this.forceLevelUntil = Date.now() + 10 * 60000;
                this.reportFault(job, label, data.fault);
                break;
            case 'consumed':
                this.onConsumed(job, data);
                break;
            case 'finished':
                this.addRun(job, data.fault);
                if (!data.fault && job.source !== 'test' && job.ran > 0) {
                    this.notify('info', 'finished', {
                        zone: label,
                        duration: formatSeconds(job.ran),
                        liters: round(job.delivered, 1),
                        estimated: job.measured ? '' : this.t('estimated'),
                        level: this.levelText(),
                    });
                }
                break;
            case 'blocked':
                if (zone) {
                    this.reportDecision(zone, 'r_empty');
                }
                this.addRun(job, 'empty');
                if (this.oncePerDay(`empty_${zone?.id}`)) {
                    this.notify('warn', 'blockedEmpty', { zone: label });
                }
                break;
            case 'stuck':
                this.pumpFaults[data.pump.id] = true;
                void this.setState(`pumps.${data.pump.id}.fault`, { val: true, ack: true });
                this.notify('warn', 'stuck', { pump: data.pump.name });
                break;
            case 'refillStart':
                this.notify('info', 'refillStart');
                break;
            case 'refillEnd':
                this.data.refillLocked = this.irrigator.refillLocked;
                this.forceLevelUntil = Date.now() + 10 * 60000;
                if (data.result === 'ok') {
                    this.notify('info', 'refillOk', { percent: round(data.percent ?? 0, 0) });
                } else if (data.result !== 'cancelled') {
                    this.notify('warn', 'refillFailed', { reason: this.t(`refill_${data.result}`) });
                }
                this.save();
                break;
            case 'error':
                this.log.error(`Watering failed: ${data.message}`);
                break;
            case 'tick':
                if (Math.round((job.endsAt - Date.now()) / 1000) % 5) {
                    return;
                }
                break;
        }
        void this.publishRunning();
    }

    /**
     * @param {any} job - Job
     * @param {string} label - Name for messages
     * @param {string | null} fault - Fault
     */
    reportFault(job, label, fault) {
        if (fault === 'noLoad') {
            this.notify('warn', 'noLoad', { pump: job.pump.name });
        } else if (fault === 'empty') {
            this.notify('warn', 'stoppedEmpty', { zone: label });
        }
        if (fault !== 'empty') {
            this.pumpFaults[job.pump.id] = fault === 'noLoad';
            void this.setState(`pumps.${job.pump.id}.fault`, { val: fault === 'noLoad', ack: true });
        }
    }

    /**
     * Learns the flow and books the consumption.
     *
     * @param {any} job - Job
     * @param {any} data - Measured consumption
     */
    onConsumed(job, data) {
        const { zone, pump } = job;
        job.measured = job.measured !== false && data.measured;
        const saved = zone && this.data.zones[zone.id];
        this.rainYield.addDrawn(data.liters);
        if (!zone) {
            this.save();
            return;
        }
        if (data.measured) {
            const result = zone.learner.evaluate(data.seconds, data.liters);
            this.log.debug(
                `Zone "${zone.name}": ${data.liters} l in ${data.seconds} s = ${result.mlPerMin} ml/min, ${result.result}`,
            );
            void this.setState(`zones.${zone.id}.lastMeasurement`, {
                val: this.t(`m_${result.result}`, {
                    liters: round(data.liters, 2),
                    seconds: data.seconds,
                    flow: result.mlPerMin,
                }),
                ack: true,
            });
            if (result.anomaly && this.cfg.anomaly) {
                this.notify('warn', result.anomaly, {
                    zone: zone.name,
                    liters: round(data.liters, 1),
                    expected: round(result.expected, 1),
                });
            }
        }
        if (data.seconds > 0) {
            saved.lastRun = formatDateTime(new Date());
            this.bookConsumption(zone, data.seconds, data.liters, job.source === 'schedule' ? saved.share : 1);
            this.data.lastZone[pump.id] = zone.id;
        }
        void this.publishAll();
    }

    /**
     * Takes over a pump that was switched on from outside.
     *
     * @param {any} pump - Pump
     */
    adoptPump(pump) {
        const candidates = this.cfg.zones.filter(z => z.pumpId === pump.id);
        const open = candidates.filter(z => z.valveState && toBool(this.foreign.get(z.valveState)?.val));
        const zone =
            open.length === 1 ? open[0] : candidates.length === 1 && !candidates[0].valveState ? candidates[0] : null;
        const useZone = zone && pump.externalMode === 'zone';
        const seconds = useZone ? this.calculateDuration(zone, TEST_SCHEDULE, true).seconds : pump.maxSeconds;
        this.irrigator.adopt(pump, zone, seconds);
    }

    // ---------------------------------------------------------------- publishing

    /**
     * @param {string} id - State
     * @param {any} val - Value
     */
    publish(id, val) {
        void this.setStateChangedAsync(id, { val, ack: true });
    }

    /** Values that change while something is running. */
    async publishRunning() {
        if (!this.ready) {
            return;
        }
        const { irrigator, barrel, cfg } = this;
        const now = Date.now();
        for (const pump of cfg.pumps) {
            this.publish(
                `pumps.${pump.id}.running`,
                irrigator.active.some(j => j.running && j.pump.id === pump.id),
            );
        }
        for (const zone of cfg.zones) {
            const job = irrigator.active.find(j => j.running && j.zone?.id === zone.id);
            const waiting = irrigator.queue.find(j => j.zone?.id === zone.id);
            const part = job ? Math.max(0, Math.round((job.endsAt - now) / 1000)) : 0;
            this.publish(`zones.${zone.id}.running`, !!job);
            this.publish(`zones.${zone.id}.active`, !!job || !!waiting);
            this.publish(`zones.${zone.id}.remaining`, job ? part : waiting ? waiting.seconds : 0);
        }
        this.publish(
            'status.queue',
            JSON.stringify(irrigator.queue.map(j => ({ zone: j.zone?.name, seconds: j.seconds }))),
        );
        this.publish('status.active', irrigator.active.length > 0);
        this.publish('status.text', this.statusText());
        if (cfg.refill.valveState) {
            this.publish('barrel.refillActive', irrigator.refillActive);
            this.publish('barrel.refillLocked', irrigator.refillLocked);
        }
        const liters = this.currentLiters();
        if (liters !== null) {
            this.publish('barrel.level', round(liters, 1));
            if (barrel.model.capacity) {
                this.publish('barrel.percent', round(barrel.model.percent(liters), 0));
            }
        }
        this.publishSummary();
    }

    /** Everything the widget shows, in one state. */
    publishSummary() {
        const { barrel, cfg, irrigator } = this;
        const { days } = this.forecast();
        const liters = this.currentLiters();
        const now = Date.now();
        const today = dayKey(new Date());
        const temperature = this.weatherOf('temperature');
        this.publish(
            'status.summary',
            JSON.stringify({
                status: this.statusText(),
                automatic: this.controls.automatic,
                paused: this.isPausedAt(new Date()),
                winterBreak: !!this.data.winterBreak,
                low: barrel.percent !== null && barrel.percent <= cfg.lowPercent,
                overflow: barrel.hasSensor && !!barrel.overflow,
                sensorOk: !barrel.hasSensor || (barrel.lastReading > 0 && !barrel.filter.isFaulty(now)),
                raining: cfg.rainFed && this.isRaining(),
                frost: !!cfg.frost && temperature !== null && temperature <= cfg.frostTemperature,
                refilling: !!cfg.refill.valveState && !!irrigator.refillActive,
                liters: liters === null ? null : round(liters, 1),
                percent: liters === null || !barrel.model.capacity ? null : round(barrel.model.percent(liters), 0),
                daysLeft: days,
                rainExpected: round(this.expectedRain(1), 0),
                today: round(this.litersOf(today), 1),
                next: this.nextRunText(),
                zones: cfg.zones.map(zone => {
                    const job = irrigator.active.find(j => j.running && j.zone?.id === zone.id);
                    const next = this.nextRunOf(zone);
                    const moisture = this.moistureOf(zone);
                    return {
                        id: zone.id,
                        name: zone.name,
                        running: !!job,
                        waiting: !job && irrigator.isBusy(zone.id),
                        remaining: job ? Math.max(0, Math.round((job.endsAt - now) / 1000)) : 0,
                        today: round(this.litersOf(today, zone.id), 1),
                        automatic: !!this.zoneEnabled[zone.id],
                        fault: !!this.pumpFaults[zone.pumpId],
                        lastRun: this.data.zones[zone.id]?.lastRun || '',
                        lastResult: this.data.zones[zone.id]?.lastResult || '',
                        moisture: moisture === null ? null : round(moisture, 0),
                        next: next ? formatDateTime(next.start) : '',
                    };
                }),
            }),
        );
    }

    /**
     * @returns {number | null} Liters including what is pumped out right now
     */
    currentLiters() {
        const { barrel, irrigator } = this;
        if (barrel.liters === null) {
            return null;
        }
        const now = Date.now();
        const used = irrigator.active
            .filter(job => job.running)
            .reduce((sum, job) => sum + this.litersOfRunning(job, now), 0);
        return Math.max(0, barrel.liters - used);
    }

    /**
     * @param {any} job - Running job
     * @param {number} now - Time in ms
     * @returns {number} Estimated liters since the start of the current part
     */
    litersOfRunning(job, now) {
        const active = this.data.active[job.pump.id];
        return active ? this.irrigator.litersFor(job.zone, job.pump, (now - active.since) / 1000) : 0;
    }

    /** Publishes everything. */
    async publishAll() {
        if (!this.ready) {
            return;
        }
        await this.publishRunning();
        const { barrel, cfg, data } = this;
        const now = new Date();
        const sun = this.location ? sunPosition(now, this.location) : null;
        const today = dayKey(now);
        const { tomorrow, days, until, division } = this.forecast();
        const week = Array.from({ length: 7 }, (_, i) => dayKey(addDays(now, -i)));
        for (const zone of cfg.zones) {
            const id = `zones.${zone.id}`;
            const next = this.nextRunOf(zone);
            this.publish(`${id}.duration`, this.calculateDuration(zone, TEST_SCHEDULE).seconds);
            this.publish(`${id}.nextRun`, next ? formatDateTime(next.start) : '');
            this.publish(`${id}.lastRun`, data.zones[zone.id].lastRun || '');
            this.publish(`${id}.litersToday`, round(this.litersOf(today, zone.id), 1));
            this.publish(
                `${id}.litersWeek`,
                round(
                    week.reduce((sum, d) => sum + this.litersOf(d, zone.id), 0),
                    1,
                ),
            );
            this.publish(`${id}.runtimeToday`, data.days.find(d => d.date === today)?.zones[zone.id]?.s || 0);
            this.publish(`${id}.flowRate`, zone.learner.flow);
            this.publish(`${id}.baseDuration`, zone.baseSeconds);
            this.publish(`${id}.inSun`, !!sun && isInSun(zone.sun, sun));
            if (zone.growth !== 'none') {
                this.publish(`${id}.growth`, round(this.growthOf(zone) * 100, 0));
            }
            if (cfg.division) {
                this.publish(`${id}.share`, round((division.zones[zone.id] ?? 1) * 100, 0));
            }
            if (zone.control === 'combined') {
                this.publish(`${id}.demand`, round(data.zones[zone.id].demand * 100, 0));
            }
            if (zone.control === 'calculated' || zone.control === 'combined') {
                const dailyEvaporation = zone.evaporationLog.daily;
                this.publish(`${id}.evaporation`, dailyEvaporation === null ? null : round(dailyEvaporation, 1));
            }
            if (zone.control === 'calculated' || zone.control === 'sensor') {
                const moisture = this.moistureOf(zone);
                this.publish(`${id}.soilMoisture`, moisture === null ? null : round(moisture, 0));
            }
        }
        for (const pump of cfg.pumps) {
            const own = cfg.zones.filter(z => z.pumpId === pump.id);
            const zone = own.find(z => z.id === data.lastZone[pump.id]) || own[0];
            this.publish(`pumps.${pump.id}.flowRate`, zone ? zone.learner.flow : pump.defaultFlow);
        }
        const lastWeek = this.lastDailyLiters(7);
        this.publish('barrel.capacity', round(barrel.model.capacity, 1));
        this.publish('barrel.daysLeft', days);
        this.publish('barrel.lastsUntil', until);
        this.publish('barrel.today', round(this.litersOf(today), 1));
        this.publish('barrel.yesterday', round(this.litersOf(dayKey(addDays(now, -1))), 1));
        this.publish(
            'barrel.average',
            lastWeek.length ? round(lastWeek.reduce((a, b) => a + b, 0) / lastWeek.length, 1) : 0,
        );
        this.publish('barrel.tomorrow', round(tomorrow, 1));
        this.publish('barrel.low', barrel.percent !== null && barrel.percent <= cfg.lowPercent);
        this.publishStatistics();
        if (cfg.division) {
            this.publish('barrel.divided', division.share < 1);
        }
        if (cfg.rainFed) {
            const { litersPerMm } = this.rainYield;
            this.publish('barrel.rainYield', litersPerMm === null ? null : round(litersPerMm, 2));
            this.publish('barrel.rainExpected', round(this.expectedRain(1), 1));
        }
        if (barrel.hasSensor) {
            if (barrel.model.hasGeometry) {
                const height = barrel.filtered === null ? null : Math.max(0, barrel.model.heightOf(barrel.filtered));
                this.publish('barrel.waterHeight', height === null ? null : round(height, 1));
            }
            this.publish('barrel.sensorValue', barrel.filtered === null ? null : round(barrel.filtered, 1));
            this.publish('barrel.sensorOk', barrel.lastReading > 0 && !barrel.filter.isFaulty(now.getTime()));
            this.publish('barrel.overflow', barrel.overflow);
        }
        const daily = this.evaporationLog?.daily ?? null;
        const temperatures = ['temperature', 'temperatureMax']
            .map(name => this.weatherOf(name))
            .filter(value => value !== null);
        const sum = temperatures.reduce((a, b) => a + b, 0);
        this.publish('weather.temperature', temperatures.length ? round(sum / temperatures.length, 1) : null);
        this.publish('weather.factor', round(this.weatherFactor().factor, 2));
        this.publish('weather.evaporation', daily === null ? null : round(daily, 1));
        const minTemperature = this.weatherOf('temperatureMin');
        this.publish('weather.minTemperature', minTemperature === null ? null : round(minTemperature, 1));
        const rain = this.rainForecast()[0];
        this.publish('weather.rainForecast', rain === undefined ? null : round(rain, 1));
        this.publish('status.paused', this.isPausedAt(now));
        this.publish('status.winterBreak', data.winterBreak);
        this.publish('status.nextRun', this.nextRunText());
        this.publish('status.preview', this.previewText());
        this.publish(
            'control.pauseFrom',
            data.pauseUntil > now.getTime() ? formatDateTime(new Date(data.pauseFrom)) : '',
        );
        this.publish(
            'control.pauseUntil',
            data.pauseUntil > now.getTime() ? formatDateTime(new Date(data.pauseUntil)) : '',
        );
        this.publish(
            'status.history',
            JSON.stringify(data.days.map(d => ({ date: d.date, liters: round(this.litersOf(d.date), 1) }))),
        );
    }

    /** Publishes the totals of the last days. */
    publishStatistics() {
        const total = list => list.reduce((a, b) => a + b, 0);
        for (const count of [7, 30]) {
            const days = this.lastDailyLiters(count);
            this.publish(`statistics.last${count}Days`, round(total(days), 1));
            this.publish(`statistics.average${count}`, days.length ? round(total(days) / days.length, 2) : 0);
        }
        const { trend } = this;
        this.publish('statistics.trend', trend);
        this.publish('statistics.trendText', this.t(trend > 0.3 ? 'rising' : trend < -0.3 ? 'falling' : 'stable'));
    }

    /**
     * @param {any} zone - Zone
     * @returns {{ row: any; start: Date } | null} Next start
     */
    nextRunOf(zone) {
        if (!this.controls.automatic || this.data.winterBreak || !this.zoneEnabled[zone.id]) {
            return null;
        }
        const forecast = [this.weatherFactor().maxTemperature, this.weatherFactor(true).maxTemperature];
        return nextStart(this.schedule, zone.id, {
            now: new Date(),
            location: this.location,
            isHoliday: this.isHoliday(),
            lastDays: this.data.lastDays,
            isPaused: date => this.isPausedAt(date),
            // from the day after tomorrow on the temperature of tomorrow is the best guess
            isSkipped: (row, day) => {
                const temperature = forecast[Math.min(day, 1)];
                return row.minTemperature !== null && temperature !== null && temperature < row.minTemperature;
            },
        });
    }

    /**
     * @returns {string} Next planned start of all zones
     */
    nextRunText() {
        const all = this.cfg.zones
            .map(zone => ({ zone, next: this.nextRunOf(zone) }))
            .filter(e => e.next)
            .sort((a, b) => a.next.start - b.next.start);
        return all.length ? `${formatDateTime(all[0].next.start)} ${all[0].zone.name}` : '';
    }

    /**
     * @returns {string} What the adapter is doing
     */
    statusText() {
        const { irrigator, data, t } = this;
        const running = irrigator.active.filter(j => j.running);
        if (running.length) {
            return t('running', { zone: running.map(j => j.zone?.name || j.pump.name).join(', ') });
        }
        if (irrigator.refillActive) {
            return t('refilling');
        }
        if (irrigator.measuring) {
            return t('measuring');
        }
        if (!this.cfg.zones.length) {
            return t('notConfigured');
        }
        if (data.winterBreak) {
            return t('winterBreak');
        }
        if (!this.controls.automatic) {
            return t('off');
        }
        return this.isPausedAt(new Date())
            ? t('paused', { until: formatDateTime(new Date(data.pauseUntil)) })
            : t('idle');
    }

    // ---------------------------------------------------------------- incoming changes

    /**
     * Is called if a subscribed state changes
     *
     * @param {string} id - State ID
     * @param {ioBroker.State | null | undefined} state - State object
     */
    onStateChange(id, state) {
        if (!state || !this.irrigator) {
            return;
        }
        if (id.startsWith(`${this.namespace}.`)) {
            if (!state.ack) {
                this.onCommand(id.substring(this.namespace.length + 1), state.val).catch(error =>
                    this.log.error(`Cannot process ${id}: ${error.message}`),
                );
            }
            return;
        }
        const before = this.foreign.get(id);
        this.foreign.set(id, { val: state.val, ts: state.ts });
        if (id === this.cfg.barrel.levelState) {
            this.onLevel(state.val);
        }
        if (this.cfg.rainFed) {
            this.trackRain(id, state.val, before?.val);
        }
        if (id === this.cfg.weather.rainCounter && this.ready) {
            this.updateEvaporation();
        }
        for (const pump of this.cfg.pumps.filter(p => p.switchState === id)) {
            const isOn = toBool(state.val);
            if (isOn === toBool(before?.val)) {
                continue;
            }
            if (isOn) {
                this.adoptPump(pump);
            } else {
                this.irrigator.pumpWentOff(pump.id);
            }
        }
    }

    /**
     * New value of the level sensor.
     *
     * @param {any} val - State value
     */
    onLevel(val) {
        const { barrel, irrigator, cfg } = this;
        const now = Date.now();
        const raw = this.levelFrom(val);
        const valid = raw !== null && raw >= barrel.options.min && raw <= barrel.options.max;
        if (valid) {
            irrigator.addReading(raw);
            this.calibrationReadings?.values.push(raw);
        }
        // the surface is moving while water is pumped out
        if (irrigator.active.length || irrigator.measuring || this.controls.ignoreSensor) {
            return;
        }
        const contactOpen = !cfg.fillContactState || this.contactOpen();
        this.fillNotified = this.fillNotified && contactOpen;
        const raining = this.isRaining();
        if (!contactOpen && !irrigator.refillActive && now > this.forceLevelUntil && !raining) {
            return;
        }
        // rain can only raise the level, everything else is a wrong reading
        const byHand = !!cfg.fillContactState && contactOpen;
        const onlyRise = raining && !byHand && !irrigator.refillActive && !this.measureRequest;
        const accepted = barrel.addReading(raw, now, onlyRise);
        if (accepted && this.measureRequest && ++this.measureRequest.values >= 3) {
            this.measureRequest = null;
            this.notify('info', 'measured', { level: this.levelText() });
        }
        if (cfg.fillContactState && contactOpen && !raining && !this.fillNotified && barrel.rise >= FILLING_PERCENT) {
            this.fillNotified = true;
            this.notify('info', 'filling', { level: this.levelText() });
        }
        // rain runs off through the overflow, the warning is meant for filling by hand
        if ((contactOpen || irrigator.refillActive) && !raining && barrel.checkOverflow(now)) {
            this.notify('warn', 'overflow', { percent: round(barrel.quickPercent ?? 100, 0) });
        }
        this.save();
        void this.publishRunning();
    }

    /**
     * @returns {boolean} True while rain fills the barrel, including the time the downpipe still drips
     */
    isRaining() {
        const { rainFed, rainingState } = this.cfg;
        return rainFed && (toBool(this.foreign.get(rainingState)?.val) || Date.now() < (this.data.rainUntil || 0));
    }

    /**
     * Remembers when it rained, from the rain state or a growing rain counter.
     *
     * @param {string} id - Changed state
     * @param {any} val - New value
     * @param {any} before - Value before
     */
    trackRain(id, val, before) {
        const isState = id === this.cfg.rainingState && (toBool(val) || toBool(before));
        const isCounter = id === this.cfg.weather.rainCounter && before !== undefined && Number(val) > Number(before);
        if (isState || isCounter) {
            this.data.rainUntil = Date.now() + this.cfg.rainFollowMinutes * 60000;
            this.save();
            // before the new rain is added, so that it belongs to this rainfall
            this.checkRain();
        }
    }

    /** Publishes the rain and reads the level properly once it is over. */
    checkRain() {
        if (!this.cfg.rainFed) {
            return;
        }
        const now = Date.now();
        const { cfg, data, barrel, rainYield } = this;
        // without an own sensor the weather from the internet tells when it rains
        if (!cfg.rainingState && !cfg.weather.rainCounter && this.online.isRaining(now)) {
            data.rainUntil = now + Math.max(cfg.rainFollowMinutes, 1) * 60000;
        }
        const raining = this.isRaining();
        if (this.wasRaining && !raining) {
            this.forceLevelUntil = Math.max(this.forceLevelUntil, now + LEVEL_AFTER_RAIN_MS);
        }
        this.wasRaining = raining;
        if (raining && !rainYield.event && barrel.liters !== null && !this.controls.ignoreSensor) {
            rainYield.start(barrel.liters, data.rainTotal || 0);
        }
        const { event } = rainYield;
        if (event && barrel.liters !== null) {
            rainYield.update(barrel.liters, data.rainTotal || 0);
            if (
                (cfg.fillContactState && this.contactOpen()) ||
                this.irrigator.refillActive ||
                this.controls.ignoreSensor
            ) {
                rainYield.spoil();
            }
            event.endedAt = raining ? 0 : event.endedAt || now;
            if (event.endedAt && now - event.endedAt > LEVEL_AFTER_RAIN_MS && this.irrigator.idle) {
                this.finishRain();
            }
        }
        this.publish('barrel.raining', raining);
    }

    /** Learns from the rain that is over. */
    finishRain() {
        const { result, liters, rain } = this.rainYield.finish(this.barrel.model.capacity);
        this.log.debug(`Rain is over: ${round(liters, 1)} l from ${round(rain, 1)} mm, ${result}`);
        if (result === 'dry' && !this.data.winterBreak) {
            this.notify('warn', 'noRainWater', { rain: round(rain, 0) });
        } else if (result === 'learned') {
            this.log.info(`The rain has brought ${round(liters, 1)} l, ${round(liters / rain, 2)} l per mm`);
        }
        this.save();
    }

    /**
     * A writable state of this adapter was changed by the user.
     *
     * @param {string} id - State without the namespace
     * @param {any} val - New value
     */
    async onCommand(id, val) {
        const [group, name, action] = id.split('.');
        if (group === 'zones') {
            const zone = this.cfg.zones.find(z => z.id === name);
            if (zone) {
                await this.onZoneCommand(zone, action, val);
            }
        } else if (group === 'barrel') {
            await (name === 'calibration' ? this.onCalibrationCommand(action, val) : this.onBarrelCommand(name, val));
        } else if (group === 'control') {
            await this.onControlCommand(name, val);
        }
        this.save();
        await this.publishAll();
    }

    /**
     * @param {any} zone - Zone
     * @param {string} action - State
     * @param {any} val - New value
     */
    async onZoneCommand(zone, action, val) {
        const id = `zones.${zone.id}.${action}`;
        const pressed = toBool(val);
        switch (action) {
            case 'enabled':
                this.zoneEnabled[zone.id] = zone.enabled && pressed;
                await this.setState(id, { val: pressed, ack: true });
                break;
            case 'start':
                if (pressed) {
                    this.irrigator.add(zone, this.calculateDuration(zone, TEST_SCHEDULE, true).seconds, 'manual');
                }
                break;
            case 'stop':
                if (pressed) {
                    this.irrigator.stop(zone.id, 'manual');
                }
                break;
            case 'active':
                if (pressed) {
                    this.irrigator.add(zone, this.manualDuration[zone.id], 'manual');
                } else {
                    this.irrigator.stop(zone.id, 'manual');
                }
                await this.setState(id, { val: this.irrigator.isBusy(zone.id), ack: true });
                break;
            case 'manualDuration': {
                const seconds = Math.min(Math.max(5, toNumber(val, 60)), zone.maxSeconds);
                this.manualDuration[zone.id] = seconds;
                await this.setState(id, { val: seconds, ack: true });
                break;
            }
            case 'testRun':
                if (pressed) {
                    this.irrigator.add(zone, Math.min(TEST_RUN_SECONDS, zone.maxSeconds), 'test');
                }
                break;
            case 'measuredLiters': {
                const liters = toNumber(val, 0);
                if (liters > 0) {
                    const seconds = Math.min(TEST_RUN_SECONDS, zone.maxSeconds);
                    zone.learner.set((liters * 60000) / seconds);
                }
                await this.setState(id, { val: liters, ack: true });
                break;
            }
            case 'flowCorrection': {
                const correction = toNumber(val, 0);
                zone.learner.correction = correction;
                this.data.zones[zone.id].correction = correction;
                await this.setState(id, { val: correction, ack: true });
                break;
            }
            case 'baseDuration': {
                const seconds = Math.min(Math.max(5, toNumber(val, zone.baseSeconds)), 14400);
                zone.baseSeconds = seconds;
                this.data.zones[zone.id].baseSeconds = seconds;
                break;
            }
            case 'resetFlow':
                if (pressed) {
                    zone.learner.clear();
                }
                break;
            case 'demand': {
                const demand = toNumber(val);
                if (zone.control === 'combined' && demand !== null) {
                    this.data.zones[zone.id].demand = updateDemand(demand / 100, 0);
                    await this.setState(id, { val: round(this.data.zones[zone.id].demand * 100, 0), ack: true });
                }
                break;
            }
            case 'soilMoisture': {
                const moisture = toNumber(val);
                if (zone.control === 'calculated' && moisture !== null) {
                    this.data.zones[zone.id].moisture = Math.min(100, Math.max(0, moisture));
                    await this.setState(id, { val: this.data.zones[zone.id].moisture, ack: true });
                }
                break;
            }
        }
    }

    /**
     * @param {string} name - State
     * @param {any} val - New value
     */
    async onBarrelCommand(name, val) {
        const pressed = toBool(val);
        switch (name) {
            case 'level':
                if ((!this.barrel.hasSensor || this.controls.ignoreSensor) && toNumber(val) !== null) {
                    this.barrel.setLiters(toNumber(val));
                }
                break;
            case 'refilled':
                if (pressed && this.barrel.hasSensor && !this.controls.ignoreSensor) {
                    this.measureNow();
                } else if (pressed) {
                    this.barrel.setFull();
                }
                break;
            case 'measureNow':
                if (pressed && this.measureNow()) {
                    this.measureRequest = { since: Date.now(), values: 0 };
                }
                break;
            case 'rainYield':
                this.rainYield.set(toNumber(val, 0));
                break;
            case 'ignoreSensor':
                this.controls.ignoreSensor = pressed;
                this.irrigator.ignoreLevel = pressed;
                await this.setState('barrel.ignoreSensor', { val: pressed, ack: true });
                break;
            case 'refillLocked':
                this.irrigator.refillLocked = pressed;
                this.data.refillLocked = pressed;
                await this.setState('barrel.refillLocked', { val: pressed, ack: true });
                break;
            case 'refillNow':
                if (pressed && this.irrigator.idle && this.irrigator.canRefill()) {
                    void this.irrigator.refill();
                } else if (pressed) {
                    this.log.warn('Refilling is not possible at the moment');
                }
                break;
        }
    }

    /**
     * Starts over with the next sensor values.
     *
     * @returns {boolean} False while water is moving
     */
    measureNow() {
        if (!this.irrigator.idle) {
            return false;
        }
        this.barrel.restartFilter();
        this.forceLevelUntil = Date.now() + 10 * 60000;
        return true;
    }

    /**
     * @param {string} name - State
     * @param {any} val - New value
     */
    async onControlCommand(name, val) {
        const pressed = toBool(val);
        const now = new Date();
        switch (name) {
            case 'automatic':
                this.controls.automatic = pressed;
                await this.setState('control.automatic', { val: pressed, ack: true });
                break;
            case 'pause':
                if (pressed) {
                    const today = dayKey(now);
                    this.pauseDay(!this.upcoming().some(e => e.decision.seconds && dayKey(e.start) === today));
                }
                break;
            case 'pauseToday':
                if (pressed) {
                    this.pauseDay(false);
                }
                break;
            case 'pauseTomorrow':
                if (pressed) {
                    this.pauseDay(true);
                }
                break;
            case 'schedule':
                await this.setSchedule(val);
                break;
            case 'pauseUntil': {
                const until = parseDate(val);
                if (until || !val) {
                    this.data.pauseFrom = until ? now.getTime() : 0;
                    this.data.pauseUntil = until ? until.getTime() : 0;
                } else {
                    this.log.warn(`"${val}" is no valid date, use YYYY-MM-DD HH:mm`);
                }
                await this.setState('control.pauseUntil', { val: until ? formatDateTime(until) : '', ack: true });
                break;
            }
            case 'resume':
                if (pressed) {
                    this.data.pauseFrom = 0;
                    this.data.pauseUntil = 0;
                    if (this.data.winterBreak) {
                        this.data.winterBreak = false;
                        this.data.flags.winterEnded = dayKey(now);
                        this.data.flags.skipPeriod = true;
                    }
                    this.notify('info', 'resumed');
                }
                break;
            case 'vacation':
                this.controls.vacation = pressed;
                if (!pressed) {
                    this.data.vacationUntil = '';
                    await this.setState('control.vacationUntil', { val: '', ack: true });
                }
                await this.setState('control.vacation', { val: pressed, ack: true });
                break;
            case 'vacationUntil':
                await this.setVacationUntil(val);
                break;
            case 'emergencyStop':
                if (pressed) {
                    this.irrigator.stop(null, 'emergency stop');
                    for (const pump of this.cfg.pumps) {
                        await this.switchForeign(pump.switchState, false);
                    }
                }
                break;
        }
    }

    /**
     * Pauses the automatic for one day.
     *
     * @param {boolean} tomorrow - Tomorrow instead of the rest of today
     */
    pauseDay(tomorrow) {
        const now = new Date();
        if (tomorrow) {
            this.data.pauseFrom = this.isPausedAt(now) ? this.data.pauseFrom : startOfDay(addDays(now, 1)).getTime();
            this.data.pauseUntil = startOfDay(addDays(now, 2)).getTime();
        } else {
            this.data.pauseFrom = now.getTime();
            this.data.pauseUntil = startOfDay(addDays(now, 1)).getTime();
        }
        this.notify('info', tomorrow ? 'pausedTomorrow' : 'pausedToday');
    }

    /**
     * Takes over start times written by a visualization and saves them in the settings.
     *
     * @param {any} val - JSON in the format of the settings
     */
    async setSchedule(val) {
        /** @type {any} */
        let schedule = null;
        try {
            schedule = JSON.parse(String(val));
        } catch {
            // reported below
        }
        const { problems } = normalizeConfig({ ...this.config, schedule });
        if (!Array.isArray(schedule) || problems.some(problem => problem.startsWith('Schedule'))) {
            this.log.warn(`The start times are not valid: ${problems.join(', ') || 'no JSON list'}`);
            this.publishSchedule();
            return;
        }
        // saving restarts the instance, so a running watering is not interrupted
        while (!this.irrigator.idle || this.irrigator.queue.length) {
            await this.sleep(1000);
        }
        await this.writeData();
        await this.updateConfig({ schedule });
    }

    /** Publishes the start times of the settings. */
    publishSchedule() {
        void this.setState('control.schedule', { val: JSON.stringify(this.config.schedule || []), ack: true });
    }

    /**
     * All starts of the next 24 hours with the expected decision.
     *
     * @returns {{ row: any; zone: any; start: Date; decision: any }[]} Sorted by time
     */
    upcoming() {
        const now = new Date();
        const end = now.getTime() + 86400000;
        const result = [];
        for (const row of this.schedule) {
            for (const day of [now, addDays(now, 1)]) {
                const start = startTime(row, day, this.location);
                const isHoliday = day === now && this.isHoliday();
                if (
                    start &&
                    start > now &&
                    start.getTime() <= end &&
                    isActiveOn(row, this.schedule, day, isHoliday, this.data.lastDays[row.key])
                ) {
                    for (const zone of this.cfg.zones.filter(z => row.zones.includes(z.id))) {
                        result.push({ row, zone, start, decision: this.decide(zone, row, start) });
                    }
                }
            }
        }
        return result.sort((a, b) => a.start.getTime() - b.start.getTime());
    }

    /**
     * @returns {string} The next 24 hours as text
     */
    previewText() {
        return this.upcoming()
            .map(({ row, zone, start, decision }) =>
                this.t(decision.seconds ? 'previewYes' : 'previewNo', {
                    time: formatDateTime(start).slice(11),
                    name: row.name,
                    zone: zone.name,
                    reason: this.t(decision.key, decision.values).replace(/^[^:]+: /, ''),
                }),
            )
            .join('\n');
    }

    /**
     * Starts the vacation mode and tells whether the water lasts.
     *
     * @param {any} val - Date
     */
    async setVacationUntil(val) {
        const date = parseDate(val);
        const day = date ? dayKey(date) : '';
        if (val && !date) {
            this.log.warn(`"${val}" is no valid date, use YYYY-MM-DD`);
        }
        const active = !!day && day >= dayKey(new Date());
        this.data.vacationUntil = active ? day : '';
        this.controls.vacation = active;
        await this.setState('control.vacation', { val: active, ack: true });
        await this.setState('control.vacationUntil', { val: this.data.vacationUntil, ack: true });
        const { until } = this.forecast();
        if (active && until) {
            this.notify(until >= day ? 'info' : 'warn', until >= day ? 'vacationOk' : 'vacationShort', {
                date: day,
                lasts: until,
            });
        }
    }

    // ---------------------------------------------------------------- calibration of the barrel

    /**
     * @param {string} action - State
     * @param {any} val - New value
     */
    async onCalibrationCommand(action, val) {
        const status = (key, values) =>
            this.setState('barrel.calibration.status', { val: this.t(key, values), ack: true });
        const pressed = toBool(val);
        if (action === 'start' && pressed) {
            this.calibration = { points: [], busy: false };
            await this.addCalibrationPoint(0, status);
            if (this.calibration?.points.length) {
                await status('calStart');
            }
        } else if (action === 'addLiters') {
            const liters = toNumber(val, 0);
            await this.setState('barrel.calibration.addLiters', { val: liters, ack: true });
            if (this.calibration && !this.calibration.busy && liters > 0) {
                await this.addCalibrationPoint(liters, status);
            }
        } else if (action === 'cancel' && pressed) {
            this.calibration = null;
            await status('calCancelled');
        } else if (action === 'save' && pressed && this.calibration) {
            const { points } = this.calibration;
            if (points.length < 2) {
                await status('calTooFew');
                return;
            }
            await status('calSaved');
            this.calibration = null;
            await this.writeData();
            // restarts the instance with the new table
            await this.updateConfig({ shape: 'table', calibrationTable: points });
        }
    }

    /**
     * Measures the height after water was poured in.
     *
     * @param {number} liters - Amount
     * @param {(key: string, values?: Record<string, any>) => any} status - Publishes the progress
     */
    async addCalibrationPoint(liters, status) {
        const calibration = this.calibration;
        if (!calibration) {
            return;
        }
        calibration.busy = true;
        await status('calMeasuring');
        if (liters) {
            await this.sleep(Math.min(20, this.cfg.settleSeconds) * 1000);
        }
        this.calibrationReadings = { values: [] };
        const { values } = this.calibrationReadings;
        for (let waited = 0; waited < 300 && values.length < 3; waited++) {
            await this.sleep(1000);
        }
        this.calibrationReadings = null;
        calibration.busy = false;
        if (!values.length) {
            await status('calNoValue');
            return;
        }
        const cm = round(Math.max(0, this.barrel.model.heightOf(median(values))), 1);
        const total = round((calibration.points.at(-1)?.l || 0) + liters, 2);
        calibration.points.push({ cm, l: total });
        await this.setState('barrel.calibration.points', { val: JSON.stringify(calibration.points), ack: true });
        await status('calPoint', { count: calibration.points.length, liters: total, cm });
    }

    // ---------------------------------------------------------------- settings page

    /**
     * Requests of the settings page.
     *
     * @param {ioBroker.Message} message - Message
     */
    onMessage(message) {
        // messages with dm: belong to the device manager
        if (!message?.command || !message.callback || message.command.startsWith('dm:')) {
            return;
        }
        const data = message.message || {};
        const answer = result => this.sendTo(message.from, message.command, result, message.callback);
        const options = names =>
            (Array.isArray(names) ? names : [])
                .map(name => String(name || '').trim())
                .filter(Boolean)
                .map(name => ({ label: name, value: name }));
        if (message.command === 'getDeviceOptions') {
            // the list of zones in the settings of the tile in the devices app
            answer(
                (this.cfg?.zones || []).map(zone => ({
                    value: `${this.namespace}.zones.${zone.id}`,
                    label: zone.name,
                    // the name of a zone is no key of the translations
                    noTranslation: true,
                })),
            );
        } else if (message.command === 'getPumps') {
            answer(options(data.names));
        } else if (message.command === 'getZones') {
            answer([{ label: '*', value: '*' }, ...options(data.names)]);
        } else if (message.command === 'testNotification') {
            if (!this.cfg?.notifications.length) {
                answer({ error: 'noNotification' });
                return;
            }
            this.notify('warn', 'test');
            answer({ result: 'sent' });
        } else {
            answer({ error: 'Unknown command' });
        }
    }

    // ---------------------------------------------------------------- stop

    /**
     * Is called when adapter shuts down - callback has to be called under any circumstances!
     *
     * @param {() => void} callback - Callback function
     */
    onUnload(callback) {
        try {
            this.abort.abort();
            const commands = this.irrigator?.shutdown() || [];
            Promise.all([...commands, this.ready ? this.writeData() : undefined])
                .catch(error => this.log.error(`Error during unloading: ${error.message}`))
                .finally(() => callback());
        } catch (error) {
            this.log.error(`Error during unloading: ${error.message}`);
            callback();
        }
    }
}

if (require.main !== module) {
    // Export the constructor in compact mode
    /**
     * @param {Partial<utils.AdapterOptions>} [options] - Adapter options
     */
    module.exports = options => new Citygardening(options);
} else {
    // otherwise start the instance directly
    new Citygardening();
}
