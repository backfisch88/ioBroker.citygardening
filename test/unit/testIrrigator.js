'use strict';

const assert = require('node:assert/strict');
const { Irrigator } = require('../../lib/irrigator');
const { Barrel } = require('../../lib/barrel');
const { BarrelModel } = require('../../lib/barrelModel');
const { FlowLearner } = require('../../lib/flowLearner');
const { normalizeConfig } = require('../../lib/config');
const { native } = require('../../io-package.json');

/** Simulates barrel, pumps, valves and the clock. */
class World {
    constructor(extra = {}, options = {}) {
        const { config } = normalizeConfig({
            ...native,
            levelType: 'distance',
            levelState: 'level',
            sensorToBottom: 100,
            distanceFull: 10,
            distanceEmpty: 90,
            shape: 'box',
            length: 50,
            width: 20, // 1 l per cm
            pumps: [
                { name: 'P1', switchState: 'p1', powerState: 'w1', flow: 2000, maxMinutes: 5 },
                { name: 'P2', switchState: 'p2', powerState: 'w2', flow: 2000, maxMinutes: 5 },
            ],
            zones: [
                { name: 'Z1', pump: 'P1' },
                { name: 'Z2', pump: 'P2' },
            ],
            refillEnabled: false,
            ...extra,
        });
        this.config = config;
        this.o = {
            realFlow: 1500,
            power: 20,
            sensor: true,
            hose: 0,
            stuck: false,
            powerEvery: 10,
            rain: false,
            ...options,
        };
        this.now = 1e12;
        this.timers = [];
        this.on = {};
        this.events = [];
        this.log = [];
        this.maxParallel = 0;
        this.water = options.water ?? 50; // usable liters, 0 to 80
        config.zones.forEach(z => (z.learner = new FlowLearner(2000)));
        this.barrel = new Barrel(new BarrelModel(config.barrel), config.barrelOptions);
        this.power = {};
        const set = (id, on) => {
            this.on[id] = on || (this.o.stuck && id.startsWith('p') && !!this.on[id]);
            this.log.push(`${id}=${on ? 1 : 0}`);
            return Promise.resolve();
        };
        this.irrigator = new Irrigator(config, this.barrel, {
            now: () => this.now,
            sleep: ms => new Promise(resolve => this.timers.push({ at: this.now + ms, resolve })),
            setPump: (p, on) => set(p.switchState, on),
            setValve: (z, on) => set(z.valveState, on),
            setRefill: on => set('refill', on),
            isPumpOn: p => !!this.on[p.switchState],
            power: p => this.power[p.id] || null,
            fillingByHand: () => false,
            raining: () => !!this.o.rain,
            emit: (event, data) => event !== 'tick' && this.events.push({ event, ...data }),
        });
        this.reading();
    }

    reading() {
        const raw = 90 - this.water + (Math.random() - 0.5) * 0.1;
        this.irrigator.addReading(raw);
        if (!this.irrigator.active.length && !this.irrigator.measuring) {
            this.barrel.addReading(raw, this.now);
        }
    }

    async run(seconds) {
        for (let i = 0; i < seconds; i++) {
            this.now += 1000;
            const running = ['p1', 'p2'].filter(p => this.on[p]);
            this.maxParallel = Math.max(this.maxParallel, running.length);
            this.water = Math.max(0, this.water - (running.length * this.o.realFlow) / 60000);
            if (this.on.refill) {
                this.water = Math.min(80, this.water + this.o.hose / 60);
            }
            if (i % this.o.powerEvery === 0) {
                this.config.pumps.forEach(p => {
                    this.power[p.id] = { value: this.on[p.switchState] ? this.o.power : 0, ts: this.now };
                });
            }
            if (this.o.sensor && i % 10 === 0) {
                this.reading();
            }
            for (let again = true; again;) {
                const due = this.timers.filter(t => t.at <= this.now);
                this.timers = this.timers.filter(t => t.at > this.now);
                due.forEach(t => t.resolve());
                await new Promise(resolve => setImmediate(resolve));
                again = due.length > 0;
            }
        }
    }

    of(event) {
        return this.events.filter(e => e.event === event);
    }

    water1(seconds, source = 'schedule') {
        return this.irrigator.add(this.config.zones[0], seconds, source);
    }
}

