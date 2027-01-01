<p align="center">
  <img src="admin/citygardening.png" alt="Citygardening" width="160">
</p>

[![NPM version](https://img.shields.io/npm/v/iobroker.citygardening.svg)](https://www.npmjs.com/package/iobroker.citygardening)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

# ioBroker.citygardening

**Citygardening – your balcony waters itself from the rain barrel.**

Citygardening is an irrigation adapter for ioBroker. It waters the plants on your balcony, terrace or in your garden from a rain barrel, and it takes into account how warm it is, how much water is left in the barrel and whether it has rained.

I built the adapter for my own balcony with a rain barrel, two small pumps on smart plugs and an ultrasonic sensor for the water level. You can use it with every switch, sensor and weather adapter that has states in ioBroker. All you really need is a pump and a switch, every sensor is optional.

**Deutsch:** [README.de.md](README.de.md)  
**Guides:** [English](docs/en/tutorial.md) · [Deutsch](docs/de/tutorial.md)

---

## Features

### Barrel and water supply

- Show the level in liters, measured as distance to the water, water height, percent or liters
- Count the consumption by calculation if there is no level sensor
- Measure bulgy or crooked barrels step by step
- Show for how many days the water will last and warn in time
- Divide the water if it runs short, so that important plants are cut last
- Learn how many liters one millimeter of rain brings into the barrel
- Refill from the water supply if you have a valve for it

### Watering

- Any number of pumps and watering zones, with or without valves
- Amount of water to match the weather, the evaporation or the soil moisture (calculated or measured)
- Start at a time of day or relative to sunrise and sunset, on certain days only if you like
- Young plants get less water than fully grown ones
- Weather values from your own sensors or from the internet
- Vacation mode, frost protection and winter break

### Monitoring

- Measure the flow of every zone and warn about leaks or clogged hoses
- Switch off pumps that run dry (with a power reading)
- Messages via Telegram, Pushover, email and other adapters, with a daily report if you like

### Operation

- Cards for barrel, pumps and zones with buttons to water and stop
- Widget for vis and vis-2
- Watering zones can be used as a switchable device in the Devices tab of ioBroker
- Tiles for zones and the rain barrel in ioBroker.devices, with a test button

---

## Requirements

- Node.js 22 or newer
- js-controller 6.0.11 or newer
- admin 7.6.20 or newer
- At least one pump that can be switched through a state

## Installation

1. Install the adapter **citygardening** in the ioBroker admin.
2. Create an instance.
3. Open the settings of the instance and fill them in as described below.

## Getting started

1. **Describe the barrel:** select the level sensor and enter the readings of the full and the empty barrel. Without a sensor the capacity in liters is enough.
2. **Create pumps:** for every pump, select the state that switches it on and off.
3. **Create zones:** put all plants that get water together into one zone and select its pump.
4. **Set start times:** create at least one. Without a start time the adapter does not water on its own.
5. **Enter weather values:** select the states you have. The other fields can stay empty.

Then save and start each zone once by hand. This shows you whether enough water arrives everywhere. The [guide](docs/en/tutorial.md) explains every step in detail.

---

## Safety

- Every pump has a maximum runtime. It also applies if you switch the pump on by hand.
- With a power reading the adapter switches off a pump that draws too little power, for example because it runs dry.
- If a pump keeps running after the switch-off command, the adapter repeats the command and sends a message.
- After a restart, running pumps are switched off.
- **If ioBroker or the network is down, the adapter cannot switch off a pump anymore.** Set a maximum on-time in the plug itself as well, for Tasmota for example with `PulseTime`.
- Refill from the water supply only with a free outlet above the barrel, so that no barrel water gets into the drinking water. An additional leak protection is a good idea.

---

## States

### Control

| State | Description |
| --- | --- |
| `control.automatic` | Switch the automatic on or off |
| `control.pause` | No more watering today. If nothing is left today, the pause applies to tomorrow |
| `control.pauseToday`, `control.pauseTomorrow`, `control.pauseUntil` | Pause for today, for tomorrow or until a date |
| `control.resume` | End the pause and the winter break |
| `control.vacation`, `control.vacationUntil` | Switch on the vacation mode and check whether the water lasts until you return |
| `control.emergencyStop` | Stop all pumps immediately |
| `control.schedule` | Start times as JSON, for example to change them from a visualization. The instance restarts afterwards |

### Barrel

| State | Description |
| --- | --- |
| `barrel.level`, `barrel.percent` | Water in the barrel in liters and in percent |
| `barrel.daysLeft` | For how many days the water will last |
| `barrel.raining` | Rain is filling the barrel |
| `barrel.rainYield` | Learned liters per millimeter of rain |
| `barrel.rainExpected` | Water expected from rain within 24 hours |
| `barrel.divided` | The water is being divided |
| `barrel.ignoreSensor` | Keep watering although the level sensor is broken |

### Zones

| State | Description |
| --- | --- |
| `zones.<name>.start`, `zones.<name>.stop` | Water with the calculated duration or stop |
| `zones.<name>.active`, `zones.<name>.manualDuration` | Water with your own duration in seconds |
| `zones.<name>.nextRun` | Next start |
| `zones.<name>.lastResult` | Why the zone was or was not watered last time |
| `zones.<name>.baseDuration`, `zones.<name>.flowCorrection` | Change basic duration and flow without opening the settings |
| `zones.<name>.share` | Share of the normal amount while the water is divided |

### Overview and statistics

| State | Description |
| --- | --- |
| `status.preview` | Starts of the next 24 hours and whether they will run |
| `status.summary` | All values for the widget as JSON |
| `statistics.*` | Consumption in 7 and 30 days, trend and the last 80 runs |

For the valve type of the HomeKit adapters use `zones.<name>.active`, `running`, `manualDuration` and `remaining`.

---

## Documentation

- [Guide in English](docs/en/tutorial.md)
- [Anleitung auf Deutsch](docs/de/tutorial.md)

## Feedback

Ideas, wishes or bugs are welcome as a [GitHub issue](https://github.com/backfisch88/ioBroker.citygardening/issues).

## Changelog

<!--
    Placeholder for the next version (at the beginning of the line):
    ### **WORK IN PROGRESS**
-->

### 0.3.0 (2027-01-01)

- (backfisch88) New: tiles for zones and rain barrel in ioBroker.devices

### 0.2.2 (2027-01-01)

- (backfisch88) Fixed: zones show up correctly in the Devices tab
- (backfisch88) Changed: README and guide rewritten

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
