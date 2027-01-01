'use strict';

const { dayKey } = require('./util');

const SERVICE = 'https://api.open-meteo.com/v1/forecast';
const HOUR = 3600000;
/** The forecast is still good enough if the service cannot be reached for a while */
const MAX_AGE_MS = 24 * HOUR;
const RAIN_PER_HOUR = 0.1;

const HOURLY = {
    temperature: 'temperature_2m',
    humidity: 'relative_humidity_2m',
    wind: 'wind_speed_10m',
    radiation: 'shortwave_radiation',
    rain: 'precipitation',
};

/**
 * Address of the forecast. The location is rounded to about 1 km.
 *
 * @param {import('./types').Location} location - Location
 * @returns {string} URL
 */
function forecastUrl({ latitude, longitude }) {
    const query = new URLSearchParams({
        latitude: latitude.toFixed(2),
        longitude: longitude.toFixed(2),
        hourly: Object.values(HOURLY).join(','),
        daily: 'temperature_2m_max,precipitation_sum',
        wind_speed_unit: 'ms',
        timeformat: 'unixtime',
        timezone: 'auto',
        past_days: '1',
        forecast_days: '8',
    });
    return `${SERVICE}?${query.toString()}`;
}

/** Weather of Open-Meteo, used for everything the user has no own sensor for. */
class OnlineWeather {
    /** Starts without any values. */
    constructor() {
        /** @type {{ ts: number; temperature: number; humidity: number; wind: number; radiation: number; rain: number }[]} */
        this.hours = [];
        /** @type {{ date: string; max: number | null; rain: number | null }[]} */
        this.days = [];
        this.fetchedAt = 0;
    }

    /**
     * Takes over an answer of the service.
     *
     * @param {any} json - Answer
     * @param {number} now - Current time in ms
     */
    set(json, now) {
        const { hourly, daily } = json || {};
        if (!Array.isArray(hourly?.time) || !Array.isArray(daily?.time)) {
            throw new Error(json?.reason || 'unexpected answer');
        }
        const number = value => (typeof value === 'number' && Number.isFinite(value) ? value : null);
        this.hours = hourly.time.map((time, i) => {
            const hour = { ts: time * 1000 };
            for (const [name, source] of Object.entries(HOURLY)) {
                hour[name] = number(hourly[source]?.[i]);
            }
            return hour;
        });
        // noon is on the right day, also if the clock is changed in between
        const noon = (json.utc_offset_seconds || 0) + 12 * 3600;
        this.days = daily.time.map((time, i) => ({
            date: new Date((time + noon) * 1000).toISOString().substring(0, 10),
            max: number(daily.temperature_2m_max?.[i]),
            rain: number(daily.precipitation_sum?.[i]),
        }));
        this.fetchedAt = now;
    }

    /**
     * @param {number} now - Current time in ms
     * @returns {boolean} True if the forecast can be used
     */
    isFresh(now) {
        return this.fetchedAt > 0 && now - this.fetchedAt < MAX_AGE_MS;
    }

    /**
     * Value at a point in time. Radiation and rain belong to the hour before their time stamp.
     *
     * @param {string} name - Value
     * @param {number} ts - Time in ms
     * @returns {number | null} Value
     */
    at(name, ts) {
        const isSum = name === 'radiation' || name === 'rain';
        const hour = this.hours.find(h => (isSum ? h.ts >= ts : h.ts + HOUR / 2 >= ts));
        return hour && Math.abs(hour.ts - ts) <= HOUR ? hour[name] : null;
    }

    /**
     * @param {number} from - Start in ms
     * @param {number} to - End in ms
     * @returns {number} Rain in mm
     */
    rainBetween(from, to) {
        return this.hours.reduce((sum, hour) => {
            const overlap = Math.min(to, hour.ts) - Math.max(from, hour.ts - HOUR);
            return overlap > 0 ? sum + ((hour.rain ?? 0) * overlap) / HOUR : sum;
        }, 0);
    }

    /**
     * @param {number} from - Start in ms
     * @param {number} to - End in ms
     * @returns {number | null} Lowest temperature
     */
    minBetween(from, to) {
        const values = this.hours.filter(h => h.ts >= from && h.ts <= to && h.temperature !== null);
        return values.length ? Math.min(...values.map(h => h.temperature)) : null;
    }

    /**
     * @param {number} now - Current time in ms
     * @returns {boolean} True if it is raining right now
     */
    isRaining(now) {
        return this.isFresh(now) && (this.at('rain', now) ?? 0) >= RAIN_PER_HOUR;
    }

    /**
     * Value with the same name as the own states in the settings.
     *
     * @param {string} name - Name
     * @param {number} now - Current time in ms
     * @returns {number | null} Value, wind in m/s and brightness in W/m²
     */
    value(name, now) {
        if (!this.isFresh(now)) {
            return null;
        }
        const date = new Date(now);
        const next = new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1);
        const day = key => this.days.find(d => d.date === key);
        switch (name) {
            case 'temperature':
            case 'humidity':
            case 'wind':
                return this.at(name, now);
            case 'brightness':
                return this.at('radiation', now);
            case 'temperatureMax':
                return day(dayKey(date))?.max ?? null;
            case 'temperatureMaxTomorrow':
                return day(dayKey(next))?.max ?? null;
            case 'temperatureMin':
                return this.minBetween(now, now + 24 * HOUR);
            case 'humidityTomorrow': {
                // the same time of day as a typical daytime reading
                const values = this.hours
                    .filter(h => h.ts >= next.getTime() + 10 * HOUR && h.ts <= next.getTime() + 18 * HOUR)
                    .map(h => h.humidity)
                    .filter(h => h !== null);
                return values.length ? values.reduce((a, b) => a + b, 0) / values.length : null;
            }
            case 'rainToday':
                return day(dayKey(date))?.rain ?? null;
            case 'rainTomorrow':
                return day(dayKey(next))?.rain ?? null;
            default:
                return null;
        }
    }
}

module.exports = { OnlineWeather, forecastUrl };
