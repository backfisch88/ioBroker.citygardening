'use strict';

const assert = require('node:assert/strict');
const { BarrelModel } = require('../../lib/barrelModel');
const { LevelFilter } = require('../../lib/levelFilter');
const { Barrel } = require('../../lib/barrel');
const { FlowLearner } = require('../../lib/flowLearner');
const { zoneDuration, updateMoisture } = require('../../lib/duration');
const { normalizeConfig, toId } = require('../../lib/config');
const { buildMessage } = require('../../lib/notifier');
const { TEXTS, createTranslator } = require('../../lib/texts');
const { estimateZones, dailyNeed } = require('../../lib/forecast');
const { lastsFor, divideWater } = require('../../lib/supply');
const { OnlineWeather, forecastUrl } = require('../../lib/onlineWeather');
const { RainYield } = require('../../lib/rainYield');
const { growthFactor } = require('../../lib/growth');
const { checkFrost } = require('../../lib/frost');
const schedule = require('../../lib/schedule');
const weather = require('../../lib/weather');
const util = require('../../lib/util');

const { parseDate } = util;
/** @type {(date: any) => string} */
const formatDateTime = util.formatDateTime;
/** @type {(...args: any[]) => any} */
const startTime = (...args) => schedule.startTime(.../** @type {[any, any, any]} */ (args));
const { native } = require('../../io-package.json');

const near = (a, b, tolerance) => assert.ok(Math.abs(a - b) <= tolerance, `${a} is not near ${b}`);
const barrelConfig = (extra = {}) => normalizeConfig({ ...native, levelType: 'distance', levelState: 'x', ...extra });

describe('barrel model', () => {
    it('calculates a cylinder', () => {
        const { config } = barrelConfig({
            sensorToBottom: 100,
            distanceFull: 0,
            distanceEmpty: 100,
            diameterBottom: 40,
            diameterTop: 40,
        });
        const model = new BarrelModel(config.barrel);
        near(model.capacity, (Math.PI * 400 * 100) / 1000, 0.01);
        near(model.usableLiters(50), model.capacity / 2, 0.01);
        assert.equal(model.usableLiters(150), 0);
    });
    it('calculates a truncated cone', () => {
        const { config } = barrelConfig({
            sensorToBottom: 60,
            distanceFull: 0,
            distanceEmpty: 60,
            diameterBottom: 30,
            diameterTop: 40,
            barrelHeight: 60,
        });
        near(new BarrelModel(config.barrel).capacity, (Math.PI * 60 * (225 + 300 + 400)) / 3000, 0.01);
    });
    it('uses the calibration table and only counts usable water', () => {
        const calibrationTable = [
            { cm: 20, l: 21.7 },
            { cm: 0, l: 0 },
            { cm: 40, l: 46 },
            { cm: 62, l: 76.4 },
        ];
        const { config } = barrelConfig({
            shape: 'table',
            calibrationTable,
            sensorToBottom: 62,
            distanceFull: 22,
            distanceEmpty: 52,
        });
        const model = new BarrelModel(config.barrel);
        near(model.capacity, 46 - 10.85, 0.01);
        near(model.usableLiters(42), 21.7 - 10.85, 0.01);
    });
});

describe('level filter', () => {
    const create = () => new LevelFilter({ min: 5, max: 120, maxJump: 4, size: 5 });
    it('ignores spikes', () => {
        const f = create();
        [40, 40.5, 40].forEach((v, i) => f.push(v, i * 1000));
        assert.equal(f.push(18, 4000), null);
        near(f.push(40, 5000), 40, 0.5);
    });
    it('accepts a new stable level and fast filling', () => {
        const f = create();
        f.push(60, 0);
        let result = null;
        for (let i = 1; i <= 6; i++) {
            result = f.push(30, i * 1000);
        }
        assert.equal(result, 30);
        const g = create();
        g.push(60, 0);
        for (let i = 1; i <= 8; i++) {
            result = g.push(60 - 5 * i, i * 1000);
        }
        assert.ok(result !== null && result < 35);
    });
    it('does not accept wild readings', () => {
        const f = create();
        f.push(35, 0);
        for (const v of [19, 32, 18, 33, 19, 31, 18, 34]) {
            const r = f.push(v, 1000);
            assert.ok(r === null || r > 30);
        }
    });
    it('reports a flipping and a dead sensor', () => {
        const f = create();
        f.push(20, 0);
        let now = 0;
        for (let round = 0; round < 7; round++) {
            for (let i = 0; i < 6; i++) {
                f.push(round % 2 ? 20 : 40, (now += 10000));
            }
        }
        assert.ok(f.isFaulty(now));
        const g = create();
        for (let i = 0; i < 10; i++) {
            g.push(null, i);
        }
        assert.ok(g.isFaulty(20));
        g.push(30, 21);
        assert.ok(!g.isFaulty(22));
    });
});

