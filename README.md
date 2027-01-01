![Logo](admin/citygardening.png)

# ioBroker.citygardening

[![NPM version](https://img.shields.io/npm/v/iobroker.citygardening.svg)](https://www.npmjs.com/package/iobroker.citygardening)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)

Waters balcony and garden from a rain barrel, with one or more pumps.

I built this adapter for my own balcony, where I have a rain barrel, two small pumps on smart plugs and an ultrasonic sensor for the level. It works with every switch, sensor and weather adapter that has states in ioBroker.

**Deutsch:** [README.de.md](README.de.md)  
**Guide:** [English](docs/en/tutorial.md) · [Deutsch](docs/de/tutorial.md)

## Features

- Any number of pumps and zones, with or without valves
- Level in liters from distance, water height, percent or liters. Without a sensor the consumption is calculated
- Amount of water by weather, evaporation, calculated soil moisture or a soil moisture sensor
- Starts by time, sunrise or sunset, also on certain days only
- Weather from your own sensors or from the internet
- Measures the flow of every zone and warns about leaks and clogged drippers
- Learns how much water the rain brings and divides it if it runs short
- Tells how many days the water will last
- Vacation mode, frost protection and winter break
- Refill from the water supply if you have a valve for it
- Cards in the device manager, a widget for vis and vis-2, messages via Telegram, Pushover, email and others

## Requirements

- Node.js 22 or newer
- js-controller 6.0.11 or newer
- admin 7.6.20 or newer

## Installation

Install via ioBroker Admin UI.

## Getting started

1. **Barrel:** select the level sensor and enter the distances of the full and the empty barrel.
2. **Pumps:** select the switch of every pump, and its power reading if there is one.
3. **Zones:** create a zone for everything that is watered together and select its pump.
4. **Start times:** create at least one. Without a start time the adapter does not water on its own.
5. **Weather:** enter what you have. The rest can stay empty.

Save, then start each zone once by hand and watch it. The [guide](docs/en/tutorial.md) explains everything in detail.

## Safety

- Every pump has a maximum runtime, also if you switch it on by hand.
- With a power reading the adapter stops pumps that draw no power. If a pump keeps running after the switch-off command, it repeats the command and sends a message.
- After a restart, running pumps are switched off.
- **If ioBroker or the network is down, the adapter cannot switch off a pump anymore.** Set a limit in the plug as well, for Tasmota for example with `PulseTime`.
- Refill from the water supply only with a free outlet above the barrel, so that no barrel water gets into the drinking water. A separate leak protection is still a good idea.

## Important states

| State | Meaning |
| --- | --- |
| `control.automatic` | Automatic on or off |
| `control.pause` | Pauses today, or tomorrow if nothing is left today |
| `control.pauseToday`, `control.pauseTomorrow`, `control.pauseUntil` | Pause for today, tomorrow or until a date |
| `control.resume` | Ends the pause and the winter break |
| `control.vacation`, `control.vacationUntil` | Vacation mode, checks whether the water lasts |
| `control.emergencyStop` | Stops everything |
| `control.schedule` | Start times as JSON, can be changed by a visualization. The instance restarts afterwards |
| `barrel.level`, `barrel.percent`, `barrel.daysLeft` | Water in the barrel |
| `barrel.raining` | It is raining |
| `barrel.rainYield`, `barrel.rainExpected` | Learned liters per mm of rain, water expected within 24 hours |
| `barrel.divided`, `zones.<name>.share` | The water is divided, share of the normal amount |
| `barrel.ignoreSensor` | Keeps watering with a broken level sensor |
| `zones.<name>.start`, `zones.<name>.stop` | Water with the calculated duration, stop |
| `zones.<name>.active`, `zones.<name>.manualDuration` | Water with your own duration |
| `zones.<name>.nextRun`, `zones.<name>.lastResult` | Next start, reason of the last decision |
| `zones.<name>.baseDuration`, `zones.<name>.flowCorrection` | Basic duration and flow correction without opening the settings |
| `status.preview` | Starts of the next 24 hours and whether they will run |
| `status.summary` | Everything for the widget as JSON |
| `statistics.*` | 7 and 30 days, trend, last 80 runs |

For the valve type of the HomeKit adapters use `zones.<name>.active`, `running`, `manualDuration` and `remaining`.

## Changelog

<!--
    Placeholder for the next version (at the beginning of the line):
    ### **WORK IN PROGRESS**
-->

### 0.2.1 (2027-01-01)

- (backfisch88) Fixed: version list, order in the tutorial

### 0.2.0 (2027-01-01)

- (backfisch88) New: weather from the internet (Open-Meteo)
- (backfisch88) New: learns how much water the rain brings
- (backfisch88) New: divides the water if it runs short
- (backfisch88) New: frost protection, demand over the season

### 0.1.4 (2027-01-01)

- (backfisch88) New: barrel filled by rain, state "it is raining"

### 0.1.3 (2027-01-01)

- (backfisch88) New: combined mode, basic duration and evaporation
- (backfisch88) New: translucent roofs

### 0.1.2 (2027-01-01)

- (backfisch88) New: direction and shade of a zone
- (backfisch88) New: winter break by date

### 0.1.1 (2027-01-01)

- (backfisch88) New: one-time start times, statistics and run history, flow correction, pause button, preview
- (backfisch88) New: start times can be changed by state

Older changes can be found in [CHANGELOG_OLD.md](CHANGELOG_OLD.md).

## License

MIT License

Copyright (c) 2027 Henrik Schönhofen (backfisch88) <henrik.schoenhofen@icloud.com>

See [LICENSE](LICENSE) for the full license text.
