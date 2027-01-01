# Citygardening einrichten

[English](../en/tutorial.md) · [README](../../README.de.md)

1. [Fass](#fass)
2. [Pumpen](#pumpen)
3. [Zonen](#zonen)
4. [Startzeiten](#startzeiten)
5. [Wetter](#wetter)
6. [Erster Test](#erster-test)
7. [Bedienen](#bedienen)
8. [Fass am Regenrohr](#fass-am-regenrohr)
9. [Wenn das Wasser knapp wird](#wenn-das-wasser-knapp-wird)
10. [Urlaub](#urlaub)
11. [Frost und Winter](#frost-und-winter)
12. [Meldungen](#meldungen)
13. [Wenn etwas nicht klappt](#wenn-etwas-nicht-klappt)

## Fass

Wähle aus, was dein Sensor liefert. Bei einem Ultraschallsensor ist das „Abstand zum Wasser“. Danach brauchst du drei Maße:

- **Abstand Sensor bis Boden:** Messwert bei ganz leerem Fass
- **Abstand bei vollem Fass**
- **Abstand, ab dem die Pumpe Luft zieht:** meistens ein paar Zentimeter über dem Boden

Bei einem runden oder eckigen Fass trägst du noch Durchmesser oder Kantenlängen ein, daraus rechnet der Adapter die Liter aus.

![Sensor und Form des Fasses](../images/barrelDe.png)

Ist dein Fass bauchig oder schief, miss es lieber aus. Auf der Karte „Regenfass“ im Reiter „Geräte“ startet der Stift eine Messung: Fass leeren, 5 bis 10 Liter einfüllen, Menge eintragen, wiederholen. Am Ende hast du eine Tabelle, die zu deinem Fass passt.

Ohne Sensor trägst du den nutzbaren Inhalt ein und drückst auf der Karte „Fass wurde aufgefüllt“, wenn es wieder voll ist. Dazwischen zählt der Adapter den Verbrauch mit.

Springt der Sensor, erhöhe „Werte für den Median“. Sprünge, die größer sind als „Größter Sprung“, zählen erst, wenn sie sich bestätigen.

## Pumpen

Jede Pumpe braucht einen eigenen Schalter. Hängen zwei Pumpen an einer Steckdose, lege sie als eine Pumpe an.

Misst die Steckdose die Leistung, trage sie ein. Bei „Pumpe läuft ab“ gehört ein Wert hin, den deine Pumpe im Betrieb sicher überschreitet. Zieht sie weniger, schaltet der Adapter sie ab und meldet eine Störung. Die Steckdose sollte die Leistung mindestens alle 10 bis 20 Sekunden senden, sonst reagiert der Adapter zu spät.

Die maximale Laufzeit gilt immer, auch wenn du die Pumpe von Hand einschaltest.

## Zonen

Eine Zone ist alles, was zusammen gegossen wird. Hast du Ventile, kann eine Pumpe mehrere Zonen gießen.

![Einstellungen einer Zone](../images/zoneDe.png)

### Wassermenge

| Einstellung | So gießt der Adapter | Das brauchst du |
| --- | --- | --- |
| Dauer nach Wetter | Bei jeder Startzeit, an heißen und trockenen Tagen länger | Grunddauer |
| Kombiniert | So viel, wie seit dem letzten Mal verdunstet ist. Ist kaum etwas verdunstet, fällt der Start aus | Grunddauer, Ausrichtung |
| Berechnete Bodenfeuchte | Erst unter einem Grenzwert, berechnet aus Fläche und Erde | Fläche, Erde, Pflanzen, Ausrichtung |
| Bodenfeuchtesensor | Erst unter einem Grenzwert, Dauer nach Wetter | Sensor, Grunddauer |

Ich empfehle „Kombiniert“.

### Grunddauer

Die Grunddauer ist die Zeit, die deine ausgewachsenen Pflanzen an einem normalen Sommertag brauchen. Nimm am besten die Zeit, mit der du bisher gut gefahren bist. Kennst du sie nicht, fang kurz an und schau nach ein paar Tagen in die Erde.

Bei „Kombiniert“ zeigt `zones.<Name>.demand`, wie viel gerade fehlt. 100 % entspricht einem normalen Sommertag.

### Sonne und Dach

Stelle ein, wohin der Balkon schaut. Damit weiß der Adapter, wann die Sonne auf die Pflanzen scheint.

Zwei Winkel grenzen das weiter ein. Beide sagen, wie hoch die Sonne über dem Horizont steht, von den Pflanzen aus gesehen:

- **Sonne erst ab einer Höhe von:** Darunter verdecken Häuser oder Bäume die Sonne. Bei freier Sicht 0.
- **Dach beginnt bei einer Höhe von:** Darüber steht die Sonne hinter dem Dach. Ohne Dach 90.

Den Dachwinkel bekommst du mit einem Zollstock. Miss von den Pflanzen aus, wie hoch die Dachkante über ihnen liegt und wie weit sie waagerecht entfernt ist:

| Dachkante | Winkel |
| --- | --- |
| halb so hoch wie weit weg | 27° |
| genauso hoch wie weit weg | 45° |
| doppelt so hoch wie weit weg | 63° |

Bei einem durchsichtigen Dach trägst du noch ein, wie viel Licht durchkommt: etwa 75 % bei klarem Kunststoff, weniger bei trübem, 0 bei einem festen Dach.

Ob es passt, siehst du an `zones.<Name>.inSun`. Der Datenpunkt sagt, ob die Sonne die Zone gerade erreichen kann.

### Junge Pflanzen

Junge Pflanzen brauchen weniger. Wähle bei „Bedarf nach Jahreszeit“ die Art und trage den Pflanztag ein. Tomaten bekommen dann am Anfang die Hälfte, nach zehn Wochen die volle Menge und gegen Ende wieder weniger.

### Bodenfeuchte ohne Sensor

Für „Berechnete Bodenfeuchte“ brauchst du die Fläche und den Wasserspeicher des Bodens, etwa 1 l/m² je Zentimeter Erdtiefe. Mit Wind und Helligkeit wird das Ergebnis besser. Ein Helligkeitssensor gehört ins Freie, nicht in den Schatten des Balkons.

## Startzeiten

Ohne Startzeit gießt der Adapter nicht von selbst. Für den Anfang reicht eine am Morgen für alle Zonen.

Eine zweite am Abend lohnt sich an heißen Tagen. Im Beispiel startet sie eine Stunde vor Sonnenuntergang und nur, wenn es mindestens 28 °C warm wird.

![Startzeit für heiße Abende](../images/startTimeDe.png)

Mit „Nur einmal“ läuft eine Startzeit ein einziges Mal und schaltet sich dann ab. Sollen Feiertage anders laufen, wähle einen Datenpunkt, der an Feiertagen `true` ist.

## Wetter

Trage ein, was du hast. Ohne Temperatur gießt „Dauer nach Wetter“ immer die Grunddauer.

Fehlt dir etwas, setze den Haken bei „Fehlende Werte aus dem Internet laden“. Die Werte kommen von [Open-Meteo](https://open-meteo.com/) (CC BY 4.0), für private Nutzung kostenlos und ohne Anmeldung. Eigene Datenpunkte haben Vorrang. Übertragen wird nur dein Standort, auf zwei Nachkommastellen gerundet.

Der erwartete Regen zählt nur für Zonen, bei denen „Bekommt Regen“ gesetzt ist. Steht alles unter einem Dach, lässt du den Haken weg.

## Erster Test

1. Speichern und den Reiter „Geräte“ öffnen.
2. Auf der Karte einer Zone „Mit berechneter Dauer gießen“ drücken und hingehen: Kommt überall Wasser an?
3. Füllstand vorher und nachher vergleichen.

Mit Füllstandssensor misst der Adapter den Durchfluss nach jedem Lauf ab 20 Sekunden selbst. Ohne Sensor nimmst du den Stift auf der Karte der Zone: Schlauch in einen Eimer, Pumpe laufen lassen, Liter eintragen.

## Bedienen

![Karten im Geräte-Manager](../images/devicesDe.png)

Oben stoppst du alles oder legst eine Pause ein. Auf jeder Zone kannst du gießen, stoppen und die Automatik dieser Zone ausschalten. Hinter dem blauen Symbol gießt du mit einer eigenen Dauer.

Für vis und vis-2 gibt es das Widget „Citygardening“.

## Fass am Regenrohr

Hängt das Fass an einem Regenrohr, setze den Haken bei „Fass wird über Regen gefüllt“. Solange es regnet, darf der Füllstand nur steigen, und es kommt keine Überlaufwarnung. Füllst du bei trockenem Wetter von Hand nach, warnt der Adapter weiterhin.

Ob es regnet, erkennt er an einem Ja/Nein-Datenpunkt, an einem Regenzähler oder am Wetter aus dem Internet.

Nach jedem Regen lernt er, wie viele Liter ein Millimeter bringt. Mit einer Vorhersage weiß er dann, wie viel Wasser kommt. Ich rechne nur 70 % davon ein, weil Vorhersagen oft zu viel versprechen. Kommt trotz Regen nichts an, bekommst du eine Meldung. Meist ist dann der Filter verstopft oder der Zulauf zu.

## Wenn das Wasser knapp wird

Mit „Wasser einteilen“ gießt der Adapter rechtzeitig weniger, damit das Wasser für die eingestellten Tage reicht. Wichtige Zonen kürzt er zuletzt. Sie bekommen mindestens 70 %, normale 50 % und weniger wichtige 30 %.

## Urlaub

Trage bei `control.vacationUntil` ein, wann du zurück bist, zum Beispiel `2027-08-14`. Du erfährst dann, ob das Wasser bis dahin reicht. Im Urlaub gießt der Adapter mit 80 % der normalen Menge, das lässt sich im Reiter „Meldungen“ ändern.

## Frost und Winter

Bei Frost gießt der Adapter nicht. Kündigt sich nach milden Tagen Frost an, meldet er sich einmal, damit du Fass, Pumpe und Schläuche schützen kannst. Dafür braucht er die Tiefsttemperatur der Nacht oder das Wetter aus dem Internet.

Die Winterpause beginnt bei Kälte, nach Datum oder nach beidem. Mit Datum endet sie nach dem letzten Tag von selbst, sobald es warm genug ist. Ohne Datum bekommst du im Frühjahr nur eine Erinnerung und beendest sie mit „Pause beenden“.

## Meldungen

Wähle die Instanz aus, zum Beispiel `telegram.0`, und schicke eine Testnachricht. Auf Wunsch kommt abends ein Tagesbericht.

Für Adapter, die nicht direkt unterstützt werden, trägst du den Befehl und eine eigene Nachricht als JSON ein:

```json
{ "area": "Balkon", "type": "{{type}}", "text": "{{text}}" }
```

## Wenn etwas nicht klappt

**Es wurde nicht gegossen.** Den Grund findest du in `zones.<Name>.lastResult`, zum Beispiel „übersprungen: Frost (-1,8 °C)“. Was in den nächsten 24 Stunden geplant ist, zeigt `status.preview`.

**Die Pumpe stoppt nach wenigen Sekunden.** Dann zieht sie weniger Strom, als bei „Pumpe läuft ab“ steht. Senke den Wert oder prüfe, ob sie trocken läuft.

**Meldung „mögliches Leck“ oder „möglicherweise verstopft“.** Der Verbrauch passt nicht mehr zum gelernten Durchfluss. Hast du die Schläuche umgebaut, drücke `zones.<Name>.resetFlow`, dann lernt der Adapter neu.

**Der Füllstandssensor ist defekt.** Setze `barrel.ignoreSensor` auf `true`. Der Adapter berechnet dann den Verbrauch, bis der Sensor wieder geht.

**Das Nachfüllen ist gesperrt.** Das passiert, wenn der Füllstand nicht steigt, der Sensor schweigt oder die maximale Zeit erreicht ist. Prüfe Ventil und Schlauch, dann setze `barrel.refillLocked` auf `false`.

Findest du einen Fehler, schreib mir ein [Issue](https://github.com/backfisch88/ioBroker.citygardening/issues).
