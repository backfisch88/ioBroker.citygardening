/**
 * What the adapter writes into `status.summary`, and small helpers for the views.
 */
export interface ZoneInfo {
    id: string;
    name: string;
    running: boolean;
    waiting: boolean;
    remaining: number;
    today: number;
    moisture: number | null;
    next: string;
    automatic: boolean;
    fault: boolean;
    lastRun: string;
    lastResult: string;
}

export interface Summary {
    status: string;
    automatic: boolean;
    paused: boolean;
    winterBreak: boolean;
    low: boolean;
    overflow: boolean;
    sensorOk: boolean;
    raining: boolean;
    refilling: boolean;
    frost: boolean;
    liters: number | null;
    percent: number | null;
    daysLeft: number | null;
    rainExpected: number;
    today: number;
    next: string;
    zones: ZoneInfo[];
}

export type Translate = (word: string) => string;

export const COLORS = {
    water: '#2f8fd6',
    green: '#3a9d4e',
    warn: '#e08a00',
    error: '#d64545',
};

export function parseSummary(value: unknown): Summary | null {
    try {
        const data = typeof value === 'string' ? JSON.parse(value) : null;
        return data && Array.isArray(data.zones) ? (data as Summary) : null;
    } catch {
        return null;
    }
}

export function formatDuration(seconds: number): string {
    const s = Math.max(0, Math.round(seconds));
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export function formatNumber(value: number, isFloatComma?: boolean): string {
    return isFloatComma ? String(value).replace('.', ',') : String(value);
}

/** "2027-01-01 16:03" becomes "today 16:03" */
export function formatStart(text: string, t: Translate, isFloatComma?: boolean): string {
    const match = /^(\d{4})-(\d\d)-(\d\d)(.*)$/.exec(text || '');
    if (!match) {
        return text || '–';
    }
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const day = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
    const distance = Math.round((day.getTime() - today.getTime()) / 86400000);
    if (distance === 0) {
        return t('today') + match[4];
    }
    if (distance === 1) {
        return t('tomorrow') + match[4];
    }
    return (isFloatComma ? `${match[3]}.${match[2]}.` : `${match[2]}/${match[3]}`) + match[4];
}

export function zoneState(zone: ZoneInfo, data: Summary, t: Translate): { text: string; color?: string } {
    if (zone.running) {
        return { text: `${t('Watering')} ${formatDuration(zone.remaining)}`, color: COLORS.water };
    }
    if (zone.waiting) {
        return { text: t('Waiting'), color: COLORS.water };
    }
    if (zone.fault) {
        return { text: t('Pump fault'), color: COLORS.error };
    }
    if (data.winterBreak) {
        return { text: t('Winter break') };
    }
    if (!data.automatic || !zone.automatic) {
        return { text: t('Automatic off') };
    }
    if (data.paused) {
        return { text: t('Paused') };
    }
    return { text: t('Ready'), color: COLORS.green };
}

/** Warnings and notes of the barrel, the most important first */
export function barrelNotes(data: Summary, t: Translate): { text: string; color?: string }[] {
    const notes: [boolean, string, string?][] = [
        [!data.sensorOk, 'Sensor fault', COLORS.error],
        [data.overflow, 'Overflow', COLORS.error],
        [data.low, 'Low', COLORS.warn],
        [data.frost, 'Frost', COLORS.warn],
        [data.refilling, 'Refilling', COLORS.water],
        [data.raining, 'Raining', COLORS.water],
        [data.winterBreak, 'Winter break'],
        [data.paused, 'Paused'],
    ];
    return notes.filter(note => note[0]).map(([, word, color]) => ({ text: t(word), color }));
}
