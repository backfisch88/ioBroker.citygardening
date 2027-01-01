'use strict';

const { DeviceManagement } = require('@iobroker/dm-utils');
/** @type {Record<string, Record<string, string>>} */
const CARD_TEXTS = require('./cardTexts.json');
const { toNumber, formatSeconds } = require('./util');

const TEST_SECONDS = 60;

/**
 * Text of a card or dialog in all languages.
 *
 * @param {string} en - English text, the key in cardTexts.json
 * @param {Record<string, any>} [values] - Values for the placeholders
 * @returns {any} Text per language
 */
const text = (en, values = {}) => {
    const fill = value => value.replace(/\{(\w+)\}/g, (_, name) => String(values[name] ?? ''));
    return Object.fromEntries(Object.entries({ en, ...CARD_TEXTS[en] }).map(([language, t]) => [language, fill(t)]));
};
const svg = (color, path) =>
    `data:image/svg+xml;base64,${Buffer.from(
        `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${path}</svg>`,
    ).toString('base64')}`;

const ICONS = {
    barrel: svg('#bbdefb', '<path d="M6 3h12c1.6 6 1.6 12 0 18H6C4.4 15 4.4 9 6 3z"/><path d="M5 9h14M5 15h14"/>'),
    pump: svg(
        '#bbdefb',
        '<circle cx="11" cy="13" r="6"/><circle cx="11" cy="13" r="1.5"/><path d="M11 7h9v4M11 11.5V8.5M12.3 13.8l2.6 1.5M9.7 13.8l-2.6 1.5M6 21h10"/>',
    ),
    zone: svg(
        '#a5e6a8',
        '<path d="M12 21v-9"/><path d="M12 14c-5 0-7-3-7-7 5 0 7 3 7 7zM12 11c0-4 2-7 7-7 0 4-2 7-7 7z"/>',
    ),
};

/**
 * Shows barrel, pumps and zones as cards in the device manager of the admin.
 *
 * @augments {DeviceManagement<any>}
 */
class CitygardeningDeviceManagement extends DeviceManagement {
    /**
     * Cards use live states, so the list only has to be loaded once.
     *
     * @param {any} context - Collects the cards
     */
    async loadDevices(context) {
        const { cfg, ready } = this.adapter;
        if (!ready) {
            return;
        }
        context.setTotalDevices(1 + cfg.pumps.length + cfg.zones.length);
        context.addDevice(this.barrelCard());
        cfg.zones.forEach(zone => context.addDevice(this.zoneCard(zone)));
        cfg.pumps.forEach(pump => context.addDevice(this.pumpCard(pump)));
    }

    /**
     * Buttons above the cards.
     *
     * @returns {any} Instance information
     */
    getInstanceInfo() {
        const { adapter } = this;
        const press = async id => {
            await adapter.onCommand(id, true);
            return { refresh: false };
        };
        return {
            apiVersion: 'v3',
            actions: [
                {
                    id: 'emergencyStop',
                    icon: 'stop',
                    title: text('Stop everything'),
                    description: text('Switches off all pumps'),
                    handler: () => press('control.emergencyStop'),
                },
                {
                    id: 'pause',
                    icon: 'pause',
                    title: text('Pause'),
                    description: text('Skips the rest of today, or tomorrow if nothing is left today'),
                    handler: () => press('control.pause'),
                },
                {
                    id: 'resume',
                    icon: 'play',
                    title: text('End pause'),
                    description: text('Ends the pause and the winter break'),
                    handler: () => press('control.resume'),
                },
            ],
        };
    }

    /**
     * Lines with live values on a card.
     *
     * @param {string} id - Device id
     * @param {{ id: string; label: any; unit?: string; yesNo?: boolean }[]} rows - States to show
     * @returns {any} Information for the card
     */
    lines(id, rows) {
        /** @type {Record<string, any>} */
        const items = {};
        rows.forEach((row, i) => {
            items[`line${i}`] = {
                type: 'state',
                oid: row.id,
                label: row.label,
                unit: row.unit,
                control: 'text',
                addColon: true,
                newLine: true,
                xs: 12,
                sm: 12,
                md: 12,
                lg: 12,
                xl: 12,
                ...(row.yesNo ? { trueText: text('yes'), falseText: text('no') } : {}),
            };
        });
        return { id, schema: { type: 'panel', items } };
    }