describe('overflow', () => {
    const { config } = barrelConfig({ sensorToBottom: 100, distanceFull: 0, distanceEmpty: 100, overflowPercent: 90 });
    it('warns once while the level rises', () => {
        const barrel = new Barrel(new BarrelModel(config.barrel), config.barrelOptions);
        let warnings = 0;
        for (let i = 0; i <= 30; i++) {
            barrel.addReading(30 - i, i * 10000);
            warnings += barrel.checkOverflow(i * 10000) ? 1 : 0;
        }
        assert.equal(warnings, 1);
    });
    it('stays quiet while the barrel is just full', () => {
        const barrel = new Barrel(new BarrelModel(config.barrel), config.barrelOptions);
        for (let i = 0; i <= 30; i++) {
            barrel.addReading(5 + (i % 2) * 0.3, i * 10000);
            assert.equal(barrel.checkOverflow(i * 10000), false);
        }
    });
});

describe('rain', () => {
    it('only lets the level rise while it rains', () => {
        const model = new BarrelModel(barrelConfig({ levelType: 'percent', capacity: 100 }).config.barrel);
        const barrel = new Barrel(model, { min: 0, max: 100, maxJump: 5, filterSize: 1, overflowPercent: 90 });
        barrel.addReading(50, 0);
        assert.equal(barrel.addReading(47, 1000, true), false);
        assert.equal(barrel.liters, 50);
        assert.equal(barrel.addReading(52, 2000, true), true);
        assert.equal(barrel.liters, 52);
    });

    it('is not moved by outliers during permanent measuring', () => {
        const config = barrelConfig({ levelType: 'percent', capacity: 100, rainFedEnabled: true }).config;
        assert.equal(config.barrelOptions.filterSize, 30);
        const barrel = new Barrel(new BarrelModel(config.barrel), config.barrelOptions);
        // every fourth value is wrong
        for (let i = 0; i < 120; i++) {
            barrel.addReading(i % 4 === 3 ? 90 : 50 + (i % 3) - 1, i * 1000, i > 40);
        }
        assert.ok(Math.abs((barrel.liters ?? 0) - 50) <= 1, `${barrel.liters} l`);
    });
});

describe('weather', () => {
    it('matches the hourly example 19 of FAO-56', () => {
        // N'Diaye, 14:00: 38 °C, 52 %, 3.3 m/s, Rs 2.450 and Rso 2.658 MJ/m²h give 0.63 mm
        const et = weather.evaporationPerHour({
            temperature: 38,
            humidity: 52,
            wind: 3.3,
            radiation: 2.45 / 0.0036,
            clearSky: 2.658 / 0.0036,
        });
        near(et, 0.63, 0.02);
    });
    it('is almost zero in a humid night', () => {
        const et = weather.evaporationPerHour({ temperature: 12, humidity: 95, clearSky: 0 });
        assert.ok(et < 0.01);
    });
    it('gives a plausible summer day in Germany', () => {
        let sum = 0;
        for (let h = 0; h < 24; h++) {
            const date = new Date(Date.UTC(2026, 6, 15, h, 30));
            const clearSky = weather.clearSkyRadiation(
                schedule.sunPosition(date, { latitude: 50.02, longitude: 8.69 }).altitude,
            );
            sum += weather.evaporationPerHour({
                temperature: 24 - 5 * Math.cos(((h - 2) * Math.PI) / 12),
                humidity: 60,
                clearSky,
            });
        }
        assert.ok(sum > 2.5 && sum < 6, `${sum} mm`);
    });
    it('sums up 24 hours', () => {
        const log = new weather.EvaporationLog();
        for (let h = 0; h < 48; h++) {
            log.add(0.1, h * 3600000);
        }
        near(log.daily, 2.4, 0.001);
        assert.equal(new weather.EvaporationLog().daily, null);
    });
});

describe('schedule', () => {
    const location = { latitude: 50.02, longitude: 8.69 };
    /** @type {(extra?: any) => any} */
    const row = (extra = {}) => ({
        key: 'k',
        name: 'n',
        zones: ['a'],
        type: 'time',
        time: '07:00',
        offset: 0,
        notBefore: '',
        notAfter: '',
        days: [],
        everyDays: 1,
        minTemperature: null,
        factor: 1,
        fixedSeconds: 0,
        ...extra,
    });
    const ctx = (from, to, extra = {}) => ({ from, to, location, isHoliday: false, lastDays: {}, ...extra });
    const at = (h, m, s = 0) => new Date(2026, 6, 15, h, m, s); // Wednesday

    it('starts exactly once', () => {
        assert.equal(schedule.dueRows([row()], ctx(at(6, 59, 50), at(7, 0))).length, 1);
        assert.equal(schedule.dueRows([row()], ctx(at(7, 0), at(7, 0, 10))).length, 0);
    });
    it('respects days, holidays and every x days', () => {
        const due = (r, extra, all = [r]) => schedule.dueRows(all, ctx(at(6, 59, 50), at(7, 0), extra)).includes(r);
        assert.ok(due(row({ days: ['3'] })));
        assert.ok(!due(row({ days: ['6', '7'] })));
        assert.ok(due(row({ days: ['6', '7', 'holiday'] }), { isHoliday: true }));
        const weekday = row({ days: ['1', '2', '3', '4', '5'] });
        assert.ok(due(weekday, { isHoliday: true }));
        assert.ok(!due(weekday, { isHoliday: true }, [weekday, row({ key: 'h', days: ['holiday'], time: '09:00' })]));
        assert.ok(!due(row({ everyDays: 3 }), { lastDays: { k: '2026-07-13' } }));
        assert.ok(due(row({ everyDays: 3 }), { lastDays: { k: '2026-07-12' } }));
    });
    it('follows the sun within the limits', () => {
        const sunrise = startTime(row({ type: 'sunrise' }), at(12, 0), location);
        const shifted = startTime(row({ type: 'sunrise', offset: 30 }), at(12, 0), location);
        assert.equal(Math.round((shifted - sunrise) / 60000), 30);
        const limited = startTime(row({ type: 'sunrise', notBefore: '23:00' }), at(12, 0), location);
        assert.equal(limited.getHours(), 23);
        assert.equal(schedule.startTime(row({ type: 'sunset' }), at(12, 0), null), null);
    });
    it('finds the next start', () => {
        const next = schedule.nextStart([row({ days: ['1'] })], 'a', {
            now: at(12, 0),
            location,
            isHoliday: false,
            lastDays: {},
        });
        assert.equal(formatDateTime(next?.start), '2026-07-20 07:00');
        const both = [row({ key: 'hot', time: '13:00', minTemperature: 32 }), row({ time: '20:00' })];
        const cool = schedule.nextStart(both, 'a', {
            now: at(12, 0),
            location,
            isHoliday: false,
            lastDays: {},
            isSkipped: r => r.minTemperature !== null,
        });
        assert.equal(formatDateTime(cool?.start), '2026-07-15 20:00');
        assert.equal(
            schedule.nextStart([row()], 'b', { now: at(12, 0), location, isHoliday: false, lastDays: {} }),
            null,
        );
    });
});

