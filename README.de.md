![Logo](admin/citygardening.png)

# ioBroker.citygardening

Gießt Balkon und Garten aus einem Regenfass, mit einer oder mehreren Pumpen.

Ich habe den Adapter für meinen eigenen Balkon gebaut. Dort stehen ein Regenfass, zwei kleine Pumpen an schaltbaren Steckdosen und ein Ultraschallsensor für den Füllstand. Er funktioniert mit jedem Schalter, Sensor und Wetteradapter, der Datenpunkte in ioBroker hat.

**English:** [README.md](README.md)  
**Anleitung:** [Deutsch](docs/de/tutorial.md) · [English](docs/en/tutorial.md)

## Funktionen

- Beliebig viele Pumpen und Zonen, mit oder ohne Ventile
- Füllstand in Litern aus Abstand, Wasserhöhe, Prozent oder Litern. Ohne Sensor wird der Verbrauch berechnet
- Wassermenge nach Wetter, Verdunstung, berechneter Bodenfeuchte oder Bodenfeuchtesensor
- Start nach Uhrzeit, Sonnenaufgang oder Sonnenuntergang, auch nur an bestimmten Tagen
- Wetter von eigenen Sensoren oder aus dem Internet
- Misst den Durchfluss jeder Zone und warnt bei Leck und Verstopfung
- Lernt, wie viel Wasser der Regen bringt, und teilt es ein, wenn es knapp wird
- Sagt, wie viele Tage das Wasser noch reicht
- Urlaubsmodus, Frostschutz und Winterpause
- Nachfüllen aus der Wasserleitung, wenn du ein Ventil dafür hast
- Karten im Geräte-Manager, Widget für vis und vis-2, Meldungen über Telegram, Pushover, E-Mail und andere

## Voraussetzungen

- Node.js 22 oder neuer
- js-controller 6.0.11 oder neuer
- Admin 7.6.20 oder neuer

## Installation

Im ioBroker-Admin den Adapter **citygardening** installieren.

## Erste Schritte

1. **Fass:** Füllstandssensor auswählen und die Abstände bei vollem und leerem Fass eintragen.
2. **Pumpen:** Für jede Pumpe den Schalter auswählen, dazu die Leistungsmessung, falls es eine gibt.
3. **Zonen:** Für alles, was zusammen gegossen wird, eine Zone anlegen und die Pumpe zuordnen.
4. **Startzeiten:** Mindestens eine anlegen. Ohne Startzeit gießt der Adapter nicht von selbst.
5. **Wetter:** Eintragen, was da ist. Der Rest darf leer bleiben.

Speichern, dann jede Zone einmal von Hand starten und dabei zusehen. Ausführlich steht alles in der [Anleitung](docs/de/tutorial.md).

## Sicherheit

- Jede Pumpe hat eine maximale Laufzeit, auch wenn du sie von Hand einschaltest.
- Mit Leistungsmessung stoppt der Adapter Pumpen, die keinen Strom ziehen. Läuft eine Pumpe trotz Ausschaltbefehl weiter, wiederholt er den Befehl und meldet sich.
- Nach einem Neustart werden laufende Pumpen ausgeschaltet.
- **Wenn ioBroker oder das Netzwerk ausfällt, kann der Adapter keine Pumpe mehr abschalten.** Stelle deshalb auch in der Steckdose eine Grenze ein, bei Tasmota zum Beispiel mit `PulseTime`.
- Aus der Wasserleitung nur mit freiem Auslauf über dem Fass nachfüllen, damit kein Fasswasser ins Trinkwasser gelangt. Ein eigener Wasserstopp ist trotzdem sinnvoll.

## Wichtige Datenpunkte

| Datenpunkt | Bedeutung |
| --- | --- |
| `control.automatic` | Automatik an oder aus |
| `control.pause` | Pausiert heute, oder morgen, wenn heute nichts mehr ansteht |
| `control.pauseToday`, `control.pauseTomorrow`, `control.pauseUntil` | Pause für heute, morgen oder bis zu einem Datum |
| `control.resume` | Beendet Pause und Winterpause |
| `control.vacation`, `control.vacationUntil` | Urlaubsmodus, prüft, ob das Wasser reicht |
| `control.emergencyStop` | Stoppt alles |
| `control.schedule` | Startzeiten als JSON, auch aus der Visualisierung änderbar. Danach startet die Instanz neu |
| `barrel.level`, `barrel.percent`, `barrel.daysLeft` | Wasser im Fass |
| `barrel.raining` | Es regnet |
| `barrel.rainYield`, `barrel.rainExpected` | Gelernte Liter pro mm Regen, erwartetes Wasser in den nächsten 24 Stunden |
| `barrel.divided`, `zones.<Name>.share` | Wasser wird eingeteilt, Anteil der normalen Menge |
| `barrel.ignoreSensor` | Gießt weiter, obwohl der Füllstandssensor defekt ist |
| `zones.<Name>.start`, `zones.<Name>.stop` | Mit berechneter Dauer gießen, stoppen |
| `zones.<Name>.active`, `zones.<Name>.manualDuration` | Mit eigener Dauer gießen |
| `zones.<Name>.nextRun`, `zones.<Name>.lastResult` | Nächster Start, Grund der letzten Entscheidung |
| `zones.<Name>.baseDuration`, `zones.<Name>.flowCorrection` | Grunddauer und Durchflusskorrektur, ohne die Einstellungen zu öffnen |
| `status.preview` | Starts der nächsten 24 Stunden und ob sie stattfinden |
| `status.summary` | Alles für das Widget als JSON |
| `statistics.*` | 7 und 30 Tage, Trend, die letzten 80 Läufe |

Für den Ventil-Typ der HomeKit-Adapter passen `zones.<Name>.active`, `running`, `manualDuration` und `remaining`.

## Änderungsverlauf

Steht in der [englischen README](README.md#changelog).

## Lizenz

MIT-Lizenz, siehe [LICENSE](LICENSE).