    /**
     * @returns {any} Card of the barrel
     */
    barrelCard() {
        const { adapter } = this;
        const { barrel, cfg, namespace } = adapter;
        const state = id => ({ stateId: `${namespace}.barrel.${id}` });
        const hasGeometry = ['distance', 'height'].includes(cfg.barrel.levelType);
        const actions = [];
        if (barrel.hasSensor) {
            actions.push({
                id: 'measure',
                icon: 'refresh',
                description: text('Measure the level now'),
                handler: async () => {
                    await adapter.onCommand('barrel.measureNow', true);
                    return { refresh: 'none' };
                },
            });
        } else {
            actions.push({
                id: 'refilled',
                icon: 'add',
                description: text('The barrel was filled'),
                confirmation: text('Is the barrel full now?'),
                handler: async () => {
                    await adapter.onCommand('barrel.refilled', true);
                    return { refresh: 'none' };
                },
            });
        }
        if (hasGeometry) {
            actions.push({
                id: 'calibrate',
                icon: 'edit',
                description: text('Measure the barrel'),
                handler: async (_id, context) => {
                    await this.calibrateBarrel(context);
                    return { refresh: 'none' };
                },
            });
        }
        if (cfg.refill.valveState) {
            actions.push({
                id: 'refill',
                icon: 'play',
                description: text('Refill from the water supply'),
                confirmation: text('Open the water supply?'),
                handler: async () => {
                    await adapter.onCommand('barrel.refillNow', true);
                    return { refresh: 'none' };
                },
            });
        }
        return {
            id: 'barrel',
            name: text('Rain barrel'),
            icon: ICONS.barrel,
            group: { key: 'barrel', name: text('Barrel') },
            status: barrel.hasSensor
                ? {
                      connection: { ...state('sensorOk'), mapping: { true: 'connected', false: 'disconnected' } },
                      warning: {
                          ...state('overflow'),
                          mapping: {
                              true: text('Barrel is about to overflow'),
                              false: false,
                          },
                      },
                  }
                : undefined,
            actions,
            customInfo: this.lines('barrel', [
                { id: 'barrel.percent', label: text('Level'), unit: '%' },
                { id: 'barrel.level', label: text('Water'), unit: 'L' },
                { id: 'barrel.capacity', label: text('Capacity'), unit: 'L' },
                { id: 'barrel.daysLeft', label: text('Lasts for'), unit: adapter.t('unitDays') },
                ...(cfg.rainFed
                    ? [
                          {
                              id: 'barrel.rainExpected',
                              label: text('Rain in 24 hours'),
                              unit: 'L',
                          },
                      ]
                    : []),
                { id: 'barrel.today', label: text('Consumption today'), unit: 'L' },
                { id: 'status.text', label: text('Status') },
            ]),
        };
    }

    /**
     * @param {any} pump - Pump
     * @returns {any} Card of the pump
     */
    pumpCard(pump) {
        const { adapter } = this;
        const id = `pumps.${pump.id}`;
        return {
            id,
            name: pump.name,
            icon: ICONS.pump,
            identifier: pump.switchState,
            group: { key: 'pumps', name: text('Pumps') },
            status: {
                warning: {
                    stateId: `${adapter.namespace}.${id}.fault`,
                    mapping: {
                        true: text('Fault, please check the pump'),
                        false: false,
                    },
                },
            },
            customInfo: this.lines(id, [
                { id: `${id}.running`, label: text('Running'), yesNo: true },
                { id: `${id}.flowRate`, label: text('Last flow'), unit: 'ml/min' },
            ]),
        };
    }

    /**
     * @param {any} zone - Zone
     * @returns {any} Card of the zone
     */
    zoneCard(zone) {
        const { adapter } = this;
        const id = `zones.${zone.id}`;
        const stateId = name => `${adapter.namespace}.${id}.${name}`;
        const send = (name, value) => async () => {
            await adapter.onCommand(`${id}.${name}`, value);
            return { refresh: 'none' };
        };
        return {
            id,
            name: zone.name,
            icon: ICONS.zone,
            group: { key: 'zones', name: text('Zones') },
            enabled: { stateId: stateId('enabled') },
            indicators: [
                {
                    id: 'running',
                    value: { stateId: stateId('running') },
                    icon: 'play',
                    colorOn: 'info',
                    tooltip: text('Is being watered'),
                },
            ],
            actions: [
                {
                    id: 'start',
                    icon: 'play',
                    description: text('Water with the calculated duration'),
                    handler: send('start', true),
                },
                {
                    id: 'stop',
                    icon: 'stop',
                    description: text('Stop'),
                    handler: send('stop', true),
                },
                {
                    id: 'flow',
                    icon: 'edit',
                    description: text('Measure the flow with a bucket'),
                    handler: async (_id, context) => {
                        await this.measureFlow(zone, context);
                        return { refresh: 'none' };
                    },
                },
                {
                    id: 'enable/disable',
                    description: text('Switch the automatic on or off'),
                    handler: async () => {
                        await adapter.onCommand(`${id}.enabled`, !adapter.zoneEnabled[zone.id]);
                        return { refresh: 'none' };
                    },
                },
            ],
            controls: [
                {
                    id: 'active',
                    type: 'switch',
                    stateId: stateId('active'),
                    label: text('Water now'),
                    handler: async (_id, _control, value) => {
                        await adapter.onCommand(`${id}.active`, value);
                        return { val: adapter.irrigator.isBusy(zone.id), ack: true };
                    },
                },
                {
                    id: 'manualDuration',
                    type: 'number',
                    stateId: stateId('manualDuration'),
                    label: text('Duration'),
                    min: 5,
                    max: Math.min(zone.maxSeconds, 600),
                    step: 5,
                    unit: 's',
                    handler: async (_id, _control, value) => {
                        await adapter.onCommand(`${id}.manualDuration`, value);
                        return { val: adapter.manualDuration[zone.id], ack: true };
                    },
                },
            ],
            customInfo: this.lines(id, [
                { id: `${id}.nextRun`, label: text('Next run') },
                { id: `${id}.lastRun`, label: text('Last run') },
                { id: `${id}.litersToday`, label: text('Consumption today'), unit: 'L' },
                { id: `${id}.flowRate`, label: text('Flow'), unit: 'ml/min' },
                ...(zone.control === 'combined'
                    ? [{ id: `${id}.demand`, label: text('Water demand'), unit: '%' }]
                    : []),
                ...(['calculated', 'sensor'].includes(zone.control)
                    ? [{ id: `${id}.soilMoisture`, label: text('Soil moisture'), unit: '%' }]
                    : []),
            ]),
        };
    }

