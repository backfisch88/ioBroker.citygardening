'use strict';

const names = (en, de) => ({ en, de });
const value = (en, de, type, role, extra = {}) => ({
    name: names(en, de),
    type,
    role,
    read: true,
    write: false,
    ...extra,
});
const button = (en, de) => ({
    name: names(en, de),
    type: 'boolean',
    role: 'button',
    read: false,
    write: true,
    def: false,
});
const toggle = (en, de, def) => ({
    name: names(en, de),
    type: 'boolean',
    role: 'switch.enable',
    read: true,
    write: true,
    def,
});

/**
 * Objects that exist in every instance.
 *
 * @param {any} config - Normalized settings
 * @returns {import('./types').ObjectDefinition[]} Object definitions
 */
function commonObjects(config) {
    const hasSensor = config.barrel.levelType !== 'none';
    const hasGeometry = ['distance', 'height'].includes(config.barrel.levelType);
    /** @type {import('./types').ObjectDefinition[]} */
    const objects = [
        ['control', 'channel', { name: names('Control', 'Steuerung') }],
        ['control.automatic', 'state', toggle('Automatic watering', 'Automatik', true)],
        [
            'control.pause',
            'state',
            button(
                'Pause today, or tomorrow if nothing is left today',
                'Heute pausieren, oder morgen, wenn heute nichts mehr ansteht',
            ),
        ],
        ['control.pauseToday', 'state', button('Pause for the rest of the day', 'Pause für den Rest des Tages')],
        ['control.pauseTomorrow', 'state', button('Pause tomorrow', 'Morgen pausieren')],
        ['control.pauseFrom', 'state', value('Pause starts', 'Pause ab', 'string', 'text', { def: '' })],
        [
            'control.pauseUntil',
            'state',
            value('Pause until (YYYY-MM-DD HH:mm)', 'Pause bis (JJJJ-MM-TT HH:mm)', 'string', 'text', {
                write: true,
                def: '',
            }),
        ],
        ['control.resume', 'state', button('End the pause and the winter break', 'Pause und Winterpause beenden')],
        ['control.vacation', 'state', toggle('Vacation mode', 'Urlaubsmodus', false)],
        [
            'control.vacationUntil',
            'state',
            value('Vacation until (YYYY-MM-DD)', 'Urlaub bis (JJJJ-MM-TT)', 'string', 'text', { write: true, def: '' }),
        ],
        ['control.emergencyStop', 'state', button('Stop everything', 'Alles stoppen')],
        ['control.schedule', 'state', value('Start times', 'Startzeiten', 'string', 'json', { write: true })],

        ['status', 'channel', { name: names('Status', 'Status') }],
        [
            'status.summary',
            'state',
            value('Data for the widget', 'Daten für das Widget', 'string', 'json', { def: '{}' }),
        ],
        ['status.text', 'state', value('Status', 'Status', 'string', 'text')],
        ['status.active', 'state', value('Watering is running', 'Bewässerung läuft', 'boolean', 'indicator.working')],
        ['status.paused', 'state', value('Automatic is paused', 'Automatik pausiert', 'boolean', 'indicator')],
        ['status.winterBreak', 'state', value('Winter break', 'Winterpause', 'boolean', 'indicator')],
        ['status.queue', 'state', value('Waiting zones', 'Wartende Zonen', 'string', 'json', { def: '[]' })],
        ['status.nextRun', 'state', value('Next watering', 'Nächste Bewässerung', 'string', 'text')],
        [
            'status.preview',
            'state',
            value('Starts in the next 24 hours', 'Starts in den nächsten 24 Stunden', 'string', 'text'),
        ],
        ['status.lastDecision', 'state', value('Last decision', 'Letzte Entscheidung', 'string', 'text')],
        ['status.lastMessage', 'state', value('Last message', 'Letzte Meldung', 'string', 'text')],
        ['status.history', 'state', value('Consumption per day', 'Verbrauch pro Tag', 'string', 'json', { def: '[]' })],

        ['barrel', 'channel', { name: names('Rain barrel', 'Regenfass') }],
        [
            'barrel.level',
            'state',
            value('Usable water', 'Nutzbares Wasser', 'number', 'level.fill', { unit: 'l', write: true }),
        ],
        [
            'barrel.percent',
            'state',
            value('Fill level', 'Füllstand', 'number', 'value.fill', { unit: '%', min: 0, max: 100 }),
        ],
        ['barrel.low', 'state', value('Water is running low', 'Wasser wird knapp', 'boolean', 'indicator.lowbat')],
        ['barrel.capacity', 'state', value('Usable capacity', 'Nutzbarer Inhalt', 'number', 'value', { unit: 'l' })],
        ['barrel.daysLeft', 'state', value('Water lasts for', 'Wasser reicht noch', 'number', 'value', { unit: 'd' })],
        ['barrel.lastsUntil', 'state', value('Water lasts until', 'Wasser reicht bis', 'string', 'text')],
        ['barrel.refilled', 'state', button('The barrel was filled', 'Fass wurde aufgefüllt')],
        ['barrel.today', 'state', value('Consumption today', 'Verbrauch heute', 'number', 'value', { unit: 'l' })],
        [
            'barrel.yesterday',
            'state',
            value('Consumption yesterday', 'Verbrauch gestern', 'number', 'value', { unit: 'l' }),
        ],
        [
            'barrel.average',
            'state',
            value('Average of 7 days', 'Durchschnitt 7 Tage', 'number', 'value', { unit: 'l' }),
        ],
        [
            'barrel.tomorrow',
            'state',
            value('Expected consumption tomorrow', 'Erwarteter Verbrauch morgen', 'number', 'value', { unit: 'l' }),
        ],

        ['weather', 'channel', { name: names('Weather', 'Wetter') }],
        [
            'weather.temperature',
            'state',
            value('Effective temperature', 'Effektive Temperatur', 'number', 'value.temperature', { unit: '°C' }),
        ],
        [
            'weather.minTemperature',
            'state',
            value(
                'Lowest temperature in 24 hours',
                'Tiefsttemperatur in 24 Stunden',
                'number',
                'value.temperature.min.forecast.0',
                { unit: '°C' },
            ),
        ],
        [
            'weather.rainForecast',
            'state',
            value(
                'Expected rain in 24 hours',
                'Erwarteter Regen in 24 Stunden',
                'number',
                'value.precipitation.forecast.0',
                {
                    unit: 'mm',
                },
            ),
        ],
        ['weather.factor', 'state', value('Watering factor', 'Gießfaktor', 'number', 'value')],
        [
            'weather.evaporation',
            'state',
            value('Evaporation in 24 hours', 'Verdunstung in 24 Stunden', 'number', 'value', { unit: 'mm' }),
        ],

        ['statistics', 'channel', { name: names('Statistics', 'Statistik') }],
        [
            'statistics.last7Days',
            'state',
            value('Consumption in 7 days', 'Verbrauch in 7 Tagen', 'number', 'value', { unit: 'l' }),
        ],
        [
            'statistics.last30Days',
            'state',
            value('Consumption in 30 days', 'Verbrauch in 30 Tagen', 'number', 'value', { unit: 'l' }),
        ],
        [
            'statistics.average7',
            'state',
            value('Average of 7 days', 'Durchschnitt 7 Tage', 'number', 'value', { unit: 'l' }),
        ],
        [
            'statistics.average30',
            'state',
            value('Average of 30 days', 'Durchschnitt 30 Tage', 'number', 'value', { unit: 'l' }),
        ],
        [
            'statistics.trend',
            'state',
            value('Trend against the 3 days before', 'Trend gegenüber den 3 Tagen davor', 'number', 'value', {
                unit: 'l',
            }),
        ],
        ['statistics.trendText', 'state', value('Trend', 'Trend', 'string', 'text')],
        ['statistics.runs', 'state', value('Last runs', 'Letzte Läufe', 'string', 'json', { def: '[]' })],
        ['pumps', 'folder', { name: names('Pumps', 'Pumpen') }],
        ['zones', 'folder', { name: names('Zones', 'Zonen') }],
        ['info', 'channel', { name: names('Information', 'Informationen') }],
        ['info.data', 'state', value('Internal data', 'Interne Daten', 'string', 'json', { expert: true, def: '{}' })],
    ];
    if (hasSensor) {
        objects.push(
            [
                'barrel.sensorValue',
                'state',
                value('Filtered sensor value', 'Gefilterter Sensorwert', 'number', 'value'),
            ],
            [
                'barrel.sensorOk',
                'state',
                value('Level sensor works', 'Füllstandssensor in Ordnung', 'boolean', 'indicator'),
            ],
            ['barrel.ignoreSensor', 'state', toggle('Ignore the level sensor', 'Füllstandssensor ignorieren', false)],
            ['barrel.measureNow', 'state', button('Measure now', 'Jetzt messen')],
            ['barrel.overflow', 'state', value('Overflow warning', 'Überlaufwarnung', 'boolean', 'indicator.alarm')],
        );
    }
    if (config.rainFed) {
        objects.push(
            [
                'barrel.raining',
                'state',
                value('Rain fills the barrel', 'Regen füllt das Fass', 'boolean', 'sensor.rain'),
            ],
            [
                'barrel.rainYield',
                'state',
                value('Learned water per mm of rain', 'Gelerntes Wasser je mm Regen', 'number', 'level', {
                    unit: 'l/mm',
                    write: true,
                    min: 0,
                }),
            ],
            [
                'barrel.rainExpected',
                'state',
                value(
                    'Expected water from rain in 24 hours',
                    'Erwartetes Regenwasser in 24 Stunden',
                    'number',
                    'value',
                    {
                        unit: 'l',
                    },
                ),
            ],
        );
    }
    if (config.division) {
        objects.push([
            'barrel.divided',
            'state',
            value('The water is divided', 'Das Wasser wird eingeteilt', 'boolean', 'indicator'),
        ]);
    }
    if (config.weather.online) {
        objects.push([
            'weather.online',
            'state',
            value(
                'Weather from the internet available',
                'Wetter aus dem Internet verfügbar',
                'boolean',
                'indicator.reachable',
            ),
        ]);
    }
    if (config.refill.valveState) {
        objects.push(
            ['barrel.refillActive', 'state', value('Refilling', 'Wird nachgefüllt', 'boolean', 'indicator.working')],
            ['barrel.refillLocked', 'state', toggle('Refilling is locked', 'Nachfüllen gesperrt', false)],
            ['barrel.refillNow', 'state', button('Refill now', 'Jetzt nachfüllen')],
        );
    }
    if (hasGeometry) {
        objects.push(
            ['barrel.waterHeight', 'state', value('Water height', 'Wasserhöhe', 'number', 'value', { unit: 'cm' })],
            ['barrel.calibration', 'channel', { name: names('Calibration', 'Kalibrierung') }],
            ['barrel.calibration.start', 'state', button('Start calibration', 'Kalibrierung starten')],
            [
                'barrel.calibration.addLiters',
                'state',
                value('Amount poured in', 'Eingefüllte Menge', 'number', 'level', { unit: 'l', write: true, min: 0 }),
            ],
            ['barrel.calibration.save', 'state', button('Save calibration', 'Kalibrierung speichern')],
            ['barrel.calibration.cancel', 'state', button('Cancel calibration', 'Kalibrierung abbrechen')],
            ['barrel.calibration.status', 'state', value('Status', 'Status', 'string', 'text')],
            ['barrel.calibration.points', 'state', value('Points', 'Punkte', 'string', 'json', { def: '[]' })],
        );
    }
    return objects;
}