describe('sun on the zone', () => {
    const { sunWindow, isInSun, zoneRadiation } = require('../../lib/sunlight');
    const num = (v, f) => v ?? f;
    const home = { latitude: 50.02, longitude: 8.69 };
    const sunAt = hour => schedule.sunPosition(new Date(Date.UTC(2026, 6, 15, hour)), home);

    it('follows the direction over the day', () => {
        const east = sunWindow({ sunDirection: 'e' }, num);
        const west = sunWindow({ sunDirection: 'w' }, num);
        const south = sunWindow({ sunDirection: 's' }, num);
        const north = sunWindow({ sunDirection: 'n' }, num);
        // 8:00, 13:30 and 19:00 local time, 2 hours before UTC
        assert.deepEqual(
            [east, west, south].map(w => isInSun(w, sunAt(6))),
            [true, false, false],
        );
        assert.deepEqual(
            [west, south, north].map(w => isInSun(w, sunAt(14))),
            [true, true, false],
        );
        assert.deepEqual(
            [east, west].map(w => isInSun(w, sunAt(17))),
            [false, true],
        );
        assert.ok(!isInSun(null, sunAt(0)), 'no sun at night');
        assert.ok(isInSun(null, sunAt(6)));
    });
    it('respects roofs and houses', () => {
        const roof = sunWindow({ sunDirection: 's', sunMaxAltitude: 40 }, num);
        assert.ok(!isInSun(roof, sunAt(11)));
        assert.ok(isInSun(roof, sunAt(15)) || sunAt(15).altitude > 40);
        const houses = sunWindow({ sunDirection: 'w', sunMinAltitude: 30 }, num);
        assert.ok(!isInSun(houses, sunAt(18)));
        const custom = sunWindow({ sunDirection: 'custom', sunFrom: 300, sunTo: 60 }, num);
        assert.ok(isInSun(custom, { azimuth: 10, altitude: 5 }));
        assert.ok(!isInSun(custom, { azimuth: 180, altitude: 50 }));
    });
    it('leaves only the light of the sky in the shade', () => {
        const north = sunWindow({ sunDirection: 'n' }, num);
        const clear = zoneRadiation(north, { azimuth: 180, altitude: 60 }, 850, 890);
        assert.ok(clear > 50 && clear < 200, `${clear} W/m²`);
        const south = sunWindow({ sunDirection: 's' }, num);
        assert.ok(zoneRadiation(south, { azimuth: 180, altitude: 60 }, 850, 890) > 650);
        assert.equal(zoneRadiation(null, { azimuth: 180, altitude: 60 }, 850, 890), 850);
        const overcast = [north, south].map(w => zoneRadiation(w, { azimuth: 180, altitude: 60 }, 100, 890));
        near(overcast[0], overcast[1], 2);
    });
    it('gives less evaporation on a north balcony', () => {
        const day = direction => {
            let sum = 0;
            for (let h = 0; h < 24; h++) {
                const sun = sunAt(h);
                const clearSky = weather.clearSkyRadiation(sun.altitude);
                const received = zoneRadiation(
                    sunWindow({ sunDirection: direction }, num),
                    sun,
                    0.8 * clearSky,
                    clearSky,
                );
                sum += weather.evaporationPerHour({
                    temperature: 24,
                    humidity: 55,
                    radiation: 0.8 * clearSky,
                    clearSky,
                    received,
                });
            }
            return sum;
        };
        const [all, south, north] = ['all', 's', 'n'].map(day);
        assert.ok(all > south && south > north && north > 0.3, `${all} ${south} ${north}`);
    });
});