    /**
     * Guides through measuring the flow with a bucket.
     *
     * @param {any} zone - Zone
     * @param {any} context - Dialogs
     */
    async measureFlow(zone, context) {
        const { adapter } = this;
        const { irrigator } = adapter;
        const seconds = Math.min(TEST_SECONDS, zone.maxSeconds);
        const confirmed = await context.showConfirmation(
            text('Put the hose into a bucket. The pump then runs for {seconds} seconds.', { seconds }),
        );
        if (!confirmed) {
            return;
        }
        if (!irrigator.idle || !irrigator.add(zone, seconds, 'test')) {
            await context.showMessage(text('The pump is busy, please try again later'));
            return;
        }
        const job = irrigator.active.find(j => j.zone?.id === zone.id);
        const progress = await context.openProgress(text('Pump is running'), { value: 0 });
        // the job counts down on its own, the limit only protects the dialog
        for (let waited = 0; waited < seconds + 20 && job && (job.running || job.ran === 0); waited++) {
            await adapter.sleep(1000);
            const left = Math.max(0, Math.round((job.endsAt - Date.now()) / 1000));
            await progress.update({ value: job.endsAt ? 100 - (left / seconds) * 100 : 0, label: formatSeconds(left) });
        }
        await progress.close();
        if (!job || job.ran < seconds - 2) {
            await context.showMessage(text('The pump stopped too early'));
            return;
        }
        const result = await context.showForm(
            {
                type: 'panel',
                items: {
                    liters: {
                        type: 'number',
                        label: text('Liters in the bucket'),
                        min: 0,
                        max: 1000,
                        step: 0.1,
                        xs: 12,
                        sm: 12,
                        md: 12,
                        lg: 12,
                        xl: 12,
                    },
                },
            },
            { title: zone.name, data: { liters: 0 } },
        );
        if (toNumber(result?.liters, 0) > 0) {
            await adapter.onCommand(`zones.${zone.id}.measuredLiters`, toNumber(result.liters));
        }
    }

    /**
     * Guides through measuring the barrel.
     *
     * @param {any} context - Dialogs
     */
    async calibrateBarrel(context) {
        const { adapter } = this;
        const confirmed = await context.showConfirmation(
            text('Empty the barrel first. Then pour in water step by step, for example 5 to 10 liters at a time.'),
        );
        if (!confirmed) {
            return;
        }
        const measure = async (action, value) => {
            const progress = await context.openProgress(text('Measuring'), { indeterminate: true });
            await adapter.onCommand(`barrel.calibration.${action}`, value);
            await progress.close();
        };
        await measure('start', true);
        for (;;) {
            const points = adapter.calibration?.points || [];
            if (!points.length) {
                await context.showMessage(text('The sensor does not deliver values'));
                await adapter.onCommand('barrel.calibration.cancel', true);
                return;
            }
            const { cm, l } = points[points.length - 1];
            const result = await context.showForm(
                {
                    type: 'panel',
                    items: {
                        info: {
                            type: 'staticText',
                            text: text(
                                'Measured so far: {l} L at {cm} cm. Pour in more water. Cancel ends the measurement, then you can save the points.',
                                { l, cm },
                            ),
                            xs: 12,
                            sm: 12,
                            md: 12,
                            lg: 12,
                            xl: 12,
                        },
                        liters: {
                            type: 'number',
                            label: text('Liters poured in now'),
                            min: 0,
                            max: 1000,
                            step: 0.1,
                            newLine: true,
                            xs: 12,
                            sm: 12,
                            md: 12,
                            lg: 12,
                            xl: 12,
                        },
                    },
                },
                { title: text('Measure the barrel'), data: { liters: 0 } },
            );
            const liters = toNumber(result?.liters, 0);
            if (!liters) {
                break;
            }
            await measure('addLiters', liters);
        }
        const count = adapter.calibration?.points.length || 0;
        const save = count > 1 && (await context.showConfirmation(text('Save {count} points?', { count })));
        await adapter.onCommand(`barrel.calibration.${save ? 'save' : 'cancel'}`, true);
    }
}

module.exports = { CitygardeningDeviceManagement };
