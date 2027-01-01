# Setting up Citygardening

[Deutsch](../de/tutorial.md) · [README](../../README.md)

1. [Barrel](#barrel)
2. [Pumps](#pumps)
3. [Zones](#zones)
4. [Start times](#start-times)
5. [Weather](#weather)
6. [First test](#first-test)
7. [Everyday use](#everyday-use)
8. [Barrel on a downpipe](#barrel-on-a-downpipe)
9. [If water runs short](#if-water-runs-short)
10. [Vacation](#vacation)
11. [Frost and winter](#frost-and-winter)
12. [Messages](#messages)
13. [If something does not work](#if-something-does-not-work)

## Barrel

Select what your sensor delivers. For an ultrasonic sensor this is "Distance to the water". You then need three values:

- **Distance from sensor to bottom:** reading of the completely empty barrel
- **Distance when full**
- **Distance when the pump draws air:** usually a few centimeters above the bottom

For a round or rectangular barrel you also enter the diameters or the lengths of the sides. The adapter calculates the liters from them.

![Sensor and shape of the barrel](../images/barrelEn.png)

If your barrel is bulgy or crooked, it is better to measure it. On the card "Rain barrel" in the tab "Devices", the pencil starts a measurement: empty the barrel, pour in 5 to 10 liters, enter the amount, repeat. In the end you have a table that fits your barrel.

Without a sensor, enter the usable capacity and press "The barrel was filled" on the card when it is full again. In between the adapter counts the consumption.

If the sensor jumps, increase "Values for the median". Jumps above "Largest jump" only count once they are confirmed.

## Pumps

Every pump needs its own switch. If two pumps share one plug, create them as one pump.

If the plug measures the power, select that state. For "Pump runs from", enter a value that your pump always exceeds while it is running. If it draws less, the adapter switches it off and reports a fault. The plug should send the power at least every 10 to 20 seconds, otherwise the adapter reacts too late.

The maximum runtime always applies, also if you switch on the pump by hand.

## Zones

A zone is everything that is watered together. With valves, one pump can water several zones.

![Settings of a zone](../images/zoneEn.png)

### Amount of water

| Setting | How the adapter waters | What you need |
| --- | --- | --- |
| Duration by weather | At every start time, longer on hot and dry days | Basic duration |
| Combined | As much as has evaporated since the last run. If hardly anything has evaporated, the start is skipped | Basic duration, direction |
| Calculated soil moisture | Only below a limit, calculated from area and soil | Area, soil, plants, direction |
| Soil moisture sensor | Only below a limit, duration by weather | Sensor, basic duration |

I recommend "Combined".

### Basic duration

The basic duration is the time your fully grown plants need on a normal summer day. The best choice is the time that has worked for you so far. If you do not know it, start short and check the soil after a few days.

With "Combined", `zones.<name>.demand` shows how much is missing right now. 100 % is one normal summer day.

### Sun and roof

Select the direction in which the balcony looks. This tells the adapter when the sun shines on the plants.

Two angles narrow this down. Both say how high the sun stands above the horizon, seen from the plants:

- **Sun only above a height of:** below this, houses or trees hide the sun. 0 with a free view.
- **Roof starts at a height of:** above this, the sun is behind the roof. 90 without a roof.

You can find the angle of the roof with a folding rule. From the plants, measure how far the edge of the roof is above them and how far away it is horizontally:

| Edge of the roof | Angle |
| --- | --- |
| half as high as it is far away | 27° |
| as high as it is far away | 45° |
| twice as high as it is far away | 63° |

For a translucent roof, also enter how much light passes it: about 75 % for clear plastic, less if it is cloudy, 0 for a solid roof.

Check the result with `zones.<name>.inSun`. This state tells whether the sun can reach the zone right now.

### Young plants

Young plants need less water. Select the kind under "Demand over the season" and enter the day of planting. Tomatoes then get half of the amount at first, all of it after ten weeks and less again towards the end.

### Soil moisture without a sensor

"Calculated soil moisture" needs the area and the water the soil can store, about 1 l/m² per centimeter of depth. Wind and brightness improve the result. Place a brightness sensor in the open, not in the shade of the balcony.

## Start times

Without a start time the adapter does not water on its own. One in the morning for all zones is enough to begin with.

A second one in the evening helps on hot days. In the example it starts one hour before sunset, and only if the day reaches at least 28 °C.

![Start time for hot evenings](../images/startTimeEn.png)

With "Only once" a start time runs a single time and then switches itself off. If public holidays should be different, select a state that is `true` on public holidays.

## Weather

Enter what you have. Without a temperature, "Duration by weather" always uses the basic duration.

If something is missing, tick "Load missing values from the internet". The values come from [Open-Meteo](https://open-meteo.com/) (CC BY 4.0), free for non-commercial use and without registration. Your own states come first. Only your location is transmitted, rounded to two decimals.

Expected rain only counts for zones with "Gets rain". If everything is under a roof, leave it unticked.

## First test

1. Save and open the tab "Devices".
2. Press "Water with the calculated duration" on the card of a zone and go there: does water arrive everywhere?
3. Compare the level before and after.

With a level sensor the adapter measures the flow after every run of at least 20 seconds. Without one, use the pencil on the card of the zone: put the hose into a bucket, let the pump run, enter the liters.

## Everyday use

At the top you can stop everything or pause the automatic. On each zone you can water, stop and switch off its automatic. Behind the blue symbol you water with your own duration.

![Cards in the device manager](../images/devicesEn.png)

For vis and vis-2 there is the widget "Citygardening".

## Barrel on a downpipe

If the barrel hangs on a downpipe, tick "The barrel is filled by rain". While it rains, the level may only rise and there is no overflow warning. If you fill the barrel by hand in dry weather, the adapter still warns you.

It recognizes rain by a yes/no state, a rain counter or the weather from the internet.

After each rain it learns how many liters one millimeter brings. With a forecast it then knows how much water is coming. I only count on 70 % of it, because forecasts often promise too much. If it rains and nothing arrives, you get a message. Usually the filter is clogged or the inlet is closed.

## If water runs short

With "Divide the water" the adapter waters less in time, so that the water lasts for the days you have set. Important zones are reduced last. They get at least 70 %, normal ones 50 % and less important ones 30 %.

## Vacation

Enter the day you come back in `control.vacationUntil`, for example `2027-08-14`. You are then told whether the water lasts until then. During a vacation the adapter waters with 80 % of the normal amount. You can change this in the tab "Messages".

## Frost and winter

The adapter does not water during frost. If frost is coming after mild days, you get one message, so that you can protect barrel, pump and hoses. This needs the lowest temperature of the night or the weather from the internet.

The winter break starts on cold days, by date, or both. With a date it ends on its own after the last day, as soon as it is warm enough. Without a date you only get a reminder in spring and end it with "End pause".

## Messages

Select the instance, for example `telegram.0`, and send a test message. If you like, you get a daily report in the evening.

For adapters that are not supported directly, enter the command and your own message as JSON:

```json
{ "area": "Balcony", "type": "{{type}}", "text": "{{text}}" }
```

## If something does not work

**Nothing was watered.** The reason is in `zones.<name>.lastResult`, for example "skipped: frost (-1.8 °C)". `status.preview` shows what is planned for the next 24 hours.

**The pump stops after a few seconds.** It draws less power than entered under "Pump runs from". Lower the value, or check whether the pump runs dry.

**Message about a possible leak or a clogged zone.** The consumption no longer fits the learned flow. If you have changed the hoses, press `zones.<name>.resetFlow` and the adapter learns again.

**The level sensor is broken.** Set `barrel.ignoreSensor` to `true`. The adapter then calculates the consumption until the sensor works again.

**Refilling is locked.** This happens if the level does not rise, the sensor is silent or the maximum time is reached. Check valve and hose, then set `barrel.refillLocked` to `false`.

If you find a bug, please open an [issue](https://github.com/backfisch88/ioBroker.citygardening/issues).
