# Citygardening – Guide

With Citygardening, ioBroker waters your plants from a rain barrel. This guide shows you how to set up the barrel, the pumps and the zones, what the individual settings do and how to use the adapter in everyday life.

You find requirements, features and states in the [README](../../README.md).

Deutsche Version: [Anleitung](../de/tutorial.md)

---

## Contents

1. [How the adapter works](#how-the-adapter-works)
2. [Setting up the barrel](#setting-up-the-barrel)
3. [Creating pumps](#creating-pumps)
4. [Creating watering zones](#creating-watering-zones)
5. [Setting the amount of water](#setting-the-amount-of-water)
6. [Sun, roof and rain](#sun-roof-and-rain)
7. [Start times](#start-times)
8. [Weather data](#weather-data)
9. [Testing your setup](#testing-your-setup)
10. [Everyday use](#everyday-use)
11. [Citygardening in the Devices tab of ioBroker](#citygardening-in-the-devices-tab-of-iobroker)
12. [Barrel on a downpipe](#barrel-on-a-downpipe)
13. [If water runs short](#if-water-runs-short)
14. [Vacation](#vacation)
15. [Frost and winter break](#frost-and-winter-break)
16. [Messages](#messages)
17. [If something does not work](#if-something-does-not-work)

---

## How the adapter works

Citygardening knows three building blocks:

- **The barrel** is your water supply.
- **A pump** takes the water out of the barrel. The adapter switches it with a smart plug or a relay.
- **A watering zone** is a group of plants that get water together, for example all tomato pots on one hose.

At the start times you set, the adapter checks for every zone whether it needs water and how long the pump has to run for it.

---

## Setting up the barrel

In the tab "Barrel", first select what your level sensor delivers. An ultrasonic sensor, for example, measures the distance to the water. The adapter then needs three readings:

| Setting | What you enter |
| --- | --- |
| Distance from sensor to bottom | The reading of the completely empty barrel |
| Distance when full | The reading of the full barrel |
| Distance when the pump draws air | The reading at which the pump gets no more water, usually a few centimeters above the bottom |

For a round or rectangular barrel you also enter the diameters or the lengths of the sides. The adapter calculates from them how many liters are in the barrel.

<p align="center"><img src="../images/barrelEn.png" width="600" alt="Sensor and shape of the barrel"><br><sub>Here you select the sensor and describe the shape of the barrel.</sub></p>

### Measuring bulgy barrels

If your barrel is bulgy or crooked, the calculated number of liters is not exact. In that case you can measure the barrel:

1. Empty the barrel.
2. Open the tab "Devices" and tap "Measure the barrel" on the card "Rain barrel".
3. Pour in 5 to 10 liters of water and enter the amount.
4. Repeat this until the barrel is full and save the points.

The adapter remembers the matching number of liters for every water height.

### Without a level sensor

You can also use the adapter without a sensor. Enter how many liters the pump can take out of the full barrel. The adapter subtracts the estimated consumption after every watering. When the barrel is full again, tap "The barrel was filled" on the card.

### If the readings jump

Ultrasonic sensors sometimes deliver single wrong values, so the adapter smooths them. If that is not enough, increase "Values for the median". The adapter only takes over jumps above "Largest jump" after they have been confirmed several times.

---

## Creating pumps

Create an entry for every pump in the tab "Pumps" and select the state that switches it on and off. Two pumps on the same plug always run together, so create them as one pump.

### Measuring the power

Some plugs measure how much power is drawn. Select this state if your plug can do that. Under "Pump runs from", enter a number of watts that your pump always exceeds in normal operation. If the reading stays below it, the adapter switches the pump off and reports a fault.

The plug should send its reading at least every 10 to 20 seconds. Otherwise the adapter notices a pump running dry too late.

### Maximum runtime

For every pump you set how long it may run at most. This limit always applies, also if you switch the pump on by hand.

---

## Creating watering zones

Create a zone in the tab "Zones", give it a name and select the pump. If you have solenoid valves, one pump can water several zones one after the other. In that case you also select the valve of every zone.

<p align="center"><img src="../images/zoneEn.png" width="600" alt="Settings of a zone"><br><sub>The settings of a zone with pump, amount of water and basic duration.</sub></p>

---

## Setting the amount of water

For every zone you choose what the amount of water depends on:

| Setting | How the adapter waters | What you need |
| --- | --- | --- |
| Duration by weather | At every start time, longer on hot and dry days | Basic duration |
| Combined | It replaces the water that has evaporated since the last watering. If hardly anything has evaporated, the start is skipped | Basic duration, direction of the balcony |
| Calculated soil moisture | Only when the soil is too dry according to the calculation | Area, soil, plants, direction |
| Soil moisture sensor | Only when the sensor measures too little moisture | Sensor, basic duration |

"Combined" suits most balconies because you need no additional sensor for it.

### Basic duration

The basic duration applies per start time: this is how long the pump should run at one start on a normal summer day so that fully grown plants get enough water. With two start times a day it runs twice as long on such a day. If you have been watering with a fixed time so far, use that one. Otherwise start with a short time and check with a finger after a few days whether the soil is still moist.

With "Combined", the state `zones.<name>.demand` shows how much water the zone is missing right now. 100 % is the demand of a normal summer day.

### Young plants

Freshly planted tomatoes or flowers only have a few leaves, so they use less water than fully grown plants. To keep them from standing too wet, select the kind of plant under "Demand over the season" and enter the day under "Planted on".

The adapter then reduces the amount of water automatically. Tomatoes, cucumbers and peppers get half of it during the first three weeks. The amount then rises to the full value by the tenth week and falls again towards the end of the harvest. Balcony flowers and herbs have similar curves of their own. If you always want the same amount, keep "Always the same".

### Calculated soil moisture

With this setting the adapter estimates how moist the soil is without a sensor in it. It takes into account what evaporates, how much it has rained and what it has watered. At a start time it only waters if the calculated moisture is below 50 %, and then as much as it takes to reach 90 %. You can change both values.

It needs two values, which "Combined" does not:

- **Area:** the surface of the soil in all pots and boxes of the zone, in square meters.
- **Water the soil can store:** about 1 l/m² per centimeter of soil depth. A box 20 cm deep stores about 20 l/m².

An example with five round pots, each 30 cm across and with 25 cm of soil: every pot has about 0.07 m², together 0.35 m². The soil stores 25 l/m². To get from 50 to 90 % the adapter waters 3.5 liters. It works out the pump's running time from its flow rate, so that value should be right.

The estimate gets better if you also enter wind and brightness in the tab "Weather". The brightness sensor should measure under the open sky and not in the shade of the balcony.

---

## Sun, roof and rain

Plants in the sun use more water than plants in the shade. So select for every zone which direction the balcony faces.

Two angles describe when something hides the sun. Both say how high the sun stands above the horizon, seen from the plants:

- **Sun only above a height of:** if the sun is lower, the zone is in the shade of houses or trees opposite. With a free view enter 0.
- **Roof starts at a height of:** if the sun is higher, it has disappeared behind the roof or the balcony above. Without a roof enter 90.

### Measuring the angle to the roof

There is a small calculator below the list in the tab "Zones". Enter both measurements in centimeters there and copy the angle it shows to the zone, into "Roof starts at a height of". By hand it works like this:

1. Measure how much higher the front edge of the roof is than the plants. It is the difference between the two that counts, not the height above the floor.
2. Measure how far the edge is from the plants horizontally, that is to the spot straight below it.
3. Divide the height by the distance and look up the angle.

| Height ÷ distance | Angle |
| --- | --- |
| 0.25 | 14° |
| 0.5 | 27° |
| 0.75 | 37° |
| 1 | 45° |
| 1.5 | 56° |
| 2 | 63° |
| 3 | 72° |

An example: the plants stand 40 cm high and the edge of the roof 2.40 m, so it is 2 m higher. Horizontally it is 1.50 m away. 2 ÷ 1.5 is 1.3, which is about 53°. A few degrees either way do not matter.

<p align="center"><img src="../images/roofEn.png" width="600" alt="Angle to the edge of the roof, seen from the plants"><br><sub>The edge is 1 m higher than the plants and 2 m away: 27°.</sub></p>

You can also sight along the edge of your phone from the plants to the edge of the roof and read the angle in a level app.

You measure the angle for houses, trees or the balustrade opposite in the same way: height above the plants divided by distance.

If the roof is translucent, also enter how much light passes it: about 75 % for clear plastic, less if it is cloudy, 0 for a solid roof.

Only tick "Gets rain" for zones that really get wet when it rains. If everything is under a roof, leave it unticked.

The state `zones.<name>.inSun` shows whether your values fit. It is `true` as long as the sun can reach the zone.

---

## Start times

The adapter only waters at the times you create in the tab "Start times". To begin with, one start time in the morning for all zones is enough.

A second one in the evening helps on hot days. In the example it starts one hour before sunset, but only on days that reach at least 28 °C.

<p align="center"><img src="../images/startTimeEn.png" width="600" alt="Start time for hot evenings"><br><sub>An additional start time for hot days.</sub></p>

If a start time should run only a single time, tick "Only once". If public holidays need other times, select a state that is `true` on public holidays.

---

## Weather data

In the tab "Weather", enter the states you have, for example from a weather adapter or your own weather station. All fields are optional. Without a temperature, however, "Duration by weather" cannot adjust the time and always uses the basic duration.

If you are missing values, tick "Load missing values from the internet". The adapter then gets them from [Open-Meteo](https://open-meteo.com/) (CC BY 4.0). The service is free for non-commercial use and needs no registration. Your own states always come first. Only your location is sent to the service, rounded to two decimals.

---

## Testing your setup

Check every zone yourself after setting it up:

1. Save the settings.
2. Open the tab "Devices" and tap "Water with the calculated duration" on the card of the zone.
3. Look at the plants while it runs. Does water drip or flow at every pot, or does one stay dry because a hose has slipped or is clogged?
4. Compare the level before and after to see whether the consumption is about right.

### Measuring the flow

The adapter has to know how much water flows through a zone per minute. With a level sensor it measures this itself after every watering of at least 20 seconds.

Without a sensor you measure it once by hand: put the hose into a bucket and tap "Measure the flow with a bucket" on the card of the zone. The pump then runs for 60 seconds. Afterwards enter how many liters are in the bucket.

---

## Everyday use

In the tab "Devices" you see cards for the barrel, the pumps and the zones. At the top you can stop everything or pause the automatic. On the card of a zone you can water, stop and switch off the automatic of this zone. With "Water now" you decide yourself how long to water.

<p align="center"><img src="../images/devicesEn.png" width="600" alt="Cards in the device manager"><br><sub>Barrel, pumps and zones as cards.</sub></p>

For vis and vis-2 there is also the widget "Citygardening".

---

## Citygardening in the Devices tab of ioBroker

The adapter "Devices" (`devices`) shows the devices of all adapters in one place. Other adapters, for example for visualization or voice assistants, use the same detection.

For a watering zone to appear there, assign a room or a function to it:

1. Open "Objects" in the admin and look for `citygardening.0.zones`.
2. Assign a room such as "Balcony" to the entry of the zone, for example `citygardening.0.zones.tomatoes`.
3. Open the tab "Devices".

The zone is detected as a switchable device. Switching it on waters with the duration from `zones.<name>.manualDuration`, switching it off stops the watering.

### Own tiles in ioBroker.devices

Citygardening brings its own tiles for the zones and the rain barrel:

1. Open the interface of ioBroker.devices and switch to edit mode with the wrench.
2. Tap the plus and choose the tile for a zone or the rain barrel under "Citygardening".
3. Choose the zone in the settings of the tile.

A zone tile shows what the zone is doing and when it is next. In size 2×1 it has a button for the test run of 60 seconds, which turns into "Stop" while watering. The barrel tile shows the fill level, how long the water lasts and warnings. Tapping a tile opens all details.

---

## Barrel on a downpipe

If your barrel is filled by a downpipe, tick "The barrel is filled by rain" in the tab "Barrel". While it rains, the level may then only rise, and you get no overflow warning. If you fill the barrel by hand in dry weather, the adapter still warns you before it overflows.

The adapter recognizes rain by a rain sensor (yes/no), a rain counter or the weather from the internet.

After each rain it learns how many liters one millimeter of rain brings into your barrel. Together with the weather forecast it then estimates how much water will be added within the next 24 hours. Forecasts often promise more rain than falls, so it only counts on 70 % of it. If it rains and nothing arrives in the barrel, you get a message. Usually the filter is clogged or the inlet is closed.

---

## If water runs short

If you switch on "Divide the water", the adapter starts early to water a bit less, so that the supply lasts for the number of days you have set. For every zone you set how important it is:

| Importance | Gets at least |
| --- | --- |
| Important, reduce last | 70 % |
| Normal | 50 % |
| Less important, reduce first | 30 % |

---

## Vacation

Enter the date of your return in the state `control.vacationUntil`, for example `2027-08-14`. The adapter then tells you whether the water lasts until then. During the vacation it waters with 80 % of the normal amount. You change this value in the tab "Messages".

---

## Frost and winter break

The adapter does not water during frost. When the first frost follows mild days, it sends you a message so that you can protect barrel, pump and hoses. For this it needs the lowest temperature of the night, either from a state of your own or from the internet.

There are two ways to start the winter break, and you can combine them:

- **By temperature:** the break starts when the days stay cold. In spring the adapter reminds you, and you end the break with "End pause".
- **By date:** the break lasts from the first to the last day you enter. Afterwards it ends on its own as soon as it is warm enough.

---

## Messages

In the tab "Messages", select the adapter that should send you messages, for example `telegram.0`, and send a test message. If you like, you get a daily report in the evening.

For adapters that are not supported directly, enter the command and your own message as JSON:

```json
{ "area": "Balcony", "type": "{{type}}", "text": "{{text}}" }
```

---

## If something does not work

### Nothing was watered

You find the reason in the state `zones.<name>.lastResult`, for example "skipped: frost (-1.8 °C)". What is planned for the next 24 hours is listed in `status.preview`.

### The pump stops after a few seconds

The plug then measures fewer watts than you entered under "Pump runs from". First check whether the pump runs dry. If it runs normally, enter a lower value.

### Message about a leak or a clogged zone

The measured consumption no longer fits the learned flow. Check hoses and drippers. If you have changed something on purpose, press `zones.<name>.resetFlow` and the adapter learns the flow again.

### The level sensor is broken

Set the state `barrel.ignoreSensor` to `true`. The adapter then calculates the consumption until the sensor works again.

### Refilling is locked

The adapter locks the refill if the level does not rise, the sensor delivers no values or the maximum time is reached. Check valve and hose, then set `barrel.refillLocked` to `false`.

---

If you find a bug or have a wish, please open an [issue on GitHub](https://github.com/backfisch88/ioBroker.citygardening/issues).