describe('combined mode', () => {
    const { normalEvaporation, normalRuns, updateDemand } = require('../../lib/demand');
    const { sunWindow, directShare } = require('../../lib/sunlight');
    const num = (v, f) => v ?? f;
    const home = { latitude: 50.02, longitude: 8.69 };
    /** @type {(extra?: any) => any} */
    const row = (extra = {}) => ({
        zones: ['a'],
        days: [],
        everyDays: 1,
        minTemperature: null,
        factor: 1,
        fixedSeconds: 0,
        ...extra,
    });
    const schedulePlan = [
        row({ factor: 1.2 }),
        row({ factor: 0.85, minTemperature: 22 }),
        row({ minTemperature: 32, fixedSeconds: 15 }),
    ];
    const zone = { control: 'combined', baseSeconds: 91 };
    const input = {
        zone,
        maxSeconds: 300,
        flow: 2473,
        weatherFactor: 1,
        maxTemperature: 25,
        vacationFactor: 1,
        moisture: null,
        runsPerDay: 2.05,
    };

    it('counts the runs of a normal day', () => {
        near(normalRuns(schedulePlan, 'a'), 2.05, 0.001);
        near(normalRuns([row({ everyDays: 2 })], 'a'), 0.5, 0.001);
        near(normalRuns([row({ days: ['6', '7'] })], 'a'), 2 / 7, 0.001);
        assert.equal(normalRuns([], 'a'), 1);
        assert.equal(normalRuns(schedulePlan, 'b'), 1);
    });
    it('delivers the proven amount on a normal day, however it is split', () => {
        let demand = 0;
        let total = 0;
        for (const share of [0.3, 0.7, 0.3, 0.7]) {
            demand = updateDemand(demand, share);
            const { seconds } = zoneDuration({ ...input, demand });
            total += seconds;
            demand = updateDemand(demand, -seconds / (91 * 2.05));
        }
        near(total, 2 * 91 * 2.05, 3);
        near(demand, 0, 0.02);
    });
    it('carries a skipped or limited run over', () => {
        assert.equal(zoneDuration({ ...input, demand: 0.1 }).seconds, 0);
        assert.equal(zoneDuration({ ...input, demand: 0.1, force: true }).seconds, 91);
        assert.equal(zoneDuration({ ...input, demand: 3 }).seconds, 300);
        assert.equal(zoneDuration({ ...input, demand: 0, fixedSeconds: 15 }).seconds, 15);
        assert.equal(updateDemand(2.9, 1), 3);
        assert.equal(updateDemand(0.2, -1), 0);
    });
    it('needs less water in the shade and under a roof', () => {
        const at = (extra, direction = 'custom') =>
            normalEvaporation(sunWindow({ sunDirection: direction, sunFrom: 149, sunTo: 322, ...extra }, num), home);
        const open = normalEvaporation(null, home);
        const free = at({});
        const milky = at({ sunMaxAltitude: 40, roofLight: 50 });
        const solid = at({ sunMaxAltitude: 40 });
        assert.ok(open > free && free > milky && milky > solid && solid > 0.5, `${open} ${free} ${milky} ${solid}`);
        const roof = sunWindow({ sunDirection: 's', sunMaxAltitude: 40, roofLight: 50 }, num);
        assert.equal(directShare(roof, { azimuth: 180, altitude: 60 }), 0.5);
        assert.equal(directShare(roof, { azimuth: 180, altitude: 30 }), 1);
        assert.equal(directShare(roof, { azimuth: 0, altitude: 30 }), 0);
        assert.ok(normalEvaporation(null, null) > 1);
    });
});

describe('winter break', () => {
    const { parseDay, updateSeason } = require('../../lib/season');
    const idle = { winterBreak: false, endedOn: '', skipPeriod: false, springHint: false };
    const period = { from: 1101, to: 315 };
    const limits = { winter: 10, spring: 15 };
    const step = (date, extra) => {
        const [y, m, d] = date.split('-').map(Number);
        return updateSeason({
            now: new Date(y, m - 1, d, 12),
            today: date,
            period: null,
            limits: null,
            maxTemperature: null,
            southern: false,
            state: idle,
            ...extra,
        });
    };
    const resting = { ...idle, winterBreak: true };

    it('reads days', () => {
        assert.equal(parseDay('01.11.'), 1101);
        assert.equal(parseDay('1.3'), 301);
        assert.equal(parseDay('29.02.'), 229);
        assert.equal(parseDay('31.02.'), null);
        assert.equal(parseDay('11/01'), null);
    });
    it('follows the date over New Year', () => {
        assert.equal(step('2026-10-31', { period }).event, null);
        assert.equal(step('2026-11-01', { period }).event, 'date');
        assert.equal(step('2027-01-01', { period }).event, 'date');
        assert.equal(step('2027-03-15', { period, state: resting }).event, null);
        assert.equal(step('2027-03-16', { period, state: resting }).event, 'over');
    });
    it('follows the temperature and only gives a hint in spring', () => {
        assert.equal(step('2026-12-01', { limits, maxTemperature: 5 }).event, 'cold');
        assert.equal(step('2026-07-01', { limits, maxTemperature: 5 }).event, null);
        const spring = step('2027-04-01', { limits, maxTemperature: 18, state: resting });
        assert.equal(spring.event, 'hint');
        assert.ok(spring.state.winterBreak);
        assert.equal(step('2027-04-02', { limits, maxTemperature: 18, state: spring.state }).event, null);
    });
    it('combines both', () => {
        assert.equal(step('2026-10-10', { period, limits, maxTemperature: 4 }).event, 'cold');
        assert.equal(step('2026-11-05', { period, limits, maxTemperature: 20 }).event, 'date');
        assert.equal(step('2027-03-20', { period, limits, maxTemperature: 11, state: resting }).event, null);
        assert.equal(step('2027-03-20', { period, limits, maxTemperature: 16, state: resting }).event, 'over');
    });
    it('respects an end by hand for the rest of the period', () => {
        const ended = { ...idle, endedOn: '2027-02-20', skipPeriod: true };
        assert.equal(step('2027-02-25', { period, state: ended }).event, null);
        const later = step('2027-05-01', { period, state: ended });
        assert.equal(later.state.skipPeriod, false);
        assert.equal(step('2027-11-01', { period, state: later.state }).event, 'date');
    });
    it('knows the southern hemisphere', () => {
        assert.equal(step('2026-07-01', { limits, maxTemperature: 5, southern: true }).event, 'cold');
        assert.equal(step('2026-12-01', { limits, maxTemperature: 5, southern: true }).event, null);
    });
});

