'use strict';

const { toNumber, clamp } = require('./util');
const { parseTime } = require('./schedule');
const { parseDay } = require('./season');
const { sunWindow } = require('./sunlight');
const { LUX_PER_WATT } = require('./weather');

/**
 * Makes a name usable as part of an object id.
 *
 * @param {any} name - User input
 * @param {string} fallback - Used if nothing is left
 * @param {Set<string>} used - Ids already in use
 * @returns {string} Unique id
 */
function toId(name, fallback, used) {
    const base =
        String(name ?? '')
            .trim()
            .replace(/[^\p{L}\p{N}_-]+/gu, '_')
            .replace(/^_+|_+$/g, '') || fallback;
    let id = base;
    for (let i = 2; used.has(id.toLowerCase()); i++) {
        id = `${base}_${i}`;
    }
    used.add(id.toLowerCase());
    return id;
}

/**
 * Number from the settings within limits.
 *
 * @param {any} value - Raw value
 * @param {number} fallback - Default
 * @param {number} min - Lower bound
 * @param {number} max - Upper bound
 * @returns {number} Valid number
 */
function num(value, fallback, min, max) {
    return clamp(toNumber(value, fallback), min, max);
}

const text = value => String(value ?? '').trim();
const list = value => (Array.isArray(value) ? value.filter(v => v && typeof v === 'object') : []);
const oneOf = (value, allowed) => (allowed.includes(value) ? value : allowed[0]);

/**
 * Checks the settings of the instance and converts them to what the adapter works with.
 *
 * @param {any} native - Instance settings
 * @returns {{ config: any; problems: string[] }} Settings and problems for the log
 */
