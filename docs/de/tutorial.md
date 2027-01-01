# Citygardening – Anleitung

Mit Citygardening gießt ioBroker deine Pflanzen aus einem Regenfass. Diese Anleitung zeigt dir, wie du Fass, Pumpen und Zonen einrichtest, was die einzelnen Einstellungen bewirken und wie du den Adapter im Alltag bedienst.

Voraussetzungen, Funktionen und Datenpunkte findest du in der [README](../../README.de.md).

English version: [Tutorial](../en/tutorial.md)

---

## Inhalt

1. [So arbeitet der Adapter](#so-arbeitet-der-adapter)
2. [Das Fass einrichten](#das-fass-einrichten)
3. [Pumpen anlegen](#pumpen-anlegen)
4. [Gießzonen anlegen](#gießzonen-anlegen)
5. [Wassermenge festlegen](#wassermenge-festlegen)
6. [Sonne, Dach und Regen](#sonne-dach-und-regen)
7. [Startzeiten](#startzeiten)
8. [Wetterdaten](#wetterdaten)
9. [Die Anlage testen](#die-anlage-testen)
10. [Im Alltag bedienen](#im-alltag-bedienen)
11. [Citygardening im Geräte-Tab von ioBroker](#citygardening-im-geräte-tab-von-iobroker)
12. [Fass am Regenrohr](#fass-am-regenrohr)
13. [Wenn das Wasser knapp wird](#wenn-das-wasser-knapp-wird)
14. [Urlaub](#urlaub)
15. [Frost und Winterpause](#frost-und-winterpause)
16. [Meldungen](#meldungen)
17. [Wenn etwas nicht klappt](#wenn-etwas-nicht-klappt)

---

## So arbeitet der Adapter

Citygardening kennt drei Bausteine:

- **Das Fass** ist dein Wasservorrat.
- **Eine Pumpe** holt das Wasser aus dem Fass. Der Adapter schaltet sie über eine schaltbare Steckdose oder ein Relais.
- **Eine Gießzone** ist eine Gruppe von Pflanzen, die gemeinsam Wasser bekommt, zum Beispiel alle Tomatenkübel an einem Schlauch.

Zu den eingestellten Startzeiten prüft der Adapter für jede Zone, ob sie Wasser braucht und wie lange die Pumpe dafür laufen muss.

---

## Das Fass einrichten

Wähle im Reiter „Fass“ zuerst aus, was dein Füllstandssensor liefert. Ein Ultraschallsensor misst zum Beispiel den Abstand zum Wasser. Dafür braucht der Adapter drei Messwerte:

| Einstellung | Was du einträgst |
| --- | --- |
| Abstand Sensor bis Boden | Den Messwert bei ganz leerem Fass |
| Abstand bei vollem Fass | Den Messwert, wenn das Fass voll ist |
| Abstand, ab dem die Pumpe Luft zieht | Den Messwert, bei dem die Pumpe kein Wasser mehr ansaugt, meist ein paar Zentimeter über dem Boden |

Bei einem runden oder eckigen Fass trägst du außerdem Durchmesser oder Kantenlängen ein. Daraus berechnet der Adapter, wie viele Liter im Fass sind.

<p align="center"><img src="../images/barrelDe.png" width="600" alt="Sensor und Form des Fasses"><br><sub>Hier wählst du den Sensor aus und beschreibst die Form des Fasses.</sub></p>

### Bauchige Fässer ausmessen

Ist dein Fass bauchig oder schief, stimmt die berechnete Literzahl nicht genau. Dann kannst du das Fass ausmessen:

1. Leere das Fass.
2. Öffne den Reiter „Geräte“ und tippe auf der Karte „Regenfass“ auf „Fass ausmessen“.
3. Fülle 5 bis 10 Liter Wasser ein und trage die Menge ein.
4. Wiederhole das, bis das Fass voll ist, und speichere die Punkte.

Der Adapter merkt sich zu jeder Wasserhöhe die passende Literzahl.

### Ohne Füllstandssensor

Auch ohne Sensor kannst du den Adapter verwenden. Trage dazu ein, wie viele Liter die Pumpe aus dem vollen Fass entnehmen kann. Der Adapter zieht nach jedem Gießen den geschätzten Verbrauch ab. Ist das Fass wieder voll, tippst du auf der Karte auf „Fass wurde aufgefüllt“.

### Wenn die Messwerte springen

Ultraschallsensoren liefern manchmal einzelne falsche Werte. Der Adapter glättet sie deshalb. Reicht das nicht, erhöhe „Werte für den Median“. Große Sprünge, die über „Größter Sprung“ liegen, übernimmt der Adapter erst, wenn sie sich mehrmals bestätigen.

---

## Pumpen anlegen

Lege im Reiter „Pumpen“ für jede Pumpe einen Eintrag an und wähle den Datenpunkt, der sie ein- und ausschaltet. Hängen zwei Pumpen an derselben Steckdose, laufen sie immer gemeinsam. Lege sie dann als eine Pumpe an.

### Leistung messen

Manche Steckdosen messen, wie viel Strom gerade fließt. Wähle diesen Datenpunkt aus, wenn deine Steckdose das kann. Unter „Pumpe läuft ab“ trägst du eine Wattzahl ein, die deine Pumpe im normalen Betrieb sicher überschreitet. Bleibt der Messwert darunter, schaltet der Adapter die Pumpe ab und meldet eine Störung.

Die Steckdose sollte ihren Messwert mindestens alle 10 bis 20 Sekunden senden. Sonst bemerkt der Adapter eine trocken laufende Pumpe zu spät.

### Maximale Laufzeit

Für jede Pumpe legst du fest, wie lange sie höchstens laufen darf. Diese Grenze gilt immer, auch wenn du die Pumpe von Hand einschaltest.

---

## Gießzonen anlegen

Lege im Reiter „Zonen“ eine Zone an, gib ihr einen Namen und wähle die Pumpe. Hast du Magnetventile eingebaut, kann eine Pumpe nacheinander mehrere Zonen gießen. Dann wählst du für jede Zone zusätzlich das Ventil aus.

<p align="center"><img src="../images/zoneDe.png" width="600" alt="Einstellungen einer Zone"><br><sub>Die Einstellungen einer Zone mit Pumpe, Wassermenge und Grunddauer.</sub></p>

---

## Wassermenge festlegen

Bei jeder Zone wählst du aus, wonach sich die Wassermenge richtet:

| Einstellung | So gießt der Adapter | Das brauchst du |
| --- | --- | --- |
| Dauer nach Wetter | Zu jeder Startzeit, an heißen und trockenen Tagen länger | Grunddauer |
| Kombiniert | Er ersetzt das Wasser, das seit dem letzten Gießen verdunstet ist. Ist kaum etwas verdunstet, fällt der Start aus | Grunddauer, Ausrichtung des Balkons |
| Berechnete Bodenfeuchte | Erst wenn die Erde laut Berechnung zu trocken ist | Fläche, Erde, Pflanzen, Ausrichtung |
| Bodenfeuchtesensor | Erst wenn der Sensor zu wenig Feuchte misst | Sensor, Grunddauer |

Für die meisten Balkone passt „Kombiniert“ gut, weil du dafür keinen zusätzlichen Sensor brauchst.

### Grunddauer

Die Grunddauer gilt pro Startzeit: So lange soll die Pumpe bei einem Start an einem normalen Sommertag laufen, damit ausgewachsene Pflanzen genug Wasser bekommen. Legst du zwei Startzeiten am Tag an, läuft sie an so einem Tag zweimal so lange. Hast du bisher mit einer festen Zeit gegossen, übernimm diese. Sonst beginne mit einer kurzen Zeit und prüfe nach ein paar Tagen mit dem Finger, ob die Erde noch feucht ist.

Bei „Kombiniert“ zeigt der Datenpunkt `zones.<Name>.demand`, wie viel Wasser der Zone gerade fehlt. 100 % entspricht dem Bedarf eines normalen Sommertags.

### Junge Pflanzen

Frisch gepflanzte Tomaten oder Blumen haben erst wenige Blätter und verbrauchen deshalb weniger Wasser als ausgewachsene Pflanzen. Damit sie nicht zu nass stehen, wählst du bei „Bedarf nach Jahreszeit“ die Pflanzenart und trägst unter „Gepflanzt am“ den Tag ein.

Der Adapter kürzt die Wassermenge dann automatisch. Tomaten, Gurken und Paprika bekommen in den ersten drei Wochen die Hälfte. Danach steigt die Menge bis zur zehnten Woche auf den vollen Wert. Gegen Ende der Ernte sinkt sie wieder. Für Balkonblumen und Kräuter gelten eigene, ähnliche Verläufe. Willst du immer gleich viel gießen, lässt du die Auswahl auf „Immer gleich“.

### Berechnete Bodenfeuchte

Bei dieser Einstellung schätzt der Adapter, wie feucht die Erde ist, ohne dass ein Sensor darin steckt. Er rechnet mit ein, was verdunstet, was es geregnet hat und was er gegossen hat. Gegossen wird zur Startzeit nur, wenn die berechnete Feuchte unter 50 % liegt, und dann so viel, bis 90 % erreicht sind. Beide Werte kannst du ändern.

Dafür braucht er zwei Angaben, die du bei „Kombiniert“ nicht brauchst:

- **Fläche:** die Oberfläche der Erde in allen Töpfen und Kästen der Zone, in Quadratmetern.
- **Wasserspeicher des Bodens:** wie viel Wasser die Erde halten kann. Als Faustregel gilt 1 l/m² je Zentimeter Erdtiefe. Ein 20 cm tiefer Kasten speichert also etwa 20 l/m².

Ein Beispiel mit fünf runden Töpfen, je 30 cm im Durchmesser und mit 25 cm Erde: Jeder Topf hat etwa 0,07 m², zusammen sind das 0,35 m². Der Speicher ist 25 l/m². Um von 50 auf 90 % zu kommen, gießt der Adapter 3,5 Liter. Wie lange die Pumpe dafür läuft, rechnet er aus ihrer Wassermenge, deshalb sollte diese stimmen.

Genauer wird die Schätzung, wenn du im Reiter „Wetter“ auch Wind und Helligkeit einträgst. Der Helligkeitssensor sollte dafür frei unter dem Himmel messen und nicht im Schatten des Balkons.

---

## Sonne, Dach und Regen

Pflanzen in der Sonne verbrauchen mehr Wasser als Pflanzen im Schatten. Wähle deshalb bei jeder Zone, in welche Himmelsrichtung der Balkon zeigt.

Mit zwei Winkeln beschreibst du, wann etwas die Sonne verdeckt. Beide geben an, wie hoch die Sonne über dem Horizont steht, von den Pflanzen aus gesehen:

- **Sonne erst ab einer Höhe von:** Steht die Sonne tiefer, liegt die Zone im Schatten von Häusern oder Bäumen gegenüber. Bei freier Sicht trägst du 0 ein.
- **Dach beginnt bei einer Höhe von:** Steht die Sonne höher, ist sie hinter dem Dach oder dem Balkon darüber verschwunden. Ohne Dach trägst du 90 ein.

### Den Winkel zum Dach messen

Im Reiter „Zonen“ steht unter der Liste ein kleiner Rechner. Trag dort beide Maße in Zentimetern ein und übernimm den angezeigten Winkel bei der Zone unter „Dach beginnt bei einer Höhe von“. Von Hand geht es so:

1. Miss, wie viel höher die vordere Dachkante liegt als die Pflanzen. Es zählt der Höhenunterschied zwischen beiden, nicht die Höhe über dem Boden.
2. Miss, wie weit die Dachkante waagerecht von den Pflanzen entfernt ist, also bis zu der Stelle senkrecht unter der Kante.
3. Teile die Höhe durch den Abstand und lies den Winkel ab.

| Höhe ÷ Abstand | Winkel |
| --- | --- |
| 0,25 | 14° |
| 0,5 | 27° |
| 0,75 | 37° |
| 1 | 45° |
| 1,5 | 56° |
| 2 | 63° |
| 3 | 72° |

Ein Beispiel: Die Pflanzen stehen in 40 cm Höhe und die Dachkante in 2,40 m, sie liegt also 2 m höher. Waagerecht ist sie 1,50 m entfernt. 2 ÷ 1,5 ergibt 1,3, das sind etwa 53°. Auf ein paar Grad kommt es nicht an.

<p align="center"><img src="../images/roofDe.png" width="600" alt="Winkel zur Dachkante, von den Pflanzen aus gemessen"><br><sub>Die Dachkante liegt 1 m höher als die Pflanzen und ist 2 m entfernt: 27°.</sub></p>

Du kannst auch mit der Handykante von den Pflanzen zur Dachkante peilen und den Winkel in einer Wasserwaagen-App ablesen.

Den Winkel für Häuser, Bäume oder die Brüstung gegenüber misst du genauso: Höhe über den Pflanzen geteilt durch den Abstand.

Ist das Dach lichtdurchlässig, trägst du außerdem ein, wie viel Licht durchkommt. Bei klarem Kunststoff sind das etwa 75 %, bei trübem weniger, bei einem festen Dach 0.

Den Haken „Bekommt Regen“ setzt du nur bei Zonen, die wirklich nass werden, wenn es regnet. Steht alles unter einem Dach, lässt du ihn weg.

Ob deine Angaben passen, zeigt der Datenpunkt `zones.<Name>.inSun`. Er ist `true`, solange die Sonne die Zone erreichen kann.

---

## Startzeiten

Der Adapter gießt nur zu den Zeiten, die du im Reiter „Startzeiten“ anlegst. Für den Anfang reicht eine Startzeit am Morgen für alle Zonen.

An heißen Tagen lohnt sich eine zweite am Abend. Im Beispiel startet sie eine Stunde vor Sonnenuntergang, aber nur an Tagen, an denen es mindestens 28 °C warm wird.

<p align="center"><img src="../images/startTimeDe.png" width="600" alt="Startzeit für heiße Abende"><br><sub>Eine zusätzliche Startzeit für heiße Tage.</sub></p>

Soll eine Startzeit nur ein einziges Mal laufen, setzt du den Haken bei „Nur einmal“. Sollen an Feiertagen andere Zeiten gelten, wählst du einen Datenpunkt aus, der an Feiertagen `true` ist.

---

## Wetterdaten

Im Reiter „Wetter“ trägst du die Datenpunkte ein, die du hast, zum Beispiel von einem Wetteradapter oder einer eigenen Wetterstation. Alle Felder sind freiwillig. Ohne Temperatur kann „Dauer nach Wetter“ die Zeit allerdings nicht anpassen und gießt immer die Grunddauer.

Fehlen dir Werte, setzt du den Haken bei „Fehlende Werte aus dem Internet laden“. Der Adapter holt sie dann von [Open-Meteo](https://open-meteo.com/) (CC BY 4.0). Der Dienst ist für die private Nutzung kostenlos und braucht keine Anmeldung. Deine eigenen Datenpunkte haben immer Vorrang. An den Dienst wird nur dein Standort übertragen, auf zwei Nachkommastellen gerundet.

---

## Die Anlage testen

Prüfe nach dem Einrichten jede Zone einmal selbst:

1. Speichere die Einstellungen.
2. Öffne den Reiter „Geräte“ und tippe auf der Karte der Zone auf „Mit berechneter Dauer gießen“.
3. Schau dir währenddessen die Pflanzen an. Tropft oder fließt an jedem Topf Wasser, oder bleibt einer trocken, weil ein Schlauch verrutscht oder verstopft ist?
4. Vergleiche den Füllstand vorher und nachher, ob der Verbrauch ungefähr passt.

### Durchfluss messen

Der Adapter muss wissen, wie viel Wasser je Minute durch eine Zone fließt. Mit Füllstandssensor misst er das nach jedem Gießen von mindestens 20 Sekunden selbst.

Ohne Sensor misst du es einmal von Hand: Lege den Schlauch in einen Eimer und tippe auf der Karte der Zone auf „Durchfluss mit Eimer ausmessen“. Die Pumpe läuft dann 60 Sekunden. Trage danach ein, wie viele Liter im Eimer sind.

---

## Im Alltag bedienen

Im Reiter „Geräte“ siehst du Karten für das Fass, die Pumpen und die Zonen. Oben kannst du alles stoppen oder die Automatik pausieren. Auf der Karte einer Zone kannst du gießen, stoppen und die Automatik dieser Zone ausschalten. Über „Jetzt gießen“ bestimmst du selbst, wie lange gegossen wird.

<p align="center"><img src="../images/devicesDe.png" width="600" alt="Karten im Geräte-Manager"><br><sub>Fass, Pumpen und Zonen als Karten.</sub></p>

Für vis und vis-2 gibt es außerdem das Widget „Citygardening“.

---

## Citygardening im Geräte-Tab von ioBroker

Der Adapter „Geräte“ (`devices`) zeigt die Geräte aus allen Adaptern an einer Stelle. Andere Adapter, etwa für Visualisierung oder Sprachassistenten, nutzen dieselbe Erkennung.

Damit eine Gießzone dort erscheint, weist du ihr einen Raum oder eine Funktion zu:

1. Öffne im Admin „Objekte“ und suche `citygardening.0.zones`.
2. Weise dem Eintrag der Zone, zum Beispiel `citygardening.0.zones.tomaten`, einen Raum wie „Balkon“ zu.
3. Öffne den Tab „Geräte“.

Die Zone wird als schaltbares Gerät erkannt. Einschalten gießt mit der Dauer aus `zones.<Name>.manualDuration`, ausschalten stoppt das Gießen.

### Eigene Kacheln in ioBroker.devices

Für die Zonen und das Regenfass bringt Citygardening eigene Kacheln mit:

1. Öffne die Oberfläche von ioBroker.devices und wechsle mit dem Schraubenschlüssel in den Bearbeitungsmodus.
2. Tippe auf das Plus und wähle unter „Citygardening“ die Kachel für eine Zone oder das Regenfass.
3. Wähle in den Einstellungen der Kachel die Zone aus.

Eine Zonen-Kachel zeigt, was die Zone gerade tut und wann sie wieder dran ist. In der Größe 2×1 hat sie einen Knopf für den Testlauf von 60 Sekunden, während des Gießens wird daraus „Stopp“. Die Fass-Kachel zeigt den Füllstand, wie lange das Wasser reicht und Warnungen. Ein Tipp auf eine Kachel öffnet alle Details.

---

## Fass am Regenrohr

Füllt sich dein Fass über ein Regenrohr, setzt du im Reiter „Fass“ den Haken bei „Fass wird über Regen gefüllt“. Während es regnet, darf der Füllstand dann nur steigen, und du bekommst keine Überlaufwarnung. Füllst du bei trockenem Wetter von Hand nach, warnt dich der Adapter weiterhin vor dem Überlaufen.

Dass es regnet, erkennt der Adapter an einem Regensensor (Ja/Nein), an einem Regenzähler oder am Wetter aus dem Internet.

Nach jedem Regen lernt er, wie viele Liter ein Millimeter Regen in dein Fass bringt. Zusammen mit der Wettervorhersage schätzt er dann, wie viel Wasser in den nächsten 24 Stunden dazukommt. Weil Vorhersagen oft mehr Regen versprechen, als fällt, rechnet er nur mit 70 % davon. Regnet es und im Fass kommt nichts an, bekommst du eine Meldung. Dann ist meist der Filter verstopft oder der Zulauf geschlossen.

---

## Wenn das Wasser knapp wird

Aktivierst du „Wasser einteilen“, gießt der Adapter schon frühzeitig etwas weniger, damit der Vorrat für die eingestellte Zahl an Tagen reicht. Für jede Zone legst du fest, wie wichtig sie ist:

| Wichtigkeit | Bekommt mindestens |
| --- | --- |
| Wichtig, zuletzt kürzen | 70 % |
| Normal | 50 % |
| Weniger wichtig, zuerst kürzen | 30 % |

---

## Urlaub

Trage in den Datenpunkt `control.vacationUntil` das Datum deiner Rückkehr ein, zum Beispiel `2027-08-14`. Der Adapter sagt dir dann, ob das Wasser bis dahin reicht. Während des Urlaubs gießt er mit 80 % der normalen Menge. Diesen Wert änderst du im Reiter „Meldungen“.

---

## Frost und Winterpause

Bei Frost gießt der Adapter nicht. Folgt auf milde Tage der erste Frost, schickt er dir eine Meldung, damit du Fass, Pumpe und Schläuche schützen kannst. Dafür braucht er die Tiefsttemperatur der Nacht, entweder von einem eigenen Datenpunkt oder aus dem Internet.

Für die Winterpause gibt es zwei Möglichkeiten, die du auch kombinieren kannst:

- **Nach Temperatur:** Die Pause beginnt, wenn es tagsüber kalt bleibt. Im Frühjahr erinnert dich der Adapter, und du beendest die Pause mit „Pause beenden“.
- **Nach Datum:** Die Pause gilt vom ersten bis zum letzten Tag, den du einträgst. Danach endet sie von selbst, sobald es warm genug ist.

---

## Meldungen

Wähle im Reiter „Meldungen“ den Adapter, der dir Nachrichten schicken soll, zum Beispiel `telegram.0`, und schicke eine Testnachricht. Auf Wunsch bekommst du abends einen Tagesbericht.

Für Adapter, die nicht direkt unterstützt werden, trägst du den Befehl und eine eigene Nachricht als JSON ein:

```json
{ "area": "Balkon", "type": "{{type}}", "text": "{{text}}" }
```

---

## Wenn etwas nicht klappt

### Es wurde nicht gegossen

Den Grund findest du im Datenpunkt `zones.<Name>.lastResult`, zum Beispiel „übersprungen: Frost (-1,8 °C)“. Was in den nächsten 24 Stunden geplant ist, steht in `status.preview`.

### Die Pumpe stoppt nach wenigen Sekunden

Dann misst die Steckdose weniger Watt, als du unter „Pumpe läuft ab“ eingetragen hast. Prüfe zuerst, ob die Pumpe trocken läuft. Läuft sie normal, trägst du einen niedrigeren Wert ein.

### Meldung über ein Leck oder eine Verstopfung

Der gemessene Verbrauch passt nicht mehr zum gelernten Durchfluss. Kontrolliere Schläuche und Tropfer. Hast du absichtlich etwas umgebaut, drückst du `zones.<Name>.resetFlow`, und der Adapter lernt den Durchfluss neu.

### Der Füllstandssensor ist defekt

Setze den Datenpunkt `barrel.ignoreSensor` auf `true`. Der Adapter berechnet den Verbrauch dann, bis der Sensor wieder funktioniert.

### Das Nachfüllen ist gesperrt

Der Adapter sperrt das Nachfüllen, wenn der Füllstand nicht steigt, der Sensor keine Werte liefert oder die maximale Zeit erreicht ist. Prüfe Ventil und Schlauch und setze dann `barrel.refillLocked` auf `false`.

---

Fehler oder Wünsche kannst du gern als [Issue auf GitHub](https://github.com/backfisch88/ioBroker.citygardening/issues) melden.