describe('flow learner', () => {
    it('learns, drops outliers and detects leaks and clogs', () => {
        const f = new FlowLearner(2000);
        assert.equal(f.flow, 2000);
        [1000, 1050, 950].forEach(v => assert.equal(f.evaluate(60, v / 1000).result, 'learned'));
        assert.equal(f.flow, 1000);
        const leak = f.evaluate(120, 5);
        assert.equal(leak.anomaly, 'leak');
        assert.equal(leak.result, 'outlier');
        assert.equal(f.evaluate(120, 0.1).anomaly, 'clog');
        assert.equal(f.flow, 1000);
    });
    it('learns again after the installation was changed', () => {
        const f = new FlowLearner(2000, { values: [1000, 1000, 1000] });
        f.evaluate(60, 2);
        f.evaluate(60, 2.05);
        assert.equal(f.evaluate(60, 1.98).result, 'learned');
        near(f.flow, 2010, 10);
    });
    it('adds the correction of the user without learning it', () => {
        const f = new FlowLearner(2000, { values: [1000, 1000, 1000] });
        f.correction = 200;
        assert.equal(f.flow, 1200);
        assert.equal(f.evaluate(60, 1).result, 'learned');
        assert.equal(f.learned, 1000);
    });
    it('ignores short runs', () => {
        assert.equal(new FlowLearner(2000).evaluate(10, 1).result, 'ignored');
    });
});

describe('duration', () => {
    const zone = {
        control: 'weather',
        baseSeconds: 120,
        moistureStart: 50,
        moistureTarget: 90,
        area: 2,
        soilStorage: 20,
        plantFactor: 1,
        rainExposed: false,
    };
    const input = {
        zone,
        maxSeconds: 300,
        flow: 2000,
        weatherFactor: 1,
        maxTemperature: 25,
        vacationFactor: 1,
        moisture: null,
    };
    it('uses weather, row factor, heat and vacation', () => {
        assert.equal(zoneDuration(input).seconds, 120);
        assert.equal(zoneDuration({ ...input, rowFactor: 0.85, weatherFactor: 1.2 }).seconds, 122);
        assert.equal(zoneDuration({ ...input, maxTemperature: 36 }).seconds, 150);
        assert.equal(zoneDuration({ ...input, maxTemperature: 36, heatBoost: false }).seconds, 120);
        assert.equal(zoneDuration({ ...input, vacationFactor: 0.8 }).seconds, 96);
        assert.equal(zoneDuration({ ...input, weatherFactor: 5 }).seconds, 300);
    });
    it('keeps the fixed duration of a midday shower', () => {
        assert.equal(zoneDuration({ ...input, fixedSeconds: 15, weatherFactor: 1.4, maxTemperature: 36 }).seconds, 15);
    });
    it('fills up the calculated soil moisture', () => {
        const calculated = { ...input, zone: { ...zone, control: 'calculated' } };
        // 40 % of 20 l/m² on 2 m² are 16 l, at 2 l/min 480 s
        assert.equal(zoneDuration({ ...calculated, moisture: 50 - 1e-9, maxSeconds: 9999 }).seconds, 480);
        assert.equal(zoneDuration({ ...calculated, moisture: 60 }).seconds, 0);
        assert.equal(zoneDuration({ ...calculated, moisture: 95, force: true }).seconds, 120);
    });
    it('skips moist soil', () => {
        const sensor = { ...input, zone: { ...zone, control: 'sensor' } };
        assert.equal(zoneDuration({ ...sensor, moisture: 70 }).reason, 'moist');
        assert.equal(zoneDuration({ ...sensor, moisture: 30 }).seconds, 120);
        assert.equal(zoneDuration({ ...sensor, moisture: null }).seconds, 120);
    });
    it('balances the soil water', () => {
        near(updateMoisture(zone, 50, { evaporation: 4 }), 30, 0.001);
        near(updateMoisture(zone, 50, { liters: 4 }), 60, 0.001);
        assert.equal(updateMoisture(zone, 50, { rain: 10 }), 50);
        assert.equal(updateMoisture({ ...zone, rainExposed: true }, 50, { rain: 10 }), 100);
    });
});