function normalizeConfig(native) {
    const problems = [];

    const pumpIds = new Set();
    const pumps = list(native.pumps)
        .map((p, i) => ({
            id: toId(p.name, `pump${i + 1}`, pumpIds),
            name: text(p.name) || `Pump ${i + 1}`,
            switchState: text(p.switchState),
            powerState: text(p.powerState),
            minPower: num(p.minPower, 3, 0.1, 10000),
            defaultFlow: num(p.flow, 2000, 1, 100000),
            maxSeconds: num(p.maxMinutes, 5, 0.1, 240) * 60,
            externalMode: oneOf(p.externalMode, ['zone', 'max']),
        }))
        .filter(p => {
            if (!p.switchState) {
                problems.push(`Pump "${p.name}" has no switch and is ignored`);
            }
            return !!p.switchState;
        });
    const switches = new Set();
    for (const p of pumps) {
        if (switches.has(p.switchState)) {
            problems.push(`Switch ${p.switchState} is used by more than one pump`);
        }
        switches.add(p.switchState);
    }

    const zoneIds = new Set();
    const zones = list(native.zones)
        .map((z, i) => {
            const name = text(z.name) || `Zone ${i + 1}`;
            const pump =
                pumps.find(p => p.name === text(z.pump)) || (!text(z.pump) && pumps.length === 1 ? pumps[0] : null);
            const start = num(z.moistureStart, 50, 1, 99);
            const moistureState = text(z.moistureState);
            let control = oneOf(z.control, ['weather', 'combined', 'calculated', 'sensor']);
            if (control === 'sensor' && !moistureState) {
                problems.push(`Zone "${name}" has no moisture sensor, the weather is used instead`);
                control = 'weather';
            }
            return {
                id: toId(z.name, `zone${i + 1}`, zoneIds),
                name,
                enabled: z.enabled !== false,
                pumpId: pump?.id,
                valveState: text(z.valveState),
                control,
                baseSeconds: num(z.baseSeconds, 120, 5, 14400),
                moistureState,
                moistureInvert: !!z.moistureInvert,
                moistureStart: start,
                moistureTarget: num(z.moistureTarget, 90, start + 1, 100),
                area: num(z.area, 1, 0.01, 10000),
                soilStorage: num(z.soilStorage, 20, 1, 500),
                plantFactor: num(z.plantFactor, 1, 0.1, 3),
                rainExposed: !!z.rainExposed,
                priority: oneOf(z.priority, ['normal', 'high', 'low']),
                growth: oneOf(z.growth, ['none', 'vegetables', 'flowers', 'herbs']),
                plantedOn: parseDay(z.plantedOn) ?? 515,
                sun: sunWindow(z, num),
                cycleRun: num(z.cycleRun, 0, 0, 14400),
                cyclePause: num(z.cyclePause, 0, 0, 240) * 60,
            };
        })
        .filter(z => {
            if (!z.pumpId) {
                problems.push(`Zone "${z.name}" has no valid pump and is ignored`);
            }
            return !!z.pumpId;
        });
    for (const p of pumps) {
        const own = zones.filter(z => z.pumpId === p.id);
        if (own.length > 1 && own.some(z => !z.valveState)) {
            problems.push(`Pump "${p.name}" waters several zones, but not all of them have a valve`);
        }
    }

    const schedule = list(native.schedule)
        .filter(s => s.enabled !== false)
        .map((s, i) => {
            const type = oneOf(s.type, ['time', 'sunrise', 'sunset']);
            const wanted = text(s.zone);
            const ids = zones.filter(z => !wanted || wanted === '*' || z.name === wanted).map(z => z.id);
            const days = (Array.isArray(s.days) ? s.days : []).map(String);
            const name = text(s.name) || `Schedule ${i + 1}`;
            return {
                key: [name, type, type === 'time' ? text(s.time) : toNumber(s.offset, 0), wanted].join('|'),
                name,
                zones: ids,
                type,
                time: text(s.time),
                offset: num(s.offset, 0, -720, 720),
                notBefore: text(s.notBefore),
                notAfter: text(s.notAfter),
                days: days.filter(d => /^[1-7]$|^holiday$/.test(d)),
                everyDays: Math.round(num(s.everyDays, 1, 1, 60)),
                minTemperature: toNumber(s.minTemperature, null),
                factor: num(s.factor, 1, 0.1, 5),
                fixedSeconds: num(s.fixedSeconds, 0, 0, 14400),
                once: !!s.once,
            };
        })
        .filter(s => {
            if (s.type === 'time' && parseTime(s.time) === null) {
                problems.push(`Schedule "${s.name}" has no valid time and is ignored`);
                return false;
            }
            if (!s.zones.length) {
                problems.push(`Schedule "${s.name}" has no valid zone and is ignored`);
                return false;
            }
            return true;
        });

    let levelType = oneOf(native.levelType, ['none', 'distance', 'height', 'percent', 'liters']);
    const levelState = text(native.levelState);
    if (levelType !== 'none' && !levelState) {
        problems.push('No level sensor is selected, the level is calculated from the consumption');
        levelType = 'none';
    }
    const table = list(native.calibrationTable)
        .map(p => ({ cm: toNumber(p.cm), l: toNumber(p.l) }))
        .filter(p => p.cm !== null && p.l !== null && p.cm >= 0 && p.l >= 0)
        .sort((a, b) => a.cm - b.cm)
        .filter((p, i, all) => i === 0 || p.cm > all[i - 1].cm);
    let shape = oneOf(native.shape, ['cylinder', 'box', 'table']);
    if (shape === 'table' && table.length < 2) {
        problems.push('The calibration table needs at least two points');
        shape = 'cylinder';
    }
    const diameterBottom = num(native.diameterBottom, 40, 1, 1000);
    const barrel = {
        levelType,
        levelState,
        unitFactor: { mm: 0.1, cm: 1, m: 100 }[text(native.levelUnit)] || 1,
        shape,
        diameterBottom,
        diameterTop: num(native.diameterTop, diameterBottom, 1, 1000),
        barrelHeight: num(native.barrelHeight, 60, 1, 1000),
        length: num(native.length, 60, 1, 5000),
        width: num(native.width, 40, 1, 5000),
        table,
        sensorToBottom: num(native.sensorToBottom, 62, 1, 1000),
        sensorOffset: num(native.sensorOffset, 0, -100, 100),
        distanceFull: num(native.distanceFull, 20, 0, 1000),
        distanceEmpty: num(native.distanceEmpty, 58, 0, 1000),
        heightFull: num(native.heightFull, 50, 0, 1000),
        heightEmpty: num(native.heightEmpty, 5, 0, 1000),
        capacity: num(native.capacity, 0, 0, 100000),
    };
    const ranges = {
        distance: [1, barrel.sensorToBottom + Math.abs(barrel.sensorOffset) + 20],
        height: [0, barrel.heightFull + 50],
        percent: [0, 100],
        liters: [0, Number.MAX_SAFE_INTEGER],
        none: [0, 0],
    };
    if (levelType === 'distance' && barrel.distanceFull >= barrel.distanceEmpty) {
        problems.push('The sensor distance of the full barrel must be smaller than the distance of the empty barrel');
    }

    const refillStart = num(native.refillStartPercent, 15, 0, 95);
    /** @type {any} */
    const config = {
        pumps,
        zones,
        schedule,
        barrel,
        barrelOptions: {
            min: ranges[levelType][0],
            max: ranges[levelType][1],
            maxJump: num(native.maxJump, 4, 0.1, 1000),
            // rain fills at any time, so the sensor is read permanently and averaged longer
            filterSize: Math.max(native.rainFedEnabled ? 30 : 1, Math.round(num(native.filterSize, 9, 1, 60))),
            overflowPercent: num(native.overflowPercent, 90, 10, 100),
        },
        fillContactState: text(native.fillContactState),
        rainFed: !!native.rainFedEnabled && levelType !== 'none',
        rainingState: text(native.rainingState),
        rainFollowMinutes: num(native.rainFollowMinutes, 30, 0, 600),
        lowPercent: num(native.lowPercent, 15, 0, 90),
        warnDays: num(native.warnDays, 2, 0, 30),
        sensorTimeoutHours: num(native.sensorTimeoutHours, 24, 0.1, 720),
        settleSeconds: num(native.settleSeconds, 60, 0, 600),
        parallel: !!native.parallel,
        refill: {
            valveState: native.refillEnabled ? text(native.refillValveState) : '',
            startPercent: refillStart,
            stopPercent: num(native.refillStopPercent, 60, refillStart + 1, 98),
            maxMinutes: num(native.refillMaxMinutes, 10, 1, 240),
        },
        weather: {
            temperature: text(native.temperatureState),
            temperatureMax: text(native.temperatureMaxState),
            temperatureMaxTomorrow: text(native.temperatureMaxTomorrowState),
            humidity: text(native.humidityState),
            humidityTomorrow: text(native.humidityTomorrowState),
            wind: text(native.windState),
            windFactor: native.windUnit === 'kmh' ? 1 / 3.6 : 1,
            brightness: text(native.brightnessState),
            brightnessFactor: native.brightnessUnit === 'watt' ? 1 : 1 / LUX_PER_WATT,
            rainToday: text(native.rainTodayState),
            rainThreshold: num(native.rainThreshold, 5, 0.1, 500),
            rainCounter: text(native.rainCounterState),
            rainTomorrow: text(native.rainTomorrowState),
            temperatureMin: text(native.temperatureMinState),
            online: !!native.onlineWeatherEnabled,
        },
        holidayState: text(native.holidayState),
        vacationFactor: num(native.vacationPercent, 80, 10, 100) / 100,
        heatBoost: native.heatBoostEnabled !== false,
        anomaly: native.anomalyEnabled !== false,
        autoBase: !!native.autoBaseEnabled,
        frost: native.frostEnabled !== false,
        frostTemperature: num(native.frostTemperature, 1, -10, 10),
        division: !!native.divisionEnabled,
        divisionDays: num(native.divisionDays, 5, 1, 30),
        season: native.seasonEnabled !== false,
        winterPeriod: null,
        winterTemperature: num(native.winterTemperature, 10, -20, 25),
        springTemperature: num(native.springTemperature, 15, -20, 30),
        report: !!native.reportEnabled,
        reportTime: parseTime(native.reportTime) === null ? '21:00' : text(native.reportTime),
        notifications: list(native.notifications)
            .filter(n => n.enabled !== false && text(n.instance))
            .map(n => ({
                instance: text(n.instance).replace(/^system\.adapter\./, ''),
                recipient: text(n.recipient),
                level: oneOf(n.level, ['all', 'warn']),
                command: text(n.command) || 'send',
                template: text(n.template),
            })),
    };
    if (native.winterDateEnabled) {
        const from = parseDay(native.winterFrom);
        const to = parseDay(native.winterTo);
        if (from === null || to === null) {
            problems.push('The winter break needs two dates like 01.11. and 15.03.');
        } else {
            config.winterPeriod = { from, to };
        }
    }
    for (const n of config.notifications) {
        if (n.template) {
            try {
                JSON.parse(n.template.replace(/\{\{\w+\}\}/g, 'x'));
            } catch {
                problems.push(`The message template for ${n.instance} is no valid JSON and is ignored`);
                n.template = '';
            }
        }
    }
    return { config, problems };
}

module.exports = { normalizeConfig, toId };