describe('irrigator', function () {
    this.timeout(20000);

    it('does not measure while it rains', async () => {
        const w = new World({}, { rain: true });
        w.water1(120);
        await w.run(400);
        const [consumed] = w.of('consumed');
        assert.equal(consumed.measured, false);
        assert.equal(consumed.liters, 4); // calculated with 2000 ml/min
    });

    it('waters one after the other and measures both flows', async () => {
        const w = new World();
        assert.ok(w.irrigator.add(w.config.zones[0], 120, 'schedule'));
        assert.ok(w.irrigator.add(w.config.zones[1], 120, 'schedule'));
        assert.ok(!w.irrigator.add(w.config.zones[1], 120, 'schedule'), 'the same zone must not wait twice');
        await w.run(600);
        assert.equal(w.maxParallel, 1);
        assert.deepEqual(
            w.log.filter(l => l.endsWith('1')),
            ['p1=1', 'p2=1'],
        );
        const consumed = w.of('consumed');
        assert.equal(consumed.length, 2);
        consumed.forEach(c => {
            assert.ok(c.measured);
            assert.ok(Math.abs(c.liters - 3) < 0.2, `${c.liters} l`);
        });
        assert.ok(Math.abs((w.barrel.liters ?? 0) - w.water) < 0.3);
        assert.ok(w.irrigator.idle);
    });

    it('runs pumps in parallel only if allowed and does not measure then', async () => {
        const w = new World({ parallel: true });
        w.config.zones.forEach(z => w.irrigator.add(z, 60, 'schedule'));
        await w.run(300);
        assert.equal(w.maxParallel, 2);
        assert.ok(w.of('consumed').every(c => !c.measured && Math.abs(c.liters - 2) < 0.1));
    });

    it('never waters two zones of the same pump at once', async () => {
        const zones = [
            { name: 'A', pump: 'P1', valveState: 'v1' },
            { name: 'B', pump: 'P1', valveState: 'v2' },
        ];
        const w = new World({ parallel: true, zones });
        w.config.zones.forEach(z => w.irrigator.add(z, 30, 'schedule'));
        await w.run(400);
        assert.deepEqual(w.log, ['v1=1', 'p1=1', 'p1=0', 'v1=0', 'v2=1', 'p1=1', 'p1=0', 'v2=0']);
    });

    it('splits the duration into intervals', async () => {
        const zones = [{ name: 'Z1', pump: 'P1', cycleRun: 30, cyclePause: 5 }];
        const w = new World({ zones });
        w.water1(90);
        await w.run(1200);
        assert.deepEqual(
            w.of('stopped').map(e => e.seconds),
            [30, 30, 30],
        );
        assert.equal(w.of('finished').length, 1);
        assert.equal(w.of('finished')[0].job.ran, 90);
    });

    it('stops a pump without load', async () => {
        const w = new World({}, { power: 0, realFlow: 0 });
        w.water1(200);
        await w.run(60);
        assert.equal(w.of('stopped')[0].fault, 'noLoad');
        assert.ok(w.of('stopped')[0].seconds <= 30);
        assert.equal(w.of('consumed')[0].liters, 0);
    });

    it('does not stop a pump because of a slow power reading', async () => {
        const w = new World({}, { powerEvery: 1000 });
        w.water1(100);
        await w.run(300);
        assert.equal(w.of('stopped')[0].fault, null);
        assert.equal(w.of('stopped')[0].seconds, 100);
    });

    it('does not start with an empty barrel', async () => {
        const w = new World({}, { water: 0 });
        w.water1(60);
        await w.run(20);
        assert.equal(w.of('blocked').length, 1);
        assert.ok(!w.log.includes('p1=1'));
    });

    it('stops before the barrel runs dry', async () => {
        const w = new World({}, { water: 2, realFlow: 2000 });
        w.water1(300);
        await w.run(300);
        assert.equal(w.of('stopped')[0].fault, 'empty');
        assert.ok(w.of('stopped')[0].seconds <= 65);
    });

    it('works without readings of the level sensor', async () => {
        const w = new World({}, { sensor: false });
        w.water1(60);
        await w.run(700);
        assert.equal(w.of('consumed')[0].measured, false);
        assert.ok(w.irrigator.idle);
    });

    it('limits the runtime and stops on request', async () => {
        const w = new World();
        w.water1(5000);
        assert.equal(w.irrigator.active[0].total, 300);
        await w.run(30);
        w.irrigator.add(w.config.zones[1], 60, 'schedule');
        w.irrigator.stop(null, 'test');
        await w.run(200);
        assert.ok(w.of('stopped')[0].seconds <= 32);
        assert.ok(!w.log.includes('p2=1'));
    });

    it('takes over a pump switched on by hand and ends with it', async () => {
        const w = new World();
        w.on.p1 = true;
        w.irrigator.adopt(w.config.pumps[0], w.config.zones[0], 60);
        await w.run(200);
        assert.equal(w.on.p1, false);
        assert.equal(w.of('stopped')[0].seconds, 60);

        const v = new World();
        v.water1(200);
        await v.run(40);
        v.on.p1 = false;
        v.irrigator.pumpWentOff('P1');
        await v.run(100);
        assert.ok(v.of('stopped')[0].seconds <= 42);
    });

    it('raises an alarm if a pump does not switch off', async () => {
        const w = new World({}, { stuck: true });
        w.water1(30);
        await w.run(200);
        assert.equal(w.of('stuck').length, 1);
        assert.ok(w.log.filter(l => l === 'p1=0').length >= 4);
    });

    it('trusts the power meter more than the switch state', async () => {
        const w = new World({}, { powerEvery: 300 });
        w.water1(30);
        await w.run(40);
        w.config.pumps[0].powerState = 'w1';
        const sendPower = w.irrigator.io.power;
        w.irrigator.io.power = p => (p.id === 'P1' ? { value: 20, ts: w.now } : sendPower(p));
        await w.run(200);
        assert.equal(w.of('stuck').length, 1);
    });

    describe('refill', () => {
        const refill = {
            refillEnabled: true,
            refillValveState: 'refill',
            refillStartPercent: 20,
            refillStopPercent: 50,
        };

        it('fills up to the limit', async () => {
            const w = new World(refill, { water: 10, hose: 10 });
            w.irrigator.checkRefill();
            await w.run(400);
            assert.equal(w.of('refillEnd')[0].result, 'ok');
            assert.ok(w.water >= 39 && w.water < 47, `${w.water} l`);
            assert.equal(w.on.refill, false);
        });
        it('closes the valve and locks if the level does not rise', async () => {
            const w = new World(refill, { water: 10, hose: 0 });
            w.irrigator.checkRefill();
            await w.run(400);
            assert.equal(w.of('refillEnd')[0].result, 'noRise');
            assert.equal(w.on.refill, false);
            w.irrigator.checkRefill();
            await w.run(10);
            assert.equal(w.of('refillStart').length, 1, 'must stay locked');
        });
        it('closes the valve if the sensor is silent', async () => {
            const w = new World(refill, { water: 10, hose: 10, sensor: false });
            w.irrigator.checkRefill();
            await w.run(400);
            assert.equal(w.of('refillEnd')[0].result, 'sensor');
            assert.equal(w.on.refill, false);
            assert.ok(w.irrigator.refillLocked);
        });
        it('stops after the maximum time', async () => {
            const w = new World({ ...refill, refillMaxMinutes: 4 }, { water: 2, hose: 2 });
            w.irrigator.checkRefill();
            await w.run(400);
            assert.equal(w.of('refillEnd')[0].result, 'timeout');
            assert.equal(w.on.refill, false);
        });
        it('refills an empty barrel before watering', async () => {
            const w = new World(refill, { water: 0, hose: 10 });
            w.water1(60);
            await w.run(900);
            assert.equal(w.log[0], 'refill=1');
            assert.ok(w.log.indexOf('p1=1') > w.log.indexOf('refill=0'));
            assert.equal(w.of('stopped')[0].seconds, 60);
        });
    });

    it('switches everything off when the adapter stops', async () => {
        const w = new World({ zones: [{ name: 'Z1', pump: 'P1', valveState: 'v1' }] });
        w.water1(100);
        await w.run(20);
        await Promise.all(w.irrigator.shutdown());
        assert.equal(w.on.p1, false);
        assert.equal(w.on.v1, false);
        assert.ok(!w.water1(10));
    });
});
