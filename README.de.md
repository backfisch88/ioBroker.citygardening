<p align="center">
  <img src="admin/citygardening.png" alt="Citygardening" width="160">
</p>

[![NPM version](https://img.shields.io/npm/v/iobroker.citygardening.svg)](https://www.npmjs.com/package/iobroker.citygardening)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

# ioBroker.citygardening

**Citygardening – dein Balkon gießt sich aus der Regentonne.**

Citygardening ist ein Bewässerungs-Adapter für ioBroker. Er gießt Pflanzen auf Balkon und Terrasse oder im Garten aus einem Regenfass und achtet dabei darauf, wie warm es ist, wie viel Wasser noch im Fass steht und ob es geregnet hat.

Entstanden ist der Adapter für meinen eigenen Balkon mit einem Regenfass, zwei kleinen Pumpen an schaltbaren Steckdosen und einem Ultraschallsensor für den Füllstand. Du kannst ihn mit jedem Schalter, Sensor und Wetteradapter verwenden, der Datenpunkte in ioBroker hat. Zwingend nötig sind nur eine Pumpe und ein Schalter, alle Sensoren sind freiwillig.

**English:** [README.md](README.md)  
**Anleitungen:** [Deutsch](docs/de/tutorial.md) · [English](docs/en/tutorial.md)

---

## Funktionen

### Fass und Wasservorrat

- Füllstand in Litern anzeigen, gemessen als Abstand zum Wasser, Wasserhöhe, Prozent oder Liter
- Ohne Füllstandssensor den Verbrauch rechnerisch mitzählen
- Bauchige oder schiefe Fässer Schritt für Schritt ausmessen
- Anzeigen, für wie viele Tage das Wasser noch reicht, und rechtzeitig warnen
- Wasser einteilen, wenn es knapp wird, sodass wichtige Pflanzen zuletzt weniger bekommen
- Lernen, wie viele Liter ein Millimeter Regen ins Fass bringt
- Aus der Wasserleitung nachfüllen, wenn du dafür ein Ventil hast

### Gießen

- Beliebig viele Pumpen und Gießzonen, mit oder ohne Ventile
- Wassermenge passend zum Wetter, zur Verdunstung oder zur Bodenfeuchte (berechnet oder gemessen)
- Start zu einer Uhrzeit oder bezogen auf Sonnenaufgang und Sonnenuntergang, auf Wunsch nur an bestimmten Tagen
- Junge Pflanzen bekommen weniger Wasser als ausgewachsene
- Wetterwerte von eigenen Sensoren oder aus dem Internet
- Urlaubsmodus, Frostschutz und Winterpause

### Überwachung

- Durchfluss jeder Zone messen und bei Leck oder verstopftem Schlauch warnen
- Pumpen abschalten, die trocken laufen (mit Leistungsmessung)
- Meldungen über Telegram, Pushover, E-Mail und andere Adapter, auf Wunsch mit Tagesbericht

### Bedienung

- Karten für Fass, Pumpen und Zonen mit Knöpfen zum Gießen und Stoppen
- Widget für vis und vis-2
- Gießzonen lassen sich im Geräte-Tab von ioBroker als schaltbares Gerät verwenden
- Kacheln für Zonen und Regenfass in ioBroker.devices, mit Testknopf

---

## Voraussetzungen

- Node.js 22 oder neuer
- js-controller 6.0.11 oder neuer
- Admin 7.6.20 oder neuer
- Mindestens eine Pumpe, die sich über einen Datenpunkt schalten lässt

## Installation

1. Im ioBroker-Admin den Adapter **citygardening** installieren.
2. Eine Instanz anlegen.
3. Die Einstellungen der Instanz öffnen und wie unten beschrieben ausfüllen.

## Erste Schritte

1. **Fass beschreiben:** Wähle den Füllstandssensor aus und trage die Messwerte für das volle und das leere Fass ein. Ohne Sensor genügt der Inhalt in Litern.
2. **Pumpen anlegen:** Wähle für jede Pumpe den Datenpunkt, der sie ein- und ausschaltet.
3. **Zonen anlegen:** Fasse alle Pflanzen, die gemeinsam Wasser bekommen, zu einer Zone zusammen und ordne ihr eine Pumpe zu.
4. **Startzeiten festlegen:** Lege mindestens eine Uhrzeit an. Ohne Startzeit gießt der Adapter nicht von selbst.
5. **Wetter eintragen:** Wähle die Datenpunkte aus, die du hast. Die übrigen Felder dürfen leer bleiben.

Speichere danach und starte jede Zone einmal von Hand. So siehst du, ob überall genug Wasser ankommt. Die [Anleitung](docs/de/tutorial.md) erklärt jeden Schritt ausführlich.

---

## Sicherheit

- Jede Pumpe hat eine maximale Laufzeit. Sie gilt auch, wenn du die Pumpe von Hand einschaltest.
- Mit Leistungsmessung schaltet der Adapter eine Pumpe ab, die zu wenig Strom zieht, zum Beispiel weil sie trocken läuft.
- Läuft eine Pumpe trotz Ausschaltbefehl weiter, wiederholt der Adapter den Befehl und schickt eine Meldung.
- Nach einem Neustart werden laufende Pumpen ausgeschaltet.
- **Fällt ioBroker oder das Netzwerk aus, kann der Adapter keine Pumpe mehr abschalten.** Stelle deshalb auch in der Steckdose selbst eine Höchstdauer ein, bei Tasmota zum Beispiel mit `PulseTime`.
- Fülle aus der Wasserleitung nur mit freiem Auslauf über dem Fass nach, damit kein Fasswasser ins Trinkwasser gelangt. Ein zusätzlicher Wasserstopp ist sinnvoll.

---

## Datenpunkte

### Steuerung

| Datenpunkt | Beschreibung |
| --- | --- |
| `control.automatic` | Automatik ein- oder ausschalten |
| `control.pause` | Heute nicht mehr gießen. Steht heute nichts mehr an, gilt die Pause für morgen |
| `control.pauseToday`, `control.pauseTomorrow`, `control.pauseUntil` | Pause für heute, für morgen oder bis zu einem Datum |
| `control.resume` | Pause und Winterpause beenden |
| `control.vacation`, `control.vacationUntil` | Urlaubsmodus einschalten und prüfen, ob das Wasser bis zur Rückkehr reicht |
| `control.emergencyStop` | Alle Pumpen sofort stoppen |
| `control.schedule` | Startzeiten als JSON, zum Beispiel zum Ändern aus einer Visualisierung. Die Instanz startet danach neu |

### Fass

| Datenpunkt | Beschreibung |
| --- | --- |
| `barrel.level`, `barrel.percent` | Wasser im Fass in Litern und in Prozent |
| `barrel.daysLeft` | Für wie viele Tage das Wasser noch reicht |
| `barrel.raining` | Regen füllt gerade das Fass |
| `barrel.rainYield` | Gelernte Liter je Millimeter Regen |
| `barrel.rainExpected` | Erwartetes Regenwasser in den nächsten 24 Stunden |
| `barrel.divided` | Das Wasser wird gerade eingeteilt |
| `barrel.ignoreSensor` | Weitergießen, obwohl der Füllstandssensor defekt ist |

### Zonen

| Datenpunkt | Beschreibung |
| --- | --- |
| `zones.<Name>.start`, `zones.<Name>.stop` | Mit der berechneten Dauer gießen oder stoppen |
| `zones.<Name>.active`, `zones.<Name>.manualDuration` | Mit einer eigenen Dauer in Sekunden gießen |
| `zones.<Name>.nextRun` | Nächster Start |
| `zones.<Name>.lastResult` | Warum zuletzt gegossen oder nicht gegossen wurde |
| `zones.<Name>.baseDuration`, `zones.<Name>.flowCorrection` | Grunddauer und Durchfluss ändern, ohne die Einstellungen zu öffnen |
| `zones.<Name>.share` | Anteil der normalen Wassermenge, wenn das Wasser eingeteilt wird |

### Übersicht und Statistik

| Datenpunkt | Beschreibung |
| --- | --- |
| `status.preview` | Starts der nächsten 24 Stunden und ob sie stattfinden |
| `status.summary` | Alle Werte für das Widget als JSON |
| `statistics.*` | Verbrauch in 7 und 30 Tagen, Trend und die letzten 80 Läufe |

Für den Ventil-Typ der HomeKit-Adapter eignen sich `zones.<Name>.active`, `running`, `manualDuration` und `remaining`.

---

## Anleitungen

- [Anleitung auf Deutsch](docs/de/tutorial.md)
- [Guide in English](docs/en/tutorial.md)

## Feedback

Ideen, Wünsche oder Fehler kannst du gern als [Issue auf GitHub](https://github.com/backfisch88/ioBroker.citygardening/issues) melden.

## Änderungsverlauf

Den Änderungsverlauf findest du in der [englischen README](README.md#changelog).

## Lizenz

MIT-Lizenz, siehe [LICENSE](LICENSE).