describe('forecast', () => {
    const zone = {
        id: 'a',
        control: 'weather',
        baseSeconds: 60,
        maxSeconds: 300,
        moistureStart: 50,
        learner: { flow: 1000 },
        area: 1,
        plantFactor: 1,
    };
    /** @type {any} */
    const row = { key: 'k', zones: ['a'], days: [], everyDays: 1, minTemperature: null, factor: 1, fixedSeconds: 0 };
    const base = {
        zones: [zone],
        now: new Date(2026, 6, 15),
        maxTemperature: 25,
        weatherFactor: 1,
        evaporation: 4,
        vacationFactor: 1,
    };
    it('adds up the runs of tomorrow', () => {
        assert.equal(estimateZones({ ...base, schedule: [row, { ...row, minTemperature: 30 }] }).a, 1);
        assert.equal(estimateZones({ ...base, schedule: [{ ...row, everyDays: 2 }] }).a, 0.5);
        assert.equal(estimateZones({ ...base, zones: [{ ...zone, control: 'calculated' }], schedule: [row] }).a, 4);
        assert.equal(estimateZones({ ...base, zones: [{ ...zone, growthFactor: 0.5 }], schedule: [row] }).a, 0.5);
        assert.equal(estimateZones({ ...base, schedule: [] }).a, 0);
    });
    it('tells how long the water lasts', () => {
        assert.equal(dailyNeed(4, []), 4);
        assert.equal(dailyNeed(1, [4, 4, 4]), 4);
        assert.equal(dailyNeed(0, []), 0);
        assert.equal(lastsFor({ liters: 20, need: 4 }), 5);
        assert.equal(lastsFor({ liters: 10, need: 4 }), 2.5);
    });
});

describe('water supply', () => {
    it('counts on a part of the rain and not on more than fits in', () => {
        // 2 days of water, then 70 % of 20 l
        assert.equal(lastsFor({ liters: 10, need: 5, rain: [0, 20], capacity: 50 }), 4.8);
        assert.equal(lastsFor({ liters: 50, need: 5, rain: [100], capacity: 50 }), 11);
    });

    it('reduces important zones last', () => {
        const zones = [
            { id: 'tomatoes', need: 4, priority: /** @type {const} */ ('high') },
            { id: 'flowers', need: 3, priority: /** @type {const} */ ('normal') },
            { id: 'grass', need: 3, priority: /** @type {const} */ ('low') },
        ];
        const enough = divideWater({ liters: 60, zones, days: 5 });
        assert.deepEqual(enough, { share: 1, zones: { tomatoes: 1, flowers: 1, grass: 1 } });
        const short = divideWater({ liters: 40, zones, days: 5 });
        assert.equal(short.zones.tomatoes, 1);
        assert.equal(short.zones.flowers, 1);
        assert.ok(short.zones.grass > 0.3 && short.zones.grass < 0.5, `${short.zones.grass}`);
        assert.ok(lastsFor({ liters: 40, need: 10 * short.share }) >= 4.95);
        const empty = divideWater({ liters: 5, zones, days: 5 });
        assert.deepEqual(empty.zones, { tomatoes: 0.7, flowers: 0.5, grass: 0.3 });
        const rainy = divideWater({ liters: 40, zones, days: 5, rain: [0, 20], capacity: 70 });
        assert.equal(rainy.share, 1);
        assert.equal(divideWater({ liters: null, zones, days: 5 }).share, 1);
    });

    it('avoids dry days in a dry spell', () => {
        // 60 l barrel, 7 l per day, rain every 12 days
        const run = divided => {
            let liters = 60;
            let dry = 0;
            for (let day = 0; day < 120; day++) {
                const rain = Array.from({ length: 7 }, (_, i) => ((day + i) % 12 === 11 ? 60 : 0));
                const zones = [{ id: 'a', need: 7, priority: /** @type {const} */ ('normal') }];
                const share = divided ? divideWater({ liters, zones, rain, capacity: 60, days: 7 }).share : 1;
                if (liters < 7 * share) {
                    dry++;
                }
                liters = Math.min(60, Math.max(0, liters - 7 * share) + rain[0]);
            }
            return dry;
        };
        assert.ok(run(false) >= 30, `${run(false)}`);
        assert.equal(run(true), 0);
    });
});

