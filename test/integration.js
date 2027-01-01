const path = require('path');
const assert = require('node:assert/strict');
const { tests } = require('@iobroker/testing');

const NS = 'citygardening.0';
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

// Run integration tests - See https://github.com/ioBroker/testing for a detailed explanation and further options
tests.integration(path.join(__dirname, '..'), {
    defineAdditionalTests({ suite }) {
        suite('Watering with two pumps', getHarness => {
            let harness;
            const val = async id => (await harness.states.getStateAsync(id))?.val;
            const command = (id, value) => harness.states.setStateAsync(`${NS}.${id}`, { val: value, ack: false });
            const until = async (check, seconds = 15) => {
                for (let i = 0; i < seconds * 5; i++) {
                    if (await check()) {
                        return;
                    }
                    await wait(200);
                }
                assert.fail('Timeout');
            };

            before(async function () {
                this.timeout(60000);
                harness = getHarness();
                for (const [id, type, value] of [
                    ['pump1', 'boolean', false],
                    ['pump2', 'boolean', false],
                    ['valve', 'number', 0],
                    ['valve2', 'boolean', false],
                    ['level', 'number', 50],
                    ['temperature', 'number', 25],
                    ['rain', 'boolean', false],
                ]) {
                    await harness.objects.setObjectAsync(`0_userdata.0.${id}`, {
                        type: 'state',
                        common: { name: id, type, role: 'state', read: true, write: true },
                        native: {},
                    });
                    await harness.states.setStateAsync(`0_userdata.0.${id}`, { val: value, ack: true });
                }
                await harness.changeAdapterConfig('citygardening', {
                    native: {
                        levelType: 'distance',
                        levelState: '0_userdata.0.level',
                        sensorToBottom: 100,
                        distanceFull: 10,
                        distanceEmpty: 90,
                        temperatureState: '0_userdata.0.temperature',
                        temperatureMaxState: '0_userdata.0.temperature',
                        settleSeconds: 1,
                        seasonEnabled: false,
                        rainFedEnabled: true,
                        rainingState: '0_userdata.0.rain',
                        rainFollowMinutes: 0,
                        divisionEnabled: true,
                        pumps: [
                            { name: 'Left', switchState: '0_userdata.0.pump1', flow: 2000, maxMinutes: 2 },
                            { name: 'Right', switchState: '0_userdata.0.pump2', flow: 2000, maxMinutes: 2 },
                        ],
                        zones: [
                            { enabled: true, name: 'Balcony Süd', pump: 'Left', control: 'weather', baseSeconds: 60 },
                            {
                                enabled: true,
                                name: 'Boxes',
                                pump: 'Right',
                                valveState: '0_userdata.0.valve',
                                control: 'calculated',
                            },
                            {
                                enabled: true,
                                name: 'Combined',
                                pump: 'Left',
                                valveState: '0_userdata.0.valve2',
                                control: 'combined',
                                baseSeconds: 20,
                                sunDirection: 'sw',
                                growth: 'herbs',
                                priority: 'high',
                            },
                        ],
                        schedule: [
                            { enabled: true, name: 'Morning', zone: '*', type: 'time', time: '07:00' },
                            {
                                enabled: true,
                                name: 'Hot',
                                zone: '*',
                                type: 'time',
                                time: '13:00',
                                minTemperature: '32',
                            },
                        ],
                    },
                });
                await harness.startAdapterAndWait();
                await wait(3000);
            });

            it('publishes level and schedule', async function () {
                this.timeout(20000);
                assert.ok((await val(`${NS}.barrel.level`)) > 0);
                assert.equal(await val(`${NS}.barrel.percent`), 50);
                assert.match(await val(`${NS}.zones.Balcony_Süd.nextRun`), / 07:00$/);
                assert.equal(JSON.parse(await val(`${NS}.status.summary`)).zones.length, 3);
            });

            it('creates an object for every state', async function () {
                this.timeout(20000);
                const keys = (await harness.states.getKeys(`${NS}.*`)) || [];
                assert.ok(keys.length > 50);
                const missing = [];
                for (const key of keys) {
                    if (!(await harness.objects.getObjectAsync(key))) {
                        missing.push(key);
                    }
                }
                assert.deepEqual(missing, []);
            });

            it('only lets the level rise while it rains', async function () {
                this.timeout(40000);
                const raw = value => harness.states.setStateAsync('0_userdata.0.level', { val: value, ack: true });
                await harness.states.setStateAsync('0_userdata.0.rain', { val: true, ack: true });
                await until(async () => (await val(`${NS}.barrel.raining`)) === true);
                // a larger distance means less water, which rain cannot cause
                for (let i = 0; i < 12; i++) {
                    await raw(52);
                    await wait(100);
                }
                assert.equal(await val(`${NS}.barrel.percent`), 50);
                await harness.states.setStateAsync('0_userdata.0.rain', { val: false, ack: true });
                await until(async () => (await val(`${NS}.barrel.raining`)) === false, 30);
                await raw(50);
            });

            it('starts and stops a zone', async function () {
                this.timeout(40000);
                await command('zones.Balcony_Süd.start', true);
                await until(() => val('0_userdata.0.pump1'));
                await until(() => val(`${NS}.zones.Balcony_Süd.running`));
                assert.equal(await val('0_userdata.0.pump2'), false);
                await command('zones.Balcony_Süd.stop', true);
                await until(async () => (await val('0_userdata.0.pump1')) === false);
            });

            it('opens the valve first and uses its number type', async function () {
                this.timeout(60000);
                await command('zones.Boxes.manualDuration', 6);
                await command('zones.Boxes.active', true);
                await until(async () => (await val('0_userdata.0.valve')) === 1, 30);
                await until(() => val('0_userdata.0.pump2'));
                await until(async () => (await val('0_userdata.0.pump2')) === false);
                await until(async () => (await val('0_userdata.0.valve')) === 0);
                await until(async () => (await val(`${NS}.zones.Boxes.litersToday`)) > 0);
            });

            it('remembers runs and shows a preview', async function () {
                this.timeout(20000);
                await until(async () => JSON.parse(await val(`${NS}.statistics.runs`)).some(r => r.zone === 'Boxes'));
                const preview = await val(`${NS}.status.preview`);
                assert.match(preview, /07:00 Morning, Balcony Süd: probably yes/);
                assert.match(preview, /13:00 Hot, Boxes: probably not \(only 25 °C today\)/);
            });

            it('takes over flow correction, basic duration and pause', async function () {
                this.timeout(20000);
                await command('zones.Balcony_Süd.flowCorrection', 300);
                await until(async () => (await val(`${NS}.zones.Balcony_Süd.flowRate`)) === 2300);
                await command('zones.Balcony_Süd.baseDuration', 90);
                await until(async () => (await val(`${NS}.zones.Balcony_Süd.baseDuration`)) === 90);
                await command('control.pause', true);
                await until(async () => (await val(`${NS}.control.pauseUntil`)) !== '');
                await command('control.resume', true);
                await until(async () => (await val(`${NS}.control.pauseUntil`)) === '');
            });

            it('waters the demand in the combined mode', async function () {
                this.timeout(40000);
                await command('zones.Combined.demand', 50);
                // two start times without the hot one: 20 s per normal day, half of it is missing
                await until(async () => (await val(`${NS}.zones.Combined.duration`)) === 10);
                await command('zones.Combined.start', true);
                await until(() => val('0_userdata.0.valve2'));
                await until(async () => (await val(`${NS}.zones.Combined.demand`)) <= 1, 30);
                assert.equal(await val('0_userdata.0.pump1'), false);
            });

            it('rejects invalid start times', async function () {
                this.timeout(20000);
                await command('control.schedule', '[{"name":"x","type":"time","time":"99:00"}]');
                await until(async () => JSON.parse(await val(`${NS}.control.schedule`)).length === 2);
            });

            it('stops a pump that was switched on by hand', async function () {
                this.timeout(40000);
                // right after an own switch-off a switch-on counts as its echo
                await wait(6000);
                await harness.states.setStateAsync('0_userdata.0.pump1', { val: true, ack: true });
                await until(() => val(`${NS}.pumps.Left.running`));
                await command('control.emergencyStop', true);
                await until(async () => (await val('0_userdata.0.pump1')) === false);
            });

            it('switches the pump off when the adapter stops', async function () {
                this.timeout(40000);
                await wait(6000);
                await command('zones.Balcony_Süd.start', true);
                await until(() => val('0_userdata.0.pump1'));
                await harness.stopAdapter();
                assert.equal(await val('0_userdata.0.pump1'), false);
            });
        });
    },
});
