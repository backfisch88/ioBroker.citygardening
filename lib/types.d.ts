import type { FlowLearner } from './flowLearner';

/** What the level sensor reports and how the barrel looks like. All lengths in cm. */
export interface BarrelConfig {
    levelType: 'none' | 'distance' | 'height' | 'percent' | 'liters';
    shape: 'cylinder' | 'box' | 'table';
    diameterBottom: number;
    /** Diameter at the height `barrelHeight` */
    diameterTop: number;
    barrelHeight: number;
    length: number;
    width: number;
    /** Calibration points, sorted by height */
    table: { cm: number; l: number }[];
    sensorToBottom: number;
    /** Added to the water height, e.g. for a float plate */
    sensorOffset: number;
    distanceFull: number;
    /** Sensor distance at which the pump would draw air */
    distanceEmpty: number;
    heightFull: number;
    /** Water height at which the pump would draw air */
    heightEmpty: number;
    /** Usable liters, for all types without geometry */
    capacity: number;
}

export interface ScheduleRow {
    /** Stable key, used to remember the last start */
    key: string;
    name: string;
    zones: string[];
    type: 'time' | 'sunrise' | 'sunset';
    /** HH:mm for the type time */
    time: string;
    /** Minutes relative to the sun event */
    offset: number;
    notBefore: string;
    notAfter: string;
    /** 1 (Monday) to 7 and "holiday", empty for every day */
    days: string[];
    everyDays: number;
    /** Only if the day gets at least this warm */
    minTemperature: number | null;
    factor: number;
    /** Fixed runtime, 0 for the calculated one */
    fixedSeconds: number;
    /** Switched off after the next start */
    once?: boolean;
}

export interface Location {
    latitude: number;
    longitude: number;
}

export interface SeasonState {
    winterBreak: boolean;
    /** Day on which the user has ended the break */
    endedOn: string;
    /** The user has ended the break within the period, do not start it again this winter */
    skipPeriod: boolean;
    springHint: boolean;
}

/** Part of the sky in which the sun reaches a zone, in degrees. Azimuth clockwise from north. */
export interface SunWindow {
    from: number;
    to: number;
    minAltitude: number;
    maxAltitude: number;
    /** Share of the light that passes the roof above `maxAltitude`, 0 to 1 */
    roofLight: number;
}

export interface FlowResult {
    result: 'learned' | 'outlier' | 'ignored';
    anomaly: 'leak' | 'clog' | null;
    mlPerMin: number;
    /** Expected liters */
    expected: number;
}

export interface DurationInput {
    zone: any;
    /** Limit of the pump */
    maxSeconds: number;
    /** Flow of the zone in ml/min */
    flow: number;
    weatherFactor: number;
    /** Maximum temperature of the day */
    maxTemperature: number | null;
    /** Longer runtime on very hot days, on by default */
    heatBoost?: boolean;
    /** Share of the demand of fully grown plants */
    growth?: number;
    /** 1 or less during vacation or if the water is divided */
    vacationFactor: number;
    /** Measured or calculated soil moisture in % */
    moisture: number | null;
    /** Only for the combined mode: water demand in normal days */
    demand?: number;
    /** Only for the combined mode: basic durations per normal day */
    runsPerDay?: number;
    rowFactor?: number;
    fixedSeconds?: number;
    /** Manual start: water even if the soil is moist */
    force?: boolean;
}

export interface Job {
    /** Zone settings, or null for a pump switched on by hand without a matching zone */
    zone:
        | (Record<string, any> & {
              id: string;
              learner: FlowLearner;
          })
        | null;
    pump: any;
    source: string;
    /** Seconds left */
    seconds: number;
    /** Seconds of the whole job */
    total: number;
    /** Earliest start in ms */
    notBefore: number;
    /** Reason to stop */
    cancel: string | null;
    /** The pump is on */
    running: boolean;
    /** The consumption cannot be measured */
    disturbed: boolean;
    /** Planned end of the current part in ms */
    endsAt: number;
    /** The pump was switched on from outside */
    alreadyOn: boolean;
    /** Has already waited for a refill */
    waitedForWater: boolean;
    /** Liters delivered so far */
    delivered: number;
    /** Seconds delivered so far */
    ran: number;
}

/** Connection of the irrigator to the outside, replaced by a simulation in the tests. */
export interface IrrigatorIo {
    now: () => number;
    /** Never resolves after the adapter was stopped */
    sleep: (ms: number) => Promise<void>;
    setPump: (pump: any, on: boolean) => Promise<void>;
    setValve: (zone: any, on: boolean) => Promise<void>;
    setRefill: (on: boolean) => Promise<void>;
    isPumpOn: (pump: any) => boolean;
    power: (pump: any) => { value: number; ts: number } | null;
    /** The filling contact is open */
    fillingByHand: () => boolean;
    /** Rain is running into the barrel */
    raining: () => boolean;
    emit: (event: string, data: any) => void;
}

export type ObjectDefinition = [id: string, type: ioBroker.ObjectType, common: any];