describe('rain yield', () => {
    it('learns from a rain, also if the barrel gets full or is used', () => {
        const rain = new RainYield();
        assert.equal(rain.litersPerMm, null);
        rain.start(20, 100);
        for (let mm = 1; mm <= 12; mm++) {
            // full at 50 l after 6 mm, although nobody knows that 50 l are the maximum
            rain.update(Math.min(50, 20 + mm * 5), 100 + mm);
        }
        assert.equal(rain.finish(80).result, 'learned');
        assert.equal(rain.litersPerMm, 5);
        rain.start(30, 200);
        rain.update(40, 202);
        rain.addDrawn(4);
        rain.update(41, 203);
        assert.equal(rain.finish(80).liters, 15);
        assert.equal(rain.litersPerMm, 5);
    });

    it('ignores noise and filling by hand, and reports a blocked inlet', () => {
        const rain = new RainYield({ values: [{ l: 25, mm: 5 }] });
        rain.start(20, 0);
        rain.update(20.4, 0.5);
        assert.equal(rain.finish(80).result, 'ignored');
        rain.start(20, 0);
        rain.update(60, 3);
        rain.spoil();
        assert.equal(rain.finish(80).result, 'ignored');
        rain.start(20, 0);
        rain.update(20.2, 8);
        assert.equal(rain.finish(80).result, 'dry');
        rain.start(78, 0);
        rain.update(78, 8);
        assert.equal(rain.finish(80).result, 'ignored', 'a full barrel is no fault');
        assert.equal(rain.litersPerMm, 5);
        const restored = new RainYield(JSON.parse(JSON.stringify(rain)));
        assert.equal(restored.litersPerMm, 5);
        restored.set(3);
        assert.equal(restored.litersPerMm, 3);
        restored.set(0);
        assert.equal(restored.litersPerMm, null);
    });
});

describe('weather from the internet', () => {
    const HOUR = 3600000;
    const now = new Date(2026, 6, 15, 12, 20).getTime();
    const midnight = new Date(2026, 6, 14).getTime();
    const hours = Array.from({ length: 9 * 24 }, (_, i) => midnight + i * HOUR);
    const answer = {
        utc_offset_seconds: -new Date(now).getTimezoneOffset() * 60,
        hourly: {
            time: hours.map(ts => ts / 1000),
            temperature_2m: hours.map((_, i) => 10 + (i % 24)),
            relative_humidity_2m: hours.map(() => 55),
            wind_speed_10m: hours.map(() => 2),
            shortwave_radiation: hours.map((_, i) => i % 24),
            // 2 mm between 12 and 13 o'clock today, 6 mm tomorrow between 15 and 18 o'clock
            precipitation: hours.map((_, i) => (i === 37 ? 2 : i >= 64 && i <= 66 ? 2 : 0)),
        },
        daily: {
            time: Array.from({ length: 9 }, (_, i) => midnight / 1000 + i * 86400),
            temperature_2m_max: Array.from({ length: 9 }, (_, i) => 20 + i),
            precipitation_sum: [0, 2, 6, 0, 0, 0, 0, 0, null],
        },
    };

    it('delivers the values of the own states', () => {
        const online = new OnlineWeather();
        assert.equal(online.value('temperature', now), null);
        online.set(answer, now);
        assert.equal(online.value('temperature', now), 22);
        assert.equal(online.value('brightness', now), 13, 'mean of the current hour');
        assert.equal(online.value('temperatureMax', now), 21);
        assert.equal(online.value('temperatureMaxTomorrow', now), 22);
        assert.equal(online.value('temperatureMin', now), 10);
        assert.equal(online.value('humidityTomorrow', now), 55);
        assert.equal(online.value('rainToday', now), 2);
        assert.equal(online.value('rainTomorrow', now), 6);
        assert.ok(online.isRaining(now));
        assert.ok(!online.isRaining(now + HOUR));
        near(online.rainBetween(now, now + 24 * HOUR), (2 * 40) / 60, 0.001);
        near(online.rainBetween(now + 24 * HOUR, now + 48 * HOUR), 6, 0.001);
        assert.equal(online.value('temperature', now + 25 * HOUR), null, 'too old');
    });

    it('reports errors of the service and rounds the location', () => {
        const online = new OnlineWeather();
        assert.throws(() => online.set({ error: true, reason: 'Limit exceeded' }, now), /Limit exceeded/);
        assert.throws(() => online.set(null, now), /unexpected/);
        const url = new URL(forecastUrl({ latitude: 50.01234, longitude: 8.69876 }));
        assert.equal(url.searchParams.get('latitude'), '50.01');
        assert.equal(url.searchParams.get('longitude'), '8.70');
    });
});

describe('growth of the plants', () => {
    const factor = (kind, planted, y, m, d) => growthFactor(kind, planted, new Date(y, m - 1, d));
    it('follows the season', () => {
        assert.equal(factor('none', 515, 2027, 5, 20), 1);
        assert.equal(factor('vegetables', 515, 2027, 5, 20), 0.5);
        near(factor('vegetables', 515, 2027, 6, 29), 0.75, 0.01);
        assert.equal(factor('vegetables', 515, 2027, 8, 1), 1);
        assert.equal(factor('vegetables', 515, 2027, 10, 20), 0.7);
        assert.equal(factor('vegetables', 515, 2027, 4, 1), 0.5);
    });
    it('works across New Year in the south', () => {
        assert.equal(factor('vegetables', 1101, 2027, 1, 20), 1);
    });
});