/**
 * Objects of one pump.
 *
 * @param {any} pump - Pump settings
 * @returns {import('./types').ObjectDefinition[]} Object definitions
 */
function pumpObjects(pump) {
    const id = `pumps.${pump.id}`;
    return [
        [id, 'channel', { name: pump.name }],
        [`${id}.running`, 'state', value('Pump is running', 'Pumpe läuft', 'boolean', 'indicator.working')],
        [`${id}.flowRate`, 'state', value('Flow', 'Durchfluss', 'number', 'value', { unit: 'ml/min' })],
        [`${id}.fault`, 'state', value('Fault', 'Störung', 'boolean', 'indicator.maintenance.alarm', { def: false })],
    ];
}

/**
 * Objects of one zone.
 *
 * @param {any} zone - Zone settings
 * @param {boolean} [isDivided] - The water may be divided
 * @returns {import('./types').ObjectDefinition[]} Object definitions
 */
function zoneObjects(zone, isDivided = false) {
    const id = `zones.${zone.id}`;
    /** @type {import('./types').ObjectDefinition[]} */
    const objects = [
        [id, 'channel', { name: zone.name }],
        [`${id}.enabled`, 'state', toggle('Automatic for this zone', 'Automatik für diese Zone', true)],
        [`${id}.start`, 'state', button('Start with the calculated duration', 'Mit berechneter Dauer starten')],
        [`${id}.stop`, 'state', button('Stop', 'Stoppen')],
        [
            `${id}.active`,
            'state',
            // The only plain switch of the zone: the devices tab shows it as the socket that waters
            { ...toggle('Run with the manual duration', 'Mit manueller Dauer gießen', false), role: 'switch' },
        ],
        [
            `${id}.manualDuration`,
            'state',
            value('Manual duration', 'Manuelle Dauer', 'number', 'level.timer', {
                unit: 's',
                write: true,
                min: 5,
                def: 60,
            }),
        ],
        [`${id}.running`, 'state', value('Is being watered', 'Wird gegossen', 'boolean', 'indicator.working')],
        [`${id}.remaining`, 'state', value('Time left', 'Restzeit', 'number', 'value.timer', { unit: 's' })],
        [`${id}.duration`, 'state', value('Calculated duration', 'Berechnete Dauer', 'number', 'value', { unit: 's' })],
        [`${id}.nextRun`, 'state', value('Next run', 'Nächster Lauf', 'string', 'text')],
        [`${id}.lastRun`, 'state', value('Last run', 'Letzter Lauf', 'string', 'text')],
        [`${id}.lastResult`, 'state', value('Last decision', 'Letzte Entscheidung', 'string', 'text')],
        [`${id}.litersToday`, 'state', value('Consumption today', 'Verbrauch heute', 'number', 'value', { unit: 'l' })],
        [
            `${id}.litersWeek`,
            'state',
            value('Consumption in 7 days', 'Verbrauch in 7 Tagen', 'number', 'value', { unit: 'l' }),
        ],
        [`${id}.runtimeToday`, 'state', value('Runtime today', 'Laufzeit heute', 'number', 'value', { unit: 's' })],
        [
            `${id}.inSun`,
            'state',
            value('The sun can reach the zone now', 'Die Sonne kann die Zone jetzt erreichen', 'boolean', 'indicator'),
        ],
        [`${id}.flowRate`, 'state', value('Flow', 'Durchfluss', 'number', 'value', { unit: 'ml/min' })],
        [
            `${id}.flowCorrection`,
            'state',
            value('Correction of the flow', 'Korrektur des Durchflusses', 'number', 'level', {
                unit: 'ml/min',
                write: true,
                def: 0,
            }),
        ],
        [
            `${id}.lastMeasurement`,
            'state',
            value('Last flow measurement', 'Letzte Durchflussmessung', 'string', 'text'),
        ],
        [
            `${id}.baseDuration`,
            'state',
            value('Basic duration', 'Grunddauer', 'number', 'level.timer', { unit: 's', write: true, min: 5 }),
        ],
        [`${id}.testRun`, 'state', button('Run 60 seconds to measure the flow', '60 Sekunden laufen zum Ausmessen')],
        [
            `${id}.measuredLiters`,
            'state',
            value('Liters collected in the test run', 'Aufgefangene Liter im Testlauf', 'number', 'level', {
                unit: 'l',
                write: true,
                min: 0,
            }),
        ],
        [`${id}.resetFlow`, 'state', button('Forget the learned flow', 'Gelernten Durchfluss löschen')],
    ];
    if (isDivided) {
        objects.push([
            `${id}.share`,
            'state',
            value('Share of the normal amount', 'Anteil der normalen Menge', 'number', 'value', { unit: '%' }),
        ]);
    }
    if (zone.growth !== 'none') {
        objects.push([
            `${id}.growth`,
            'state',
            value('Demand for the season', 'Bedarf nach Jahreszeit', 'number', 'value', { unit: '%' }),
        ]);
    }
    if (zone.control === 'calculated' || zone.control === 'combined') {
        objects.push([
            `${id}.evaporation`,
            'state',
            value('Evaporation in 24 hours', 'Verdunstung in 24 Stunden', 'number', 'value', { unit: 'mm' }),
        ]);
    }
    if (zone.control === 'combined') {
        objects.push([
            `${id}.demand`,
            'state',
            value(
                'Water demand, 100 % is a normal summer day',
                'Wasserbedarf, 100 % ist ein normaler Sommertag',
                'number',
                'state',
                {
                    unit: '%',
                    min: 0,
                    max: 300,
                    write: true,
                },
            ),
        ]);
    }
    if (zone.control === 'calculated' || zone.control === 'sensor') {
        objects.push([
            `${id}.soilMoisture`,
            'state',
            value(
                'Soil moisture',
                'Bodenfeuchte',
                'number',
                zone.control === 'calculated' ? 'level.humidity' : 'value.humidity',
                {
                    unit: '%',
                    min: 0,
                    max: 100,
                    write: zone.control === 'calculated',
                },
            ),
        ]);
    }
    return objects;
}

module.exports = { commonObjects, pumpObjects, zoneObjects };