describe('frost', () => {
    const check = (today, minTemperature, lastCold) => checkFrost({ today, minTemperature, limit: 1, lastCold });
    it('warns once per cold spell', () => {
        assert.deepEqual(check('2027-01-01', null, ''), { lastCold: '', warn: false });
        assert.deepEqual(check('2027-01-01', -3, ''), { lastCold: '2027-01-01', warn: true });
        assert.deepEqual(check('2027-01-02', -5, '2027-01-01'), { lastCold: '2027-01-02', warn: false });
        assert.deepEqual(check('2027-01-10', 3, '2027-01-02'), { lastCold: '2027-01-10', warn: false });
        assert.deepEqual(check('2027-01-20', 9, '2027-01-10'), { lastCold: '2027-01-10', warn: false });
        assert.deepEqual(check('2027-01-30', 0, '2027-01-10'), { lastCold: '2027-01-30', warn: true });
    });
});

describe('configuration', () => {
    it('accepts the defaults', () => {
        assert.deepEqual(normalizeConfig(native).problems, []);
    });
    it('reports mistakes instead of crashing', () => {
        const { config, problems } = normalizeConfig({
            ...native,
            pumps: [{ name: 'A', switchState: 'a' }, { name: 'B' }, null],
            zones: [
                { name: 'One', pump: 'A' },
                { name: 'Two', pump: 'B' },
                { name: 'Three', pump: 'A', control: 'sensor' },
            ],
            schedule: [
                { name: 'x', time: '25:00', type: 'time' },
                { name: 'y', time: '7:30', type: 'time', zone: '*' },
            ],
        });
        assert.equal(config.pumps.length, 1);
        assert.deepEqual(
            config.zones.map(z => z.id),
            ['One', 'Three'],
        );
        assert.deepEqual(config.schedule[0].zones, ['One', 'Three']);
        assert.equal(problems.length, 5);
    });
    it('creates unique ids without forbidden characters', () => {
        const used = new Set();
        assert.equal(toId('Süd Balkon.1', 'z', used), 'Süd_Balkon_1');
        assert.equal(toId('süd balkon 1', 'z', used), 'süd_balkon_1_2');
        assert.equal(toId('***', 'zone1', used), 'zone1');
    });
    it('has a German text for every English one', () => {
        assert.deepEqual(Object.keys(TEXTS.de).sort(), Object.keys(TEXTS.en).sort());
        const holes = text => (text.match(/\{\w+\}/g) || []).sort().join();
        Object.keys(TEXTS.en).forEach(key => assert.equal(holes(TEXTS.de[key]), holes(TEXTS.en[key]), key));
        assert.match(createTranslator('de')('leak', { zone: 'A', liters: 1.5, expected: 1 }), /1,5 L/);
    });
    it('has all languages for cards and settings', () => {
        const languages = ['de', 'es', 'fr', 'it', 'nl', 'pl', 'pt', 'ru', 'uk', 'zh-cn'];
        const placeholders = text => (text.match(/\{\w+\}/g) || []).sort();
        /** @type {Record<string, Record<string, string>>} */
        const cards = require('../../lib/cardTexts.json');
        for (const [en, texts] of Object.entries(cards)) {
            assert.deepEqual(Object.keys(texts), languages, en);
            languages.forEach(l => assert.deepEqual(placeholders(texts[l]), placeholders(en), `${l}: ${en}`));
        }
        const source = require('node:fs').readFileSync(require.resolve('../../lib/deviceManager'), 'utf8');
        const used = [...source.matchAll(/\btext\(\s*'((?:[^'\\\\]|\\\\.)*)'/g)].map(m => m[1]);
        assert.ok(used.length > 40);
        used.forEach(en => assert.ok(cards[en], `no translation for "${en}"`));
        Object.keys(cards).forEach(en => assert.ok(used.includes(en), `"${en}" is not used`));
        const keys = Object.keys(require('../../admin/i18n/en.json'));
        languages.forEach(l => assert.deepEqual(Object.keys(require(`../../admin/i18n/${l}.json`)), keys, l));
    });
    it('reads dates of users', () => {
        assert.equal(formatDateTime(parseDate('14.08.2026 18:30')), '2026-08-14 18:30');
        assert.equal(formatDateTime(parseDate('2026-08-14')), '2026-08-14 00:00');
        assert.equal(parseDate('31.02.2026'), null);
        assert.equal(parseDate('tomorrow'), null);
    });
});

describe('messages', () => {
    /** @type {any} */
    const message = { title: 'T', text: 'a "b"\nc', type: 'warn' };
    const target = (instance, extra = {}) => ({ instance, recipient: '', command: 'send', template: '', ...extra });
    it('fits the messenger', () => {
        assert.deepEqual(buildMessage(target('telegram.0', { recipient: 'Me' }), message).payload, {
            text: message.text,
            user: 'Me',
        });
        assert.equal(buildMessage(target('pushover.0'), message).payload.message, message.text);
        assert.equal(buildMessage(target('email.0'), message).payload.subject, 'T');
    });
    it('fills templates safely', () => {
        const { command, payload } = buildMessage(
            target('telegrammenu2.0', {
                command: 'notify',
                template: '{"area":"Balkon","type":"{{type}}","text":"{{text}}"}',
            }),
            message,
        );
        assert.equal(command, 'notify');
        assert.deepEqual(payload, { area: 'Balkon', type: 'warn', text: message.text });
    });
});
