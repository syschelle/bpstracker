# BPSTracker

**BPSTracker** ist eine selbst gehostete Webanwendung zur Überwachung eines Balkon-Photovoltaik-Systems. Die Anwendung erfasst Leistungs- und Energiewerte von Shelly-Geräten, bereitet diese in einem responsiven Dashboard auf und stellt optionale Zusatzfunktionen wie Kindle-Anzeige, Luftdaten, JSON-API, Simulation, verschlüsselte Backups und Akku-Amortisationsberechnung bereit.

Das Projekt ist für den lokalen Betrieb im Heimnetz gedacht. Backend und Datenbank laufen innerhalb des Docker-Netzwerks; nach außen wird nur die Weboberfläche bereitgestellt.

---

## Inhaltsverzeichnis

- [Screenshots](#screenshots)
- [Hauptfunktionen](#hauptfunktionen)
- [Architektur](#architektur)
- [Systemvoraussetzungen](#systemvoraussetzungen)
- [Geräte-Zweck](#geräte-zweck)
- [Unterstützte Geräte](#unterstützte-geräte)
- [Installation mit Docker](#installation-mit-docker)
- [Betrieb mit vorgebauten Docker-Images](#betrieb-mit-vorgebauten-docker-images)
- [Setup in der Weboberfläche](#setup-in-der-weboberfläche)
- [Dashboard](#dashboard)
- [Historie](#historie)
- [Simulation](#simulation)
- [Kindle-Display](#kindle-display)
- [Öffentliches Dashboard](#öffentliches-dashboard)
- [JSON-API](#json-api)
- [Ortsnetz-Auslastung-Integration](#ortsnetz-auslastung-integration)
- [Luftdatensensor](#luftdatensensor)
- [Amortisations-Achievements](#amortisations-achievements)
- [Akku-Amortisationsberechnung](#akku-amortisationsberechnung)
- [Verschlüsselte Backups](#verschlüsselte-backups)
- [Werte zurücksetzen](#werte-zurücksetzen)
- [Datenaufbewahrung](#datenaufbewahrung)
- [Raspberry Pi Hinweise](#raspberry-pi-hinweise)
- [Updates](#updates)
- [Sicherheit](#sicherheit)
- [Lizenz](#lizenz)

---

## Screenshots

### Dashboard-Übersicht

![BPSTracker dashboard overview](docs/images/dashboard-overview.png)

### Historie mit Simulationsmodus

![BPSTracker history with simulation mode](docs/images/history-simulation.png)

### Setup-Übersicht

![BPSTracker setup overview](docs/images/setup-overview.png)

### Mobile Ansicht

![BPSTracker mobile view](docs/images/mobile.png)


---

## Hauptfunktionen

- Überwachung von Balkon-PV-Erzeugung und Haus-/Netzbezug
- Unterstützung für Shelly-Geräte
- responsives Web-Dashboard
- helle und dunkle Darstellung mit gespeicherter Theme-Auswahl
- Tagesbilanz und Gesamtbilanz
- Kosten- und Einsparungsübersicht
- Amortisationsanzeige für das Balkonkraftwerk
- optionale Akku-Amortisationsberechnung
- optionale Simulation für Demo- und Testbetrieb
- optionale Luftdatenanzeige im Header
- optionale Kindle-kompatible PNG-Anzeige
- optionale JSON-API für aktuelle Werte
- optionale Ortsnetz-Auslastung-Integration mit 5-Minuten-Übertragung
- optionales öffentliches Dashboard ohne Login
- verschlüsselte Admin-Backups
- Reset-Funktion für Messwerte
- Docker-Deployment
- Multi-Arch-Docker-Images für `linux/amd64` und `linux/arm64`

---

## Systemvoraussetzungen

BPSTracker ist für den selbst gehosteten Betrieb als Docker-Anwendung gedacht.

Mindestvoraussetzungen:

- Linux-Host mit Docker Engine
- Docker Compose Plugin
- Git zum Klonen und Aktualisieren des Repositorys
- 64-Bit-Betriebssystem
- Netzwerkzugriff vom BPSTracker-Host auf die konfigurierten Shelly-Geräte
- moderner Browser für die Weboberfläche

Empfohlene Hardware:

- Raspberry Pi 3 / 4 / 5 mit 64-Bit-Betriebssystem
- Raspberry Pi Zero 2 W mit 64-Bit-Betriebssystem für kleinere Installationen
- x86_64 Mini-PC, NAS oder Server
- mindestens 1 GB RAM
- persistenter Speicher für PostgreSQL-Daten und Backups

Unterstützte Container-Plattformen:

```text
linux/amd64
linux/arm64
```

Raspberry-Pi-Prüfung:

```bash
uname -m
```

Empfohlenes Ergebnis:

```text
aarch64
```

Für Raspberry-Pi-Systeme wird ein 64-Bit-Betriebssystem empfohlen, damit die `linux/arm64` Images verwendet werden können.

Benötigte Netzwerkports:

```text
5173  Weboberfläche / Frontend
5432  PostgreSQL, nur internes Docker-Netzwerk
8000  Backend-API, nur internes Docker-Netzwerk
```

Nur der Frontend-Port muss im lokalen Netzwerk erreichbar sein. Backend und Datenbank sollten im Docker-Netzwerk bleiben.

---

## Architektur

Das folgende Schema zeigt einen möglichen BPSTracker-Aufbau mit getrenntem Netzbezug und separat gemessener Balkonsolar-Erzeugung:

![Möglicher Aufbau des BPSTracker-Systems](docs/images/bpstracker-system-setup-de.png)


## Hilfe in der Anwendung

Nach dem Login können Benutzer in der Seitenleiste **Hilfe** öffnen. Die Hilfeseite zeigt die README-Dokumentation direkt in der Anwendung. Beim Wechsel der Oberflächensprache wird automatisch zwischen deutscher und englischer Dokumentation umgeschaltet.

BPSTracker besteht aus mehreren Komponenten:

```text
frontend/   React/Vite-Weboberfläche
backend/    FastAPI-Backend
postgres    PostgreSQL-Datenbank
nginx       statische Auslieferung und API-Proxy im Frontend-Container
```

Typischer Betrieb:

```text
Browser / Kindle / API-Client
        |
        v
Frontend / nginx Host-Port :5173 → Container :8080
        |
        v
Backend / FastAPI :8000
        |
        v
PostgreSQL
```

---

## Geräte-Zweck

Jedes Shelly-Gerät kann im Setup einen Zweck bekommen:

```text
Automatisch erkennen
Hausbezug / Netz
Solar / Einspeisung
Verbraucher / Sonstiges
Ignorieren
```

Damit können auch mehrere Solar-/Einspeisegeräte sauber konfiguriert werden. Geräte mit dem Zweck **Solar / Einspeisung** werden für Dashboard, Historie, JSON-API und Kindle-Display summiert.

Verhalten:

- **Hausbezug / Netz**: wird als Haus-/Netzzähler verwendet
- **Solar / Einspeisung**: wird als Solarproduktion / Einspeisung gewertet
- **Verbraucher / Sonstiges**: bleibt als Messwert sichtbar, wird aber nicht als Hauptquelle für Netz oder Solar gezählt
- **Ignorieren**: wird aus berechneten Dashboard-Werten ausgeschlossen
- **Automatisch erkennen**: nutzt das bisherige Verhalten anhand der Shelly-Messquelle

Negative Leistungswerte bei Solar-/Einspeisegeräten werden für berechnete Werte als positive Solarproduktion gewertet.

---

## Unterstützte Geräte

BPSTracker ist auf Shelly-basierte Messungen ausgelegt.

Typische Geräte:

- Shelly 3EM Gen1
- Shelly Pro 3EM Gen2
- Shelly 2PM Gen4
- generische Shelly-NG-Geräte

Die Anwendung unterscheidet zwischen Netz-/Hausbezug und Solarerzeugung. Für die Solarproduktion wird typischerweise ein Shelly-Schalt-/Messkanal am Wechselrichter oder der PV-Einspeisung verwendet.

Kompatible Shelly 3EM / Pro 3EM Geräte können zusätzlich eine echte Netzfrequenz liefern. BPSTracker speichert sie als `frequency_hz`, zeigt sie im **Gerätestatus** an und kann sie an die optionale Ortsnetz-Auslastung-Integration weitergeben. Fehlende Frequenzwerte werden nicht geschätzt.

---

## Installation mit Docker

Repository klonen:

```bash
git clone https://github.com/syschelle/bpstracker.git
cd bpstracker
```

Start mit Installationsauswahl:

```bash
bash ./deploy.sh
```

Für unbeaufsichtigte Installationen kann die Sprache direkt übergeben werden:

```bash
bash ./deploy.sh --language de
bash ./deploy.sh --language en
```

Das Installationsskript fragt zuerst nach der Skriptsprache und danach, ob die reguläre Installation oder die Raspberry-Pi-Zero-2-W-/Low-Resource-Installation verwendet werden soll. Es erzeugt `.env` aus sicheren Zufallswerten und kopiert `.env.example` **nicht** für den Produktivbetrieb. Die gewählte Sprache wird als `BPSTRACKER_LANGUAGE` und `BPSTRACKER_DEFAULT_LANGUAGE` gespeichert, damit die Web-Ersteinrichtung direkt in derselben Sprache startet. Der generierte `SECRET_KEY` wird am Ende der Installation einmal in der Konsole angezeigt; sicher aufbewahren und nach Produktivstart nicht mehr ändern, weil damit Shelly-Passwörter und 2FA-Secrets geschützt werden.

Bei einer frischen Datenbank öffnet sich in der Weboberfläche zuerst die Ersteinrichtung. Dort legt der erste Anwender den Admin-Benutzernamen und das Admin-Passwort fest. In `.env` werden keine Admin- oder Viewer-Zugangsdaten ausgeliefert.

Die Weboberfläche ist anschließend erreichbar unter:

```text
http://<ip-adresse>:5173
```

---

## Betrieb mit vorgebauten Docker-Images

BPSTracker kann über GitHub Actions als Multi-Arch-Docker-Image gebaut werden.

Verwendete Images:

```text
ghcr.io/syschelle/bpstracker-backend:latest
ghcr.io/syschelle/bpstracker-frontend:latest
```

Unterstützte Plattformen:

```text
linux/amd64
linux/arm64
```

Betrieb mit vorgebauten Images:

```bash
docker compose -f docker-compose.images.yml pull
docker compose -f docker-compose.images.yml up -d
```

Oder mit Script:

```bash
bash ./deploy-images.sh
```

Für einen festen Release-Stand kann in `.env` gesetzt werden:

```env
BPSTRACKER_IMAGE_TAG=v0.3.1
```

Dann wird genau dieser Release verwendet.

---

## Setup in der Weboberfläche

Im Setup können unter anderem konfiguriert werden:

- Sprache
- Zeitzone
- GitHub-Repository-Link
- Kindle-Display
- Simulation
- JSON-API
- Ortsnetz-Auslastung-Integration
- Auswahl des Netz-Messgeräts sowie Standortdaten für Ortsnetz
- Admin-Zugang und optionaler Viewer-Zugang
- Finanzwerte
- Akku-Amortisationsberechnung
- verschlüsselte Backups
- Werte-Reset
- Datenaufbewahrung
- Luftdatensensor
- Geräte

Die Sprache im Setup ist die serverseitige Standardsprache. Sie wird unter anderem für serverseitig erzeugte Ausgaben wie das Kindle-Display verwendet. Zusätzlich gibt es im Header einen Sprachumschalter, der nur die Browser-Sprache per Cookie ändert.

Die Weboberflächen-Texte liegen als Locale-Dateien mit Metadaten unter:

```text
frontend/src/i18n/locales/
```

Aus diesen Dateien leitet das Frontend die verfügbaren Sprachen automatisch ab. Jede Sprache enthält einen `meta`-Block mit Sprachcode, Anzeigename, Browser-Locale und Hilfedatei sowie die eigentlichen Übersetzungen. Der Build prüft mit `npm run check-i18n`, dass alle Sprachen dieselben Schlüssel wie die englische Basissprache enthalten. Neue UI-Sprachen können dadurch über eine zusätzliche Datei, zum Beispiel `frontend/src/i18n/locales/fr.json`, ergänzt werden.

Die Zeitzone wird als IANA-Zeitzone gespeichert, zum Beispiel:

```text
Europe/Berlin
```

Sommerzeit und Winterzeit werden dadurch automatisch berücksichtigt.

---

## Dashboard

Das Dashboard zeigt unter anderem:

- aktuellen Netz-/Hausbezug
- aktuelle Solarproduktion
- Tagesbilanz
- Gesamtbilanz
- Tageskostenbilanz
- Gesamtkostenbilanz
- Amortisation
- Batterieamortisation, falls aktiviert
- zusammengeführter Gerätestatus mit aktuellen Messwerten
- Phasenleistung, Spannung und Strom, sofern vom Gerät geliefert
- gemessene Netzfrequenz in Hz bei kompatiblen Shelly-Messgeräten
- automatisch ausgeblendete optionale Messwertspalten, wenn sie nicht konfiguriert oder nicht vorhanden sind
- Luftdaten im Header, falls aktiviert
- kompakter Ortsnetz-API-Status im Header mit Übertragungszustand, HTTP-Status und letzter erfolgreicher Übertragung
- Simulationshinweis, falls der Demo-Modus aktiv ist



Die Kachel **Hausbezug / Home import** zeigt den aktuellen Gesamtverbrauch, darunter den vorzeichenbehafteten Netzbezug beziehungsweise die Einspeisung und danach die aktuelle Solarleistung. Die drei Werte werden in gleicher Schriftgröße dargestellt; die frühere Trennlinie vor dem Solarwert entfällt.

In der Kachel **Hausbezug / Home import** wird der Wert farblich markiert:

```text
negativ  → rot
0 W      → grün
positiv  → Standard-Textfarbe
```

Bei aktivierter Simulation wird im Header angezeigt:

```text
Du bist in der Matrix 😎 Simulation läuft!
```

---

## Historie

Die Historie zeigt Messwerte als Zeitreihe.

Die Darstellung enthält getrennte Kurven für:

- Solarproduktion
- Netzbezug
- Einspeisung

Die Werte sind farblich getrennt, damit sie leichter unterschieden werden können. Solar ist grün, Netzbezug blau und Einspeisung rot. Einspeisung wird positiv dargestellt, um sie im Diagramm besser mit Solar und Netzbezug vergleichen zu können.

---

## Simulation

Der Simulationsmodus kann im Setup aktiviert werden.

In den Simulationseinstellungen kann der maximale Solar-Output in Watt gesetzt werden. Dieser Wert begrenzt die erzeugte PV-Kurve, damit die Simulation zu dem passt, was die echte Anlage tatsächlich liefern könnte. Zusätzlich können eine Grundlast für Tag und eine Grundlast für Nacht in Watt gesetzt werden. Diese Werte bilden den dauerhaften Verbrauchssockel; simulierte Spitzen wie Waschmaschine, Wasserkocher, Kochen oder Kaffeeautomat werden weiterhin zusätzlich daraufgerechnet.

Er simuliert:

- eine konfigurierbare Balkon-PV-/Solaranlage mit maximalem simuliertem Output in Watt
- einen typischen 2-Personen-Haushalt
- konfigurierbare Grundlast für Tag und Nacht
- realistische Tagesverläufe
- Morgen- und Abendspitzen
- Haushaltsgeräte-Spikes zusätzlich zur Grundlast
- Wolken- und Erzeugungsschwankungen
- saisonale Solarvariation

Die Simulation betrifft:

- Dashboard
- Historie
- aktuelle Messwerte
- JSON-API
- Kindle-Display
- Luftdatenanzeige

Die Simulation schreibt keine produktiven Messwerte in die Messwerttabellen. Wenn die Simulation deaktiviert wird, verschwinden die simulierten Werte wieder aus der Anzeige.

Im Simulationsmodus werden auch konfigurierte Geräte anhand ihres Zwecks simuliert. So können Geräte im Setup geplant werden, obwohl sie physisch noch nicht vorhanden sind. Mehrere Geräte mit dem Zweck **Solar / Einspeisung** werden simuliert, aufgeteilt und für die berechneten Anzeigen summiert.

---

## Kindle-Display

BPSTracker kann ein Kindle-kompatibles PNG erzeugen:

```text
http://<ip-adresse>:5173/api/kindle/display.png
```

Die Datei wird im Hintergrund erzeugt und kann regelmäßig vom Kindle abgeholt werden. `display.png` bleibt bewusst als optional öffentlicher Cache-Endpunkt verfügbar, weil viele Kindle-/E-Ink-Abrufe keine Auth-Cookies oder Bearer-Token mitsenden können. Metadaten und manuelles Refresh sind davon getrennt und nur für Admins erreichbar. Seit v0.7.7 liegt die automatisch erzeugte PNG standardmäßig unter `/tmp/bpstracker-kindle-display.png`, weil sie nur ein regenerierbarer Cache ist. Das verhindert stehende Bilder, wenn ältere Installationen nach dem Container-Hardening noch ein root-owned Backend-Datenverzeichnis haben.

Angezeigt werden unter anderem:

- Uhrzeit
- Datum
- Temperatur
- Luftfeuchte
- PM10
- PM2.5
- Hausbezug
- Solarwert
- Tageskosten und Einsparung

Die Sprache für das Kindle-Display kommt aus der gespeicherten Setup-Sprache. Der Header-Umschalter ändert nur die Sprache des aktuellen Browsers per Cookie.


### Kindle-Bild aktualisiert sich nicht

Prüfe zuerst im Setup, ob das Kindle-Display aktiviert ist. Die PNG wird einmal pro Minute im Hintergrund erzeugt und ändert sich nicht sekundengenau.

Die Metadaten sind nur für Admins sichtbar:

```text
http://<ip-adresse>:5173/api/kindle/meta
```

Wenn Du `KINDLE_OUTPUT_PATH=/app/data/kindle-display.png` gesetzt hast, muss das Backend-Datenverzeichnis für den non-root Backend-User beschreibbar sein:

```bash
sudo chown -R 10001:10001 /opt/bpstracker/data/backend
docker compose up -d --force-recreate backend
```

Bei Renderfehlern steht im Backend-Log ab v0.7.7 die Meldung `Failed to generate Kindle display PNG` inklusive Ursache.

Das Kindle-Display berücksichtigt die eingestellte Sprache:

Deutsch:

```text
30.05.2026
14:05
Aktualisiert: 14:05:12
```

Englisch:

```text
05/30/2026
2:05 PM
Updated: 2:05:12 PM
```

---

## Öffentliches Dashboard

BPSTracker kann optional eine separate öffentliche Dashboard-Seite bereitstellen, die ohne Login erreichbar ist.

Die Funktion kann im Setup aktiviert werden. Dort kann auch die Zählernummer hinterlegt werden, die im öffentlichen Smart-Meter-Display angezeigt wird:

```text
Setup → Öffentliches Dashboard
```

Wenn sie aktiviert ist, ist die öffentliche Seite erreichbar unter:

```text
/public/dashboard
```

Beispiel:

```text
http://<ip-adresse>:5173/public/dashboard
```

Die öffentliche Seite zeigt:

- Dashboard-Kacheln mit aggregierten Energiewerten
- aktuelle Luftsensorwerte, falls der Luftsensor eingerichtet ist

Sie zeigt **nicht**:

- Gerätestatus
- aktuelle Einzelmesswerte
- Setup
- Historie
- Account / 2FA
- Benutzerverwaltung
- Backups
- Reset-Funktionen
- Admin-Funktionen

Die öffentlichen Backend-Endpunkte liefern nur die für diese Seite nötigen aggregierten Werte, wenn die Freigabe im Setup aktiv ist. Ist die Freigabe deaktiviert, ist das öffentliche Dashboard nicht verfügbar.

Aktiviere diese Funktion nur, wenn diese Werte für Besucher in deinem Netzwerk oder über deinen Reverse Proxy sichtbar sein dürfen.

---

## JSON-API

Die JSON-API kann im Setup aktiviert oder deaktiviert werden.

Sie stellt aktuelle Werte bereit, zum Beispiel:

- aktuelle Solarproduktion
- aktueller Netzbezug
- aktueller Gesamtverbrauch
- Tagesproduktion Solar
- Tagesbezug
- Tageseinspeisung
- Gesamtproduktion
- Gesamteinspeisung
- aktuelle Luftsensorwerte, wenn der Luftdatensensor aktiviert und eingerichtet ist

Die API ist nützlich für externe Systeme, Smart-Home-Integrationen oder eigene Skripte. Der Luftsensor-Block enthält nur aktuelle Mess- und Statuswerte, aber keine Host- oder API-Key-Konfiguration.

---

## Ortsnetz-Auslastung-Integration

BPSTracker kann optional Netzmesswerte an folgenden Dienst übertragen:

```text
https://www.ortsnetz-auslastung.de/v1/measurements
```

Die Integration wird unter **Setup → Schnittstellen** eingerichtet. Als Messquelle dient ein bereits konfigurierter dreiphasiger Shelly-Netzzähler. Der Ortsnetz-Reporter fragt den Shelly deshalb nicht ein zweites Mal ab.

Konfigurierbar sind:

- Aktivieren/Deaktivieren
- Auswahl des dreiphasigen Netz-Shellys
- Breitengrad
- Längengrad
- optional installierte PV-Leistung in kWp

Ist die Integration aktiviert, sendet BPSTracker ungefähr alle fünf Minuten eine Messung. Die erforderlichen Spannungswerte von L1, L2 und L3 stammen immer aus demselben Shelly-Polling-Zyklus und gehören damit zu einer zusammenhängenden Messung.

Je nachdem, welche Werte der ausgewählte Shelly tatsächlich liefert, können zusätzlich übertragen werden:

- Phasenströme (`l1_a`, `l2_a`, `l3_a`)
- vorzeichenbehaftete Gesamt-Netzleistung (`grid_power_w`)
- gemessene Netzfrequenz (`grid_frequency_hz`)
- Smartmeter-Modell
- BPSTracker-Integrationsversion
- konfigurierte PV-Anlagengröße

Für die Netzleistung gilt die Ortsnetz-Konvention: positive Werte bedeuten Netzbezug, negative Werte Einspeisung.

Die Netzfrequenz wird nur übertragen, wenn BPSTracker von einem kompatiblen Shelly einen echten Messwert im gültigen Bereich von 45 bis 55 Hz erhalten hat. Fehlende optionale Messwerte werden weggelassen; BPSTracker ersetzt unbekannte Werte nicht durch `0` und schätzt sie nicht. Ein Shelly 3EM Gen1 kann je nach Firmware beispielsweise keine Frequenz in `/status` liefern; dann bleibt die Anzeige bewusst bei `—`.

Simulationsdaten werden niemals an die externe API übertragen.

### Ortsnetz-Status

Im Dashboard-Header befindet sich eine kompakte **Ortsnetz-API**-Statuskachel. Sie zeigt den aktuellen Übertragungszustand, den letzten HTTP-Status und den Zeitpunkt der letzten erfolgreichen Übertragung. Die Kachel hat dieselbe Höhe wie die Luftdaten-Kachel und bildet damit eine bündige Statuszeile im Header.

Typische Zustände:

- **grün** — die letzte Übertragung war erfolgreich, normalerweise mit HTTP `202`
- **gelb** — die Integration ist aktiviert, aber es liegt noch keine aktuelle erfolgreiche Übertragung vor
- **rot** — die letzte Übertragung ist fehlgeschlagen
- **grau** — die Integration ist deaktiviert

Die gemessene Frequenz wird bewusst im **Gerätestatus** angezeigt und nicht zusätzlich in der Ortsnetz-Kachel wiederholt.

Administratoren können die vollständige Ortsnetz-Konfiguration im Setup sehen und bearbeiten. Viewer dürfen den unkritischen Übertragungsstatus sehen; Standortkoordinaten und Konfiguration bleiben ausschließlich Administratoren vorbehalten.

Ein langsamer oder ausgefallener Ortsnetz-Dienst blockiert das normale Shelly-Polling nicht. Die externe API-Übertragung läuft unabhängig vom regulären Messzyklus.

---

## Luftdatensensor

Optional kann ein Luftdatensensor aus dem Sensor.Community-Umfeld eingebunden werden.

Projektlink:

```text
https://sensor.community/en/sensors/dnms/
```

Der Sensor liefert Daten über:

```text
http://<sensor-ip>/data.json
```

BPSTracker verwendet daraus:

- Temperatur
- Luftfeuchte
- PM10
- PM2.5

Der Sensor wird nicht historisch gespeichert. Die Werte werden nur aktuell im Webinterface und optional im Kindle-Display angezeigt.

Wenn der Sensor nicht antwortet, blockiert er die App nicht. Es werden Timeouts verwendet, und bei Fehlern bleibt der letzte bekannte Wert erhalten.

---

## Amortisations-Achievements

BPSTracker zeigt kleine, spielerische Achievements im Header, sobald die gesamte Solar-Ersparnis bestimmte Schwellen erreicht.

Beispiele:

```text
Erster Sonnenstrom
Kaffee-Kasse geladen
Pizza-Power
Kino-Abend
Solar-Legende
```

Das erste Achievement wird freigeschaltet, sobald erstmals Solarproduktion erkannt wurde. Die weiteren Achievements basieren auf der gesamten Ersparnis (`savings_total_eur`). Sie werden lokal im Browser gespeichert und bleiben nach dem Freischalten sieben Tage sichtbar. Jedes Achievement hat zusätzlich ein kleines lokales SVG-Badge, das im Header angezeigt wird. Die Texte sind mehrsprachig auf Deutsch und Englisch verfügbar. Die Achievements sind nur eine motivierende Anzeige und verändern die eigentliche Amortisations- oder Finanzberechnung nicht.

---

## Akku-Amortisationsberechnung

Die Akku-Amortisationsberechnung ist optional und kann im Setup aktiviert oder deaktiviert werden.

Im Setup können eingetragen werden:

```text
Akku-Kosten
Akku-Kapazität in kWh
Akku-Wirkungsgrad in Prozent
```

Die Berechnung basiert auf dem Überschuss, der sonst eingespeist würde.

Wichtig: Einspeisung wird mit `0` vergütet. Der mögliche Nutzen eines Akkus entsteht daher nur dadurch, dass eingespeister Überschuss später Netzbezug ersetzen könnte.

Annahmen:

- Einspeisung wird nicht vergütet
- Akku-Wirkungsgrad: konservativer Standardwert 85 %, im Setup anpassbar
- maximal ein Lade-/Entladezyklus pro Tag
- nutzbarer Tagesüberschuss wird durch die Akku-Kapazität begrenzt
- wenn das Balkonkraftwerk noch nicht amortisiert ist, wird die offene Rest-Amortisation mit berücksichtigt

Die Anzeige unterscheidet zwischen:

- reiner Akku-Amortisation
- offenen Restkosten des Balkonkraftwerks
- kombinierter Betrachtung aus Restkosten + Akku-Kosten

Wenn die Akku-Berechnung deaktiviert ist, bleiben die eingegebenen Werte gespeichert, werden aber nicht im Dashboard berechnet oder angezeigt.

---

## Verschlüsselte Backups

Im Setup können verschlüsselte Backups erstellt werden.

Ablauf:

1. Passwort eingeben
2. Passwort wiederholen
3. verschlüsseltes Backup erstellen
4. Backup herunterladen

Das Passwort wird nicht gespeichert.

Nicht gespeichert in:

- Datenbank
- `.env`
- App-Einstellungen
- Backup-Metadaten

Backup-Dateien haben die Endung:

```text
.tar.gz.bpsenc
```

Ein Backup enthält unter anderem:

```text
backup/
├── manifest.json
├── database.sql
├── environment.env
└── backend_data/
```

Wichtig: Ohne Passwort kann das Backup nicht wiederhergestellt werden.

---

## Werte zurücksetzen

Admins können Messwerte im Setup zurücksetzen.

Dazu muss der Text eingegeben werden:

```text
reset
```

Gelöscht werden:

- Messwerte
- Tagesaggregate
- flüchtige Luftdaten-Caches
- flüchtige Simulations-Caches
- generierte Kindle-Cache-Dateien

Erhalten bleiben:

- Benutzer
- Passwörter und 2FA
- Geräte
- Setup-Einstellungen
- Finanzwerte
- Sprache und Zeitzone

Diese Aktion kann nicht rückgängig gemacht werden.

---

## Datenaufbewahrung

Rohmesswerte können zeitlich begrenzt gespeichert werden.

Für sehr kleine Geräte unterstützt BPSTracker zusätzlich einen optionalen Low-Resource-Modus, der Roh-/Live-Messwerte auf die letzten 24 Stunden begrenzt. Dieser Modus ist für Raspberry Pi Zero 2 W Installationen gedacht.

Tagesaggregate bleiben dauerhaft erhalten und werden für Langzeitwerte, Gesamtbilanz und Amortisation verwendet.

Dadurch kann die Datenbank klein bleiben, ohne Langzeit-Auswertungen zu verlieren.

### Raspberry Pi Zero 2 W Modus

Für einen Raspberry Pi Zero 2 W kann im Installer direkt das Zero-2-W-Profil gewählt werden:

```bash
bash ./deploy.sh --zero2w
```

Für Deployments mit vorgebauten Images:

```bash
bash ./deploy-images.sh --zero2w
```

Fortgeschrittene Betreiber können `docker-compose.zero2w.yml` weiterhin direkt nutzen, nachdem `.env` von einem der Installationsskripte erzeugt wurde.

Das Zero-2-W-Profil aktiviert:

- `PI_ZERO_2W_MODE=true`
- `LIVE_DATA_MAX_HOURS=24`
- `RAW_RETENTION_HOURS=24`
- niedrigere Shelly-Polling-Parallelität
- kleinere temporäre Dateisysteme

In diesem Modus sind Dashboard-/Historie-Livewerte und Rohdatenexporte auf die letzten 24 Stunden begrenzt. Die dauerhaften Tagesaggregate bleiben erhalten und versorgen weiterhin Gesamtbilanz, Gesamtkostenbilanz und Amortisation.

---

## Raspberry Pi Hinweise

Für Raspberry Pi 3/4/5 oder Raspberry Pi Zero 2 wird ein 64-Bit-Betriebssystem empfohlen.

Prüfen:

```bash
uname -m
```

Empfohlen:

```text
aarch64
```

Dann können die `linux/arm64` Docker-Images verwendet werden.

---

## Updates

Mit vorgebauten Images:

```bash
cd /opt/bpstracker
git pull
docker compose -f docker-compose.images.yml pull
docker compose -f docker-compose.images.yml up -d
```

Oder:

```bash
bash ./deploy-images.sh
```

`deploy-images.sh` fragt nach der Skriptsprache und nach dem Image-Tag (`v0.9.52` oder `latest`). Für unbeaufsichtigte Image-Deployments:

```bash
bash ./deploy-images.sh --regular --tag v0.9.52 --language de
bash ./deploy-images.sh --zero2w --latest --language en
```

Mit lokalem Build:

```bash
cd /opt/bpstracker
git pull
bash ./deploy.sh
```

---

## Sicherheit

Empfehlungen:

- den initialen Admin nur über die Ersteinrichtung beim ersten Start anlegen
- starke Passwörter verwenden
- 2FA aktivieren
- den HttpOnly-Cookie-Auth-Modus beibehalten und keine Browser-Token-Speicherung in `localStorage` wieder einführen
- bei reinem HTTPS-Betrieb `AUTH_COOKIE_SECURE=true` setzen
- Shelly- und Luftdaten-Hosts nur als LAN-Host/IP konfigurieren; öffentliche, Loopback- und Metadata-IP-Adressen werden blockiert
- fehlgeschlagene Login- und 2FA-Versuche werden serverseitig begrenzt
- Container-Hardening aktiviert lassen: non-root Backend/Frontend, read-only Dateisysteme, gedroppte Linux-Capabilities und `no-new-privileges`
- Backend- und Datenbank-Port nicht veröffentlichen; Browser-Zugriffe über den nginx-Same-Origin-Proxy `/api/` führen
- regelmäßige verschlüsselte Backups erstellen
- Backup-Passwort sicher verwahren
- öffentliche Exponierung nur über Reverse Proxy mit HTTPS
- GitHub Container Registry Images bevorzugt mit festen Release-Tags verwenden

Die Anmeldung verwendet standardmäßig ein HttpOnly-Cookie `bpstracker_access_token`. Das Frontend speichert den JWT nicht mehr in `localStorage`; alte `bpstracker-token`-Einträge aus Versionen vor v0.7.3 werden beim Laden der UI gelöscht. Cross-Origin-Entwicklungsumgebungen müssen explizite `FRONTEND_ORIGIN`-Werte setzen, weil credentialed Wildcard-CORS absichtlich deaktiviert bleibt.

Die SHA-256-Passwortmigration und die Migration alter Klartext-TOTP-Secrets bleiben nur noch für das v0.7-Migrationsfenster erhalten. Betreiber sollten alle Benutzer einmal anmelden lassen, damit Passwörter auf Argon2id aktualisiert werden, und 2FA neu einrichten, falls noch ein alter Klartext-TOTP-Wert genutzt wird. Beide Kompatibilitätspfade sind für ein späteres Security-Release zur Entfernung vorgesehen.

---

## Lizenz

Dieses Projekt steht unter der **Apache License Version 2.0**.

Siehe:

```text
LICENSE
```

---

## Repository

```text
https://github.com/syschelle/bpstracker
```


<!-- Version: Die angezeigte App-Version wird in `frontend/package.json` gepflegt. -->


<!-- API: Öffentliche Gerätestatus- und Einzelmesswerte-Endpunkte entfernt; öffentliches Dashboard nutzt nur aggregierte Übersicht und Luftsensorwerte. -->


### v0.7.4 Frontend-Healthcheck-Hotfix

Der Frontend-Container nutzt das unprivileged-nginx-Image und lauscht im Container auf Port `8080`. Die URL am Host bleibt unverändert, zum Beispiel `http://<server-ip>:5173`, weil Docker `${FRONTEND_PORT:-5173}` auf den Container-Port `8080` abbildet.

Nach einem Upgrade von einem Image vor v0.7.3 muss der Frontend-Container neu erstellt werden; ein bloßer Restart reicht nicht zuverlässig. Sonst kann noch ein alter Container auf Port `80` lauschen, während die gehärtete Compose-Datei bereits auf `8080` mapped:

```bash
docker compose up -d --build --force-recreate frontend
docker compose ps
curl -fsS "http://127.0.0.1:${FRONTEND_PORT:-5173}/health"
```

v0.7.5 stellt wieder einen expliziten HTTP-Healthcheck gegen den gehärteten internen nginx-Port `8080` her, damit der Containerstatus den tatsächlich ausgelieferten `/health`-Endpunkt prüft.


### v0.7.5 Frontend-Port-Mapping-Fix

Dieses Release macht den bestätigten v0.7.3/v0.7.4-Deployment-Fix in beiden Compose-Dateien und den Deployment-Skripten eindeutig: Der Host-Port bleibt über `${FRONTEND_PORT:-5173}` konfigurierbar, muss aber auf den internen nginx-Port `8080` des Frontend-Containers zeigen.

Richtiges Mapping:

```yaml
ports:
  - "${FRONTEND_PORT:-5173}:8080"
```

Altes falsches Mapping:

```yaml
ports:
  - "${FRONTEND_PORT:-5173}:80"
```

Der Frontend-Healthcheck prüft jetzt `http://127.0.0.1:8080/health` im Container. `deploy-images.sh` erstellt Container mit `--force-recreate --remove-orphans` neu, damit alte `5173:80`-Mappings bei Image-Deployments entfernt werden.

Upgrade-Prüfung auf dem Server:

```bash
docker compose ps
docker port bpstracker-frontend
curl -fsS "http://127.0.0.1:${FRONTEND_PORT:-5173}/health"
```

Die Port-Ausgabe soll `8080/tcp -> 0.0.0.0:5173` enthalten, nicht `80/tcp -> 0.0.0.0:5173`.


### v0.7.8 Dashboard-Geräteansicht bereinigt

v0.7.8 führt die bisherigen Dashboard-Kacheln **Gerätestatus** und **Aktuelle Messwerte** zu einer kompakten Tabelle zusammen. Die Tabelle blendet optionale Spalten wie Kanal, Phase, Spannung und Strom automatisch aus, wenn sie nicht konfiguriert sind oder in den aktuellen Messwerten nicht vorkommen.

### v0.7.10 Dashboard-Messwerte nach Device-Setup filtern

v0.7.10 behält die zusammengeführte Dashboard-Tabelle für Gerätestatus und aktuelle Messwerte bei, filtert die angezeigten Messwertzeilen aber nach der im Setup gespeicherten Shelly-Konfiguration. Wenn für ein Gerät ein bestimmter Kanal gesetzt ist, werden nur Messwerte dieses Kanals angezeigt und in aktuellen Dashboard-Werten berücksichtigt. Shelly 3EM Gen1-Geräte ohne gesetzten Kanal zeigen weiterhin L1, L2, L3 und Gesamt; bei gesetztem Gen1-Phasenkanal wird nur die ausgewählte Phase angezeigt und die nicht konfigurierte Gesamtzeile ausgeblendet.

### v0.7.9 Mehrzeilige Dashboard-Messwerte

v0.7.9 behält die zusammengeführte Dashboard-Tabelle bei, zeigt aber wieder eine aktuelle Messwertzeile pro Gerät/Quelle/Kanal/Phase. Mehrphasige Shelly-Geräte wie der Shelly 3EM Gen1 zeigen dadurch wieder L1, L2, L3 und Gesamt, während optionale Spalten wie Kanal ausgeblendet bleiben, wenn sie für die dargestellten Daten nicht aussagekräftig sind.

### v0.7.6 Dashboard-Bilanzen und Shelly-Autoerkennung

v0.7.6 behebt zwei Regressionen nach Neuinstallationen und den letzten Hardening-Schritten. Die Tages-/Gesamtenergie und Kostenbilanzen im Dashboard berücksichtigen jetzt Shelly-Netzbezugs-Energiezähler auch dann, wenn das Gerät noch auf automatischer Zweck-Erkennung steht. Außerdem wird bei erfolgreicher Shelly-Autoerkennung der erkannte Gerätetyp gespeichert, damit neu angelegte oder erfolgreich gepollte Geräte nicht dauerhaft auf `auto` bleiben.

### v0.7.12 Achievement-Badge im Header als Tooltip

v0.7.12 hält den Header kompakter: Im Header wird nur noch das Achievement-Badge angezeigt. Der lokalisierte Achievement-Text erscheint beim Hover über das Badge und wird zusätzlich als Accessibility-Label gesetzt. Die Anzeige folgt dabei der aktiven Sprachwahl Deutsch/Englisch.

### v0.7.11 Achievement-Fortschritt überarbeitet

v0.7.11 überarbeitet die Dashboard-Achievements. Ein neues GoLive-Badge wird vergeben, sobald die System-Summary erfolgreich geladen wurde. Das Badge „Erster Sonnenstrom“ wird erst vergeben, wenn das konfigurierte Balkonkraftwerk tatsächlich Solarenergie produziert hat (`solar_total_kwh > 0`). Die Ersparnis-Badges bleiben bis 120 Währungseinheiten erhalten; danach werden weitere Achievements über den Amortisationsfortschritt bei 25 %, 50 %, 75 % und 100 % ausgelöst, nicht mehr über die reine Geldersparnis. Der englische Text für den ersten Sonnenstrom entspricht jetzt sinngemäß der deutschen Stromimperium-Formulierung.


### v0.7.13 README-Architekturbild

v0.7.13 ergänzt die README-Dateien um das BPSTracker-Systemschema. Das Bild zeigt den typischen Aufbau mit getrenntem Netzbezug, separat gemessener Balkonsolar-Erzeugung, Shelly-Messgeräten, BPSTracker-Server, Browser-/Mobile-Clients, öffentlichem Dashboard und Kindle-Abruf von `display.png`.

### v0.8.7 Screenshot-Assets bereinigt

v0.8.7 vereinheitlicht die Doku-Bilder: `docs/images/setup-overview.jpeg` wurde nach `docs/images/setup-overview.png` konvertiert und die Verweise in README/Hilfe wurden entsprechend angepasst. Damit liegen die Screenshot-Assets im aktuellen Projektstand konsistent als PNG vor.

### v0.8.8 Dashboard- und History-Performance

v0.8.8 reduziert die Ladezeit von Dashboard und Historie. Das Dashboard verarbeitet `summary`, `latest` und `devices` jetzt unabhängig voneinander, damit die Kennzahlen erscheinen können, sobald die Summary-Anfrage fertig ist, ohne auf alle Dashboard-Anfragen zu warten. Der heiße Pfad `/api/measurements/summary` materialisiert abgeschlossene Tageszusammenfassungen nicht mehr bei jedem Aufruf; die stündliche Poller-Wartung hält die Tageswerte weiterhin vor. Die Historie nutzt jetzt einen kombinierten Endpunkt `/api/measurements/history/series`, sodass Diagrammpunkte und Summen aus einer gemeinsamen Rohdatenabfrage entstehen. Das Frontend sendet außerdem kleinere, zeitraumabhängige Limits für 24h-, 7-Tage- und 30-Tage-Ansichten. Zusätzliche Measurement-Indizes beschleunigen Latest-Value- und History-Zeitfenster-Abfragen auf aktualisierten Installationen.

### v0.9.0 Frontend-Healthcheck und Doku-Screenshot aktualisiert

v0.9.0 stellt beide Compose-Dateien auf einen robusteren Frontend-Healthcheck um. Der Check prüft die erzeugten nginx-Dateien und den laufenden nginx-Prozess, statt intern per `wget` auf `127.0.0.1:8080/health` zuzugreifen. Dadurch werden falsche `unhealthy`-Zustände auf minimalen nginx-/Alpine-Images und Raspberry-Pi-Deployments vermieden, obwohl die Webseite korrekt ausgeliefert wird.

Zusätzlich wurde der History-Screenshot in `docs/images/history-simulation.png` erneuert und die App-Version in Backend, Frontend und gebauten Frontend-Dateien auf `v0.9.0` angehoben.

### v0.9.1 History-Screenshot korrigiert

v0.9.1 ersetzt `docs/images/history-simulation.png` durch den korrigierten aktuellen History-Screenshot. Die Healthcheck- und Performance-Änderungen aus v0.9.0 bleiben unverändert erhalten. Zusätzlich wurde die App-Version in Backend, Frontend und gebauten Frontend-Dateien auf `v0.9.1` angehoben.

### v0.9.2 Konfigurierbarer Solar-Output in der Simulation

v0.9.2 ergänzt in den Simulationseinstellungen einen konfigurierbaren maximalen Solar-Output. Der hinterlegte Watt-Wert begrenzt die simulierte PV-Kurve und wird konsistent für Dashboard-Summary, aktuelle Messwerte, Historien-Diagramme, Historien-Summen und die Current-Values-JSON-API verwendet. Damit kann die Simulation an die tatsächliche oder geplante Leistung der eigenen Solaranlage angepasst werden, statt immer das bisher feste 800-Watt-Demoprofil zu verwenden.

### v0.9.3 Konfigurierbare Simulations-Grundlast

v0.9.3 ergänzt in den Simulationseinstellungen eine konfigurierbare Grundlast für Tag und Nacht. Die hinterlegten Watt-Werte bilden den dauerhaften Verbrauchssockel des Haushalts, während vorhandene simulierte Verbrauchsspitzen wie Waschmaschine, Wasserkocher, Kochen und Kaffeeautomat weiterhin aktiv bleiben und zusätzlich auf die Grundlast gerechnet werden. Die Grundlastwerte werden konsistent für Dashboard-Summary, aktuelle Messwerte, Historien-Diagramme, Historien-Summen, Kindle-Display und die Current-Values-JSON-API verwendet.

### v0.9.4 Dashboard-Kachel Hausbezug überarbeitet

v0.9.4 überarbeitet die Dashboard-Kachel **Hausbezug / Home import**. Die Kachel zeigt jetzt zuerst den aktuellen Gesamtverbrauch, darunter den vorzeichenbehafteten Netzbezug beziehungsweise die Einspeisung und danach die aktuelle Solarleistung. Die frühere Trennlinie vor dem Solarwert wurde entfernt, und die drei Werte werden in gleicher Schriftgröße angezeigt.

### v0.9.5 Dashboard-Hausbezug-Layout verfeinert

v0.9.5 verfeinert die Dashboard-Kachel `Hausbezug` nach der Ergänzung des Gesamtverbrauchs in v0.9.4. Beschriftungen und Werte stehen jetzt kompakter zusammen, die kompakte Netzbezug-/Solar-Anteilszeile am unteren Rand der Kachel ist wieder vorhanden, und positive Netzbezugswerte nutzen dasselbe Blau wie die Netzbezug-Serie in der Historie. Negative Netzwerte bleiben weiterhin rot für Einspeisung.

### v0.9.6 Hausbezug-Werte linksbündig ausgerichtet

v0.9.6 verfeinert das Layout der Dashboard-Kachel Hausbezug. Die Wertespalte für Gesamtverbrauch, Netzbezug/Einspeisung und Solar ist jetzt zeilenübergreifend linksbündig ausgerichtet, bleibt aber kompakt wie in v0.9.5. Positiver Netzbezug bleibt blau, Einspeisung bleibt rot und Solar bleibt grün.

### v0.9.8 Raspberry Pi Zero 2 W Low-Resource-Modus

v0.9.8 ergänzt mit `docker-compose.zero2w.yml` einen optionalen Raspberry-Pi-Zero-2-W-Modus. Wenn er aktiviert ist, behält und liefert BPSTracker nur die letzten 24 Stunden Roh-/Live-Messwerte. Dauerhafte Tagesaggregate bleiben für Gesamtbilanz, Gesamtkostenbilanz und Amortisation erhalten. Das Backend begrenzt Historien- und Export-Anfragen auf das konfigurierte Live-Fenster, die Historie blendet längere Zeitbereiche im 24h-Modus aus, und die Datenaufbewahrung zeigt das effektive Low-Resource-Limit an.

### v0.9.8 Vollständige Raspberry-Pi-Zero-2-W-Compose-Datei

v0.9.8 ersetzt das bisherige teilweise Zero-2-W-Override durch eine vollständige eigenständige `docker-compose.zero2w.yml`. Die Datei enthält jetzt den kompletten Stack aus Postgres, Backend und Frontend, aktiviert den 24h-Low-Resource-Live-Datenmodus, setzt konservative Postgres-Speichereinstellungen, reduziert tmpfs-Größen und begrenzt Container-Logs für kleine SD-Karten-Installationen. Zero-2-W-Deployments werden mit `docker compose -f docker-compose.zero2w.yml up -d` gestartet.

### v0.9.9 Sichere Installations-Secrets und Profilauswahl

v0.9.9 erzeugt `.env` in den Installationsskripten aus sicheren Zufallswerten, statt `.env.example` für den Produktivbetrieb zu kopieren. Der Installer fragt jetzt nach dem gewünschten Profil: regulär oder Raspberry Pi Zero 2 W / Low-Resource. Bestehende `.env`-Dateien werden geprüft, fehlende oder unsichere Platzhalter-Secrets ersetzt, `POSTGRES_PASSWORD` und `DATABASE_URL` konsistent gehalten, und ein neu erzeugter `SECRET_KEY` wird am Ende der Installation einmal in der Konsole ausgegeben, damit Betreiber ihn sicher ablegen können.

### v0.9.10 Installationsnachweis und Image-Tag-Auswahl

v0.9.10 härtet die Ersteinrichtung: Im Web-Installationsformular muss der `SECRET_KEY` aus `.env` eingegeben werden, bevor der erste Admin-Benutzer angelegt werden kann. Der Key dient nur als Eigentümer-Nachweis, wird nicht aus dem Browser in `.env` geschrieben und nicht im Browser gespeichert. Außerdem kann die Sprache bereits in der Ersteinrichtung gewählt werden; diese Auswahl wird direkt als serverseitige UI-Sprache gespeichert und anschließend für Setup, Hilfe und Kindle-Formatierung verwendet.

`deploy-images.sh` fragt nun interaktiv, ob der feste Release-Tag oder `latest` verwendet werden soll. Zusätzlich unterstützt das Skript `--latest`, `--tag TAG`, `--regular` und `--zero2w` für unbeaufsichtigte Installationen.

### v0.9.11 CodeQL-Security-Hardening

v0.9.11 behebt die sechs GitHub-CodeQL-Security-Findings aus der v0.9.x-Linie. Backup-Download und -Löschung arbeiten jetzt nur noch mit strikt erlaubten, vom System erzeugten Backup-Dateinamen und weisen Traversal-Pfade, Symlinks und nicht reguläre Dateien vor jeder Dateioperation ab. Der veraltete Kompatibilitätspfad für Klartext-SHA-256-Passworthashes wurde entfernt; sehr alte Testkonten mit solchen Hashes müssen über die Admin-Reset-Skripte zurückgesetzt werden. Die Kindle-Display-Metadaten geben keine rohen Exception-Meldungen mehr über API-Antworten aus; Detailfehler bleiben nur noch in den Server-Logs.

### v0.9.12 Kindle-Luftsensorwerte angeglichen

v0.9.12 hält die Luftsensorwerte im Kindle-Display mit dem Dashboard synchron. Vor dem Rendern des Kindle-PNG wird der gemeinsame Luftsensor-Cache über denselben gedrosselten Helfer aktualisiert, den auch das Dashboard nutzt. Die Kindle-Vorschau im Setup löst außerdem vor dem Neuladen des Bildes einen authentifizierten Refresh aus, und der öffentliche Kindle-Bildendpunkt erzeugt veraltete Bilder vor der Auslieferung neu.

### v0.9.13 Farbkorrektur Hausbezug im Dark Theme

v0.9.13 korrigiert die Hausbezug-Kachel im dunklen Theme: Aktuelle Haus-/Netzbezugswerte bei 0 W bleiben grün und werden nicht mehr durch allgemeine Dark-Theme-Wertfarben überschrieben. Die Farblogik bleibt rot bei Einspeisung und blau bei positivem Netzbezug.

### v0.9.15 Sprachwahl für Installationsskripte und kompakter Header

v0.9.15 fasst die nicht veröffentlichte v0.9.14-Sprachwahl für Installationsskripte mit einer kompakten Header-Anpassung zusammen. `deploy.sh` und `deploy-images.sh` können ihre Rückfragen und Statusausgaben jetzt auf Deutsch oder Englisch anzeigen, unterstützen `--language de|en` für unbeaufsichtigte Installationen und schreiben `BPSTRACKER_LANGUAGE` sowie `BPSTRACKER_DEFAULT_LANGUAGE` in `.env`. Die Frontend-Laufzeitkonfiguration erhält diese Standardsprache, sodass die Web-Ersteinrichtung direkt in der im Deployment gewählten Sprache startet. Backend-Installstatus und UI-Defaults berücksichtigen die konfigurierte Deployment-Sprache, bis ein Admin eine andere UI-Sprache speichert.

Der angemeldete Header zeigt nun nur noch `BPSTracker` und die App-Version. Der lokalisierte App-Name/Untertitel wird nicht mehr sichtbar neben der Version angezeigt, sondern als sprachabhängiger Hover-Tooltip und Accessibility-Label auf dem Schriftzug `BPSTracker` bereitgestellt — ähnlich kompakt wie bei den Achievements.

### v0.9.16 Schnellere Historie auf Low-Resource-Systemen

v0.9.16 optimiert den History-Endpunkt für Raspberry-Pi- und andere Low-Resource-Installationen. History-Abfragen laden jetzt nur noch die für Diagramm und Energiesummen benötigten Spalten, statt vollständige Measurement-ORM-Zeilen inklusive `raw_json`-Payloads zu lesen. Zeilen ohne Leistungs- oder Energiezählerwerte werden vor der Python-Aggregation übersprungen. Im Raspberry-Pi-Zero-2-W-Modus nutzt das 24h-Diagramm 5-Minuten-Buckets und reduziert die Antwort damit von bis zu etwa 1440 Diagrammpunkten auf etwa 288 Punkte, während 24h-Trend und Summen erhalten bleiben.

### v0.9.17 Sprachdateien mit Metadaten

v0.9.17 lagert die React-UI-Übersetzungen aus `App.tsx` in einzelne Locale-Dateien unter `frontend/src/i18n/locales/` aus. Jede Locale enthält jetzt Metadaten wie Sprachcode, nativen Namen, Browser-Locale und Hilfedokument. Das Frontend leitet die verfügbare Sprachliste aus diesen Dateien ab; Ersteinrichtung, Setup-Auswahl, Header-Umschalter und Hilfedokument-Auswahl sind damit nicht mehr fest auf Deutsch und Englisch verdrahtet. Ein neuer Build-Schritt `npm run check-i18n` prüft, dass alle Locales dieselben Übersetzungsschlüssel wie die englische Basis enthalten. Die Backend-Sprachvalidierung akzeptiert nun zukünftige Locale-artige Sprachcodes, während das Frontend bei nicht verfügbaren Sprachen sicher zurückfällt.

### v0.9.18 Interaktive Deploy-Abfragen korrigiert

v0.9.18 korrigiert die interaktiven Rückfragen in `deploy.sh` und `deploy-images.sh`. Sprachwahl, Installationsprofil und Docker-Image-Tag werden jetzt direkt auf dem Terminal ausgegeben, statt durch Command Substitution verschluckt zu werden. Interaktive Installationen wirken dadurch nicht mehr so, als würden sie auf eine unsichtbare Eingabe warten. Zusätzlich wurde der Standard-Release-Image-Tag der Deploy-Skripte auf `v0.9.18` aktualisiert.


### v0.9.19 Historie-Wattwerte mit fester Genauigkeit

v0.9.19 stellt Leistungswerte in der Historie übersichtlicher dar: Wattwerte werden in Achse und Tooltip mit einer Nachkommastelle und der Einheit `W` angezeigt. Die Diagrammdaten werden vor dem Rendern konsistent gerundet. Neue Shelly-Messwerte, die der Poller speichert, normalisieren `power_w` und `total_power_w` vor dem Schreiben in die Datenbank auf zwei Nachkommastellen. Dadurch werden unnötige Fließkomma-Artefakte reduziert, ohne die Genauigkeit für Dashboard- und Historienberechnungen relevant einzuschränken.

### v0.9.20 Session-Ladezustand und 7-Tage-Login-Cookie

v0.9.20 verhindert das kurze Login-Flackern beim Start der App. Das Frontend zeigt jetzt einen neutralen Ladezustand, bis Installations- und Session-Prüfung abgeschlossen sind. Benutzer mit gültigem HttpOnly-Session-Cookie landen dadurch direkt im Dashboard, ohne vorher kurz das Login-Formular zu sehen. Erfolgreiche Logins bleiben standardmäßig 7 Tage aktiv über `ACCESS_TOKEN_EXPIRE_MINUTES=10080`; das Token bleibt weiterhin ausschließlich in einem HttpOnly-Cookie und ist nicht per JavaScript lesbar.

### v0.9.21 Solar-Wert im dunklen Theme korrigiert

v0.9.21 behebt einen Dark-Theme-Farb-Override in der Dashboard-Kachel Hausbezug. Der Solar-Wert bleibt im dunklen Modus jetzt grün und entspricht damit dem hellen Theme sowie der Solar-Farbe in Diagrammen und Legenden.

### v0.9.22 Simulation-Haushaltsprofil nachjustiert

v0.9.22 verfeinert das Haushaltsprofil der Simulation moderat. Die konfigurierbaren Grundlastwerte für Tag und Nacht bleiben erhalten; zusätzlich enthält die simulierte Lastkurve jetzt einen realistischeren Kühlschrankzyklus, kurze Kaffeeautomaten-Spitzen, eine abendliche Herd-/Kochsession und die bestehenden Waschmaschinen-ähnlichen Verbrauchsspitzen. Die simulierte PV-Leistung bleibt weiterhin separat über den maximalen Solar-Output konfigurierbar.

### v0.9.23 Dashboard-Bilanzbeschriftungen und Anteile

v0.9.23 ergänzt in der Tagesbilanz und Gesamtbilanz die prozentualen Anteile für Netzbezug und Solar. Die bisherige Beschriftung Bezug heißt in diesen Bilanzkacheln jetzt Netzbezug; die bisherige Hausbezug-Kachel wird auf Aktuell verkürzt.

### v0.9.24 Dashboard-Bilanzfarben verfeinert

v0.9.24 verfeinert die Bilanzzeilen im Dashboard. Die Prozentanteile in Tagesbilanz und Gesamtbilanz werden mit halber Wertegröße angezeigt, Netzbezug nutzt dasselbe Blau wie Aktuell/Historie, Solarwerte bleiben grün und Einspeisung nutzt das Rot der Historie.

### v0.9.25 Dashboard-Bilanzwerte korrigiert

v0.9.25 korrigiert die Darstellung der Bilanzwerte im Dashboard. Die kWh-Werte in Tagesbilanz und Gesamtbilanz behalten ihre normale Schriftgröße; nur die Prozentanteile werden kleiner dargestellt. Außerdem werden die Farben konsistent gesetzt: Netzbezug blau, Solar grün und Einspeisung rot, jeweils im hellen und dunklen Theme.

### v0.9.26 Reihenfolge der Dashboard-Bilanzwerte

v0.9.26 verfeinert die Anzeige in Tagesbilanz und Gesamtbilanz. Die Prozentanteile stehen jetzt vor den kWh-Werten und verwenden 75 % der kWh-Schrifthöhe, während die kWh-Werte ihre normale Größe und die bestehende Farbcodierung behalten.


### v0.9.27 Trennung von Prozent- und kWh-Werten in den Bilanzkarten

v0.9.27 verfeinert die Darstellung der Bilanzkarten im Dashboard. In Tagesbilanz und Gesamtbilanz werden Prozentanteile und kWh-Werte jetzt mit dem gleichen ` · `-Trenner wie in der Aktuell-Kachel getrennt; die Prozentwerte bleiben bei 75% der kWh-Schrifthöhe.

### v0.9.28 Beschriftungen der Bilanzkarten bereinigt

v0.9.28 verfeinert die Tagesbilanz und Gesamtbilanz im Dashboard. Die Bilanzzeilen verwenden jetzt eindeutige Beschriftungen mit Doppelpunkt (`Gesamtverbrauch:`, `Netzbezug:`, `Solar:` und `Einspeisung:`), und die Trennlinie unter dem Gesamtverbrauch wurde für ein kompakteres Layout entfernt.

### v0.9.29 Dashboard-Schriftgrößen und Gerätestatus-Überschrift

v0.9.29 gleicht die Schriftgrößen der Bilanzzeilen im Dashboard an die kompakte Kachel „Aktuell“ an. Prozentwerte bleiben dabei bei 75 % der kWh-Werte. Die Überschrift der Gerätetabelle wurde von „Gerätestatus & aktuelle Messwerte“ auf „Gerätestatus“ gekürzt.

### v0.9.30 Dashboard-Überschriften vereinheitlicht

v0.9.30 gleicht die Überschriften der Dashboard-Kacheln und des Gerätestatus-Bereichs an die kompakte Aktuell-Kachel an. Dashboard-Überschriften verwenden jetzt das BPSTracker-Grün, eine fette Schrift und eine einheitliche Größe. Die Akku-Überschrift wurde von Akku-Bewertung auf Batterieamortisation umbenannt.

### v0.9.31 Aktuell-Überschrift im Dashboard korrigiert

v0.9.31 bezieht auch die verschachtelte Überschrift der Dashboard-Kachel „Aktuell“ in den einheitlichen Dashboard-Überschriftenstil ein, damit sie wie die übrigen Dashboard-Überschriften fett, kompakt und im BPSTracker-Grün dargestellt wird.

### v0.9.32 Farben der Kostenbilanzwerte

v0.9.32 gleicht die Farben in Tageskostenbilanz und Gesamtkostenbilanz an die Dashboard-Energiebilanz an. Die Kostenwerte werden jetzt im gleichen Blau wie Netzbezug angezeigt, die Einsparung im gleichen Grün wie Solar, auch im dunklen Modus.

### v0.9.33 Luftsensor- und Dashboard-Beschriftungen angeglichen

v0.9.33 gleicht die Beschriftungs-/Wertdarstellung des Luftdatensensors an die kompakten Dashboard-Wertzeilen an und vereinheitlicht die Farben der Wertbeschriftungen im Dashboard. Luftsensor-Header und öffentliches Luftsensor-Widget zeigen jetzt explizite Beschriftungen für Temperatur, Luftfeuchte, PM10, PM2.5 und Luftdruck, ohne das kompakte Layout aufzugeben.

### v0.9.34 Kompakte Luftdatenwerte

v0.9.34 stellt die Luftdatenanzeige im Dashboard kompakter dar. Temperatur und Luftfeuchte zeigen nur noch Symbol und Wert; Feinstaubwerte zeigen Symbol, die numerische Partikelgröße (`10` oder `2.5`) und den Messwert. Die vollständigen Bezeichnungen bleiben über Hover/Tooltips und Accessibility-Labels erhalten.

### v0.9.35 Mobile Ansicht aktualisiert

v0.9.35 aktualisiert die mobile Dashboard-Darstellung und den mobilen Doku-Screenshot. Mobile Dashboard-Kacheln nutzen jetzt dieselbe aktuelle Typografie und kompakte Werteausrichtung wie das Desktop-Dashboard, inklusive Bilanzzeilen, Kostenzeilen, aktueller Leistungskachel und responsiver Luftsensorwerte.

### v0.9.36 Tageskosten zwischen Dashboard und Kindle angeglichen

v0.9.36 gleicht die Tageskostenwerte zwischen Dashboard und Kindle-Display an. Die Dashboard-Tageswerte nutzen jetzt die konfigurierte UI-Zeitzone statt UTC-Mitternacht, und der Kindle-Renderer verwendet dieselbe Kanalfilterung für konfigurierte Geräte wie die Dashboard-Summary. Dadurch laufen Tages-Netzbezugskosten nicht mehr auseinander, wenn die Installation mit lokaler Zeitzone oder kanalgefilterten Shelly-Geräten betrieben wird.

### v0.9.37 Kompakteres Setup-Layout

v0.9.37 macht die Setup-Seite kompakter, ohne Konfigurationsoptionen zu entfernen. Die Setup-Panels nutzen auf dem Desktop ein dichteres zweispaltiges Layout, geringere Panel-Abstände, kompaktere Formularabstände und kleinere Tabellenabstände. Breite Bereiche wie Kindle-Einstellungen und Shelly-Gerätekonfiguration bleiben weiterhin über die volle Breite lesbar.

### v0.9.40 Allgemeine Setup-Einstellungen gruppiert

v0.9.40 gruppiert Sprache, Zeitzone und GitHub-Repository als erste Setup-Kategorie **Allgemein**. Die einzelnen Kacheln bleiben erhalten, der obere Setup-Bereich ist dadurch aber klarer strukturiert und bleibt weiterhin kompakt.

### v0.9.41 Setup-Rubrik Schnittstellen

v0.9.41 ergänzt im Setup unter **Allgemein** die neue Rubrik **Schnittstellen**. Dort werden JSON-API und Kindle-Display gruppiert, die einzelnen Kacheln bleiben dabei erhalten. Das kompakte Setup-Layout bleibt unverändert.

### v0.9.42 Admin-2FA im Setup

v0.9.42 verschiebt die Admin-2FA-Verwaltung direkt in die Admin-Kachel unter **Setup -> Benutzerzugänge**. Der separate Seitenleisten-Reiter **Admin 2FA** entfällt; QR-Code-Einrichtung, Aktivierung, Deaktivierung und Recovery-Code-Verwaltung bleiben im Setup verfügbar.

Image-basierte Installationen können in `/opt/bpstracker` direkt mit `bash ./update.sh --tag v0.9.42` aktualisiert werden.

### v0.9.43 Gesperrtes 2FA-Setup nach Aktivierung

v0.9.43 entfernt nach aktivierter Admin-2FA die Setup-Aktionen zum Neuerzeugen von Recovery-Codes und zum Deaktivieren von 2FA. Recovery-Codes werden nur noch direkt nach der 2FA-Aktivierung einmalig angezeigt. Die alten API-Routen zum Neuerzeugen von Recovery-Codes und zum Deaktivieren von 2FA sind nicht mehr verfügbar.

Image-basierte Installationen können in `/opt/bpstracker` direkt mit `bash ./update.sh --tag v0.9.43` aktualisiert werden.

### v0.9.45 Weather-Underground-Upload für Luftdatensensor

v0.9.45 ergänzt in der Luftdatensensor-Kachel einen optionalen Upload zu Weather Underground. Stations-ID und Key können im Setup gespeichert werden; der Key wird verschlüsselt abgelegt und nicht erneut angezeigt. Uploads laufen nur nach einer erfolgreichen neuen Aktualisierung des Luftdatensensors und senden Temperatur, Luftfeuchte, PM10, PM2.5 und Luftdruck über das Weather-Underground-PWS-Protokoll.

Image-basierte Installationen können in `/opt/bpstracker` direkt mit `bash ./update.sh --tag v0.9.45` aktualisiert werden.

### v0.9.46 Änderbarer Weather-Underground-Aufruf

v0.9.46 zeigt den vollständigen Weather-Underground-Aufruf in der Luftdatensensor-Kachel im Setup. Betreiber können die URL-Vorlage mit Platzhaltern für Station, gespeicherten Key, Zeitstempel, Temperatur, Luftfeuchte, Luftdruck, PM2.5, PM10, Softwaretyp und Upload-Intervall anpassen; die sichere Key-Speicherung bleibt erhalten.

Image-basierte Installationen können in `/opt/bpstracker` direkt mit `bash ./update.sh --tag v0.9.46` aktualisiert werden.

### v0.9.47 Weather-Underground-Luftdruck- und Log-Fix

v0.9.47 normalisiert Luftdruckwerte des Sensors, die in Pa geliefert werden, vor der Umrechnung zu Weather Underground `baromin`. Dadurch werden unrealistische Luftdruckwerte im Upload verhindert. Fehler beim Weather-Underground-Upload loggen jetzt HTTP-Status und Antworttext, ohne die komplette URL und den gespeicherten Key auszugeben.

Image-basierte Installationen können in `/opt/bpstracker` direkt mit `bash ./update.sh --tag v0.9.47` aktualisiert werden.

### v0.9.48 Weather-Underground-Response im Header

v0.9.48 speichert den letzten Weather-Underground-Uploadstatus im Luftsensor-Cache und zeigt ihn unter den Luftdaten im Header an. Erfolgreiche Antworten erscheinen grün, fehlgeschlagene Antworten rot, inklusive HTTP-Status und Antworttext.

Image-basierte Installationen können in `/opt/bpstracker` direkt mit `bash ./update.sh --tag v0.9.48` aktualisiert werden.

### v0.9.49 Weather-Underground-Zeitstempel und Setup-Eingaben

v0.9.49 zeigt Datum und Uhrzeit des Weather-Underground-Responses direkt in der Luftdaten-Zeile im Header. Die Felder für Station, Key und Aufruf-Vorlage können im Setup jetzt auch bearbeitet werden, wenn die Upload-Checkbox deaktiviert ist.

Image-basierte Installationen können in `/opt/bpstracker` direkt mit `bash ./update.sh --tag v0.9.49` aktualisiert werden.

### v0.9.64 Ortsnetz-Status: mehr vertikaler Zeilenabstand

v0.9.64 gibt der dreizeiligen **Ortsnetz-API**-Kachel im Dashboard-Header mehr vertikalen Abstand. Zeilenrhythmus und Innenabstand orientieren sich jetzt stärker an der benachbarten Luftdaten-Kachel. Höhe, Breite, Schriftbild, HTTP-Statusfarben, Links und angezeigte Werte bleiben unverändert.

### v0.9.63 Ortsnetz-Status: Schriftbild und Statusfarben

v0.9.63 gleicht die kompakte Ortsnetz-Statuskachel optisch an den benachbarten Luftdatensensor an. Der verlinkte Schriftzug **Ortsnetz-API** verwendet jetzt dieselbe Schriftgröße und Schriftstärke wie die primären Luftsensorwerte. Die `HTTP`-Statuszeile verwendet dieselbe Schriftgröße wie die Weather-Underground-Statuszeile und wird bei erfolgreichem `HTTP 202` grün, bei Fehlern rot dargestellt. Die dritte Zeile mit Datum und Uhrzeit der letzten erfolgreichen Übertragung bleibt unverändert. Im Dark Mode werden entsprechend helle Grün- und Rottöne verwendet.

Image-basierte Installationen können in `/opt/bpstracker` mit `bash ./update.sh --tag v0.9.63` aktualisiert werden.

### v0.9.62 Dreizeilige Ortsnetz-Statuskachel und Koordinaten-Links

Die kompakte **Ortsnetz-API**-Kachel im Dashboard-Header verwendet jetzt drei Zeilen: Statussymbol plus verlinkter, fett dargestellter Titel **Ortsnetz-API**, darunter der aktuelle HTTP-Status und in der dritten Zeile Datum/Uhrzeit der letzten erfolgreichen Übertragung. Der Titel öffnet `https://www.ortsnetz-auslastung.de/` in einem neuen Tab. Unter **Setup → Schnittstellen → Ortsnetz-Auslastung** befindet sich hinter **Breitengrad** zusätzlich ein **OpenStreetMap**-Link zur einfacheren Ermittlung der Koordinaten. Übertragungsverhalten, Frequenzbehandlung und die Admin-only-Konfiguration bleiben unverändert.

### v0.9.61 Gleiche Höhe der Header-Kacheln

Die kompakte **Ortsnetz-API**-Kachel im Dashboard-Header wird jetzt automatisch auf dieselbe Höhe wie die Luftdaten-Kachel gestreckt. Der Inhalt bleibt vertikal zentriert, sodass beide Statuskacheln optisch bündig in einer Zeile stehen. Frequenzanzeige im **Gerätestatus** und Ortsnetz-Übertragung bleiben funktional unverändert.

### v0.9.60 Kompakter Ortsnetz-Status und Frequenz im Gerätestatus

Die Ortsnetz-API-Statusanzeige wurde aus dem großen Dashboard-Kachelraster in eine kleine Statuskachel im oberen Dashboard-Header verschoben. Dort werden nur noch Übertragungszustand, HTTP-Status und Zeitpunkt der letzten erfolgreichen Übertragung angezeigt. Die Netzfrequenz wird nicht mehr in der Ortsnetz-Kachel wiederholt, sondern im Bereich **Gerätestatus** neben den elektrischen Messwerten angezeigt, sofern das jeweilige Gerät einen Frequenzwert liefert.

### v0.9.59 Netzfrequenz und API-Status im Dashboard

BPSTracker speichert die von kompatiblen Shelly-Messgeräten gelieferte Netzfrequenz und sendet `grid_frequency_hz` an die Ortsnetz-API, sofern ein echter Messwert zwischen 45 und 55 Hz vorliegt. Im angemeldeten Dashboard zeigt eine API-Statusanzeige den Übertragungszustand, HTTP-Status, die zuletzt übertragene Frequenz und den Zeitpunkt der letzten erfolgreichen Übertragung. Koordinaten und Ortsnetz-Konfiguration bleiben ausschließlich für Administratoren sichtbar.

### v0.9.58 Ortsnetz-Auslastung-Integration

BPSTracker kann optional alle fünf Minuten zusammengehörige Dreiphasen-Messwerte des Netz-Shellys an `ortsnetz-auslastung.de` senden. Die Integration wird unter **Setup → Schnittstellen** mit Netz-Shelly und Breiten-/Längengrad eingerichtet; die PV-Anlagengröße ist optional. Simulationsdaten werden niemals übertragen, unbekannte optionale Werte werden weggelassen und die letzte HTTP-Antwort bzw. ein Fehler wird im Setup angezeigt.

### v0.9.57 Geringere Datenbanklast und schnellere Anmeldung

v0.9.57 behebt unnötige Rechenlast bei den Tagesenergie-Zusammenfassungen.
Abgeschlossene Tage bleiben unverändert gespeichert: Die Hintergrundwartung
trägt nur noch fehlende Tage nach. Auch beim Löschen alter Rohmessungen werden
vorhandene Tagesergebnisse nicht überschrieben. Die öffentliche JSON-API
berechnet vergangene Tage nicht mehr bei jeder Anfrage.

Dashboard, JSON-API und Kindle lesen für die aktuelle Tagesbilanz nur noch
den jeweils ersten und letzten gültigen Energiezählerstand pro Shelly-Kanal
aus der Datenbank statt sämtliche Rohmessungen mit JSON-Daten zu laden.
Bestehende Energieformeln, Kanalzuordnungen, Gesamtkosten und History bleiben
unverändert. Die laufenden Tageswerte fließen weiterhin in die Gesamtbilanz
und die Gesamtkostenbilanz ein.

Die stündliche Wartung läuft jetzt außerhalb des Hauptthreads und startet
zusätzlich unmittelbar nach dem UTC-Tageswechsel. Die Current-Values-API
blockiert den Hauptthread ebenfalls nicht mehr. Es sind weder eine
Datenbankmigration noch ein Löschen von Messdaten erforderlich.

Nach Veröffentlichung der neuen Docker-Images lässt sich eine Image-Installation
in `/opt/bpstracker` mit `bash ./update.sh --tag v0.9.57` aktualisieren.

### v0.9.56 Nicht-blockierende Luftsensor-API-Antworten

v0.9.56 stellt alle Luftsensor-GET-Endpunkte auf reine Cache-Antworten um, damit Dashboard-Header, öffentliche Luftsensordaten und `/api/current-values` nicht mehr auf Live-Anfragen an Sensor oder Weather Underground warten. Der bestehende Backend-Poller aktualisiert Luftsensor und Weather-Underground-Status im Hintergrund alle 180 Sekunden, sodass UI und API auch bei langsamem Sensor oder Upload-Ziel erreichbar bleiben.

Image-basierte Installationen können in `/opt/bpstracker` direkt mit `bash ./update.sh --tag v0.9.56` aktualisiert werden.

### v0.9.55 Schnelle Current-Values-API mit Luftsensor-Cache

v0.9.55 hält die optionale JSON-API `/api/current-values` schnell, wenn ein Luftdatensensor eingerichtet ist. Der Endpunkt liest Luftsensorwerte jetzt aus dem lokalen Cache, statt während des öffentlichen API-Aufrufs Live-Anfragen an Sensor und Weather Underground auszuführen. Langsame oder nicht erreichbare Luftsensoren können die aktuellen Energiewerte dadurch nicht mehr ausbremsen, und ein Regressionstest stellt sicher, dass die API keinen Live-Luftsensorabruf auslöst.

Image-basierte Installationen können in `/opt/bpstracker` direkt mit `bash ./update.sh --tag v0.9.55` aktualisiert werden.

### v0.9.54 Luftsensorwerte in der Current-Values-API

v0.9.54 ergänzt den eingerichteten Luftdatensensor in der optionalen JSON-API `/api/current-values`. Die Antwort enthält jetzt einen `air_sensor`-Block mit aktuellen Mess- und Statuswerten wie Temperatur, Luftfeuchte, Taupunkt, Luftdruck, PM10 und PM2.5, während Sensor-Host und API-Key-Konfiguration privat bleiben. Der Simulationsmodus liefert simulierte Luftdaten über dasselbe Feld, und ein Backend-Regressionstest deckt die öffentliche API-Antwort ab.

Image-basierte Installationen können in `/opt/bpstracker` direkt mit `bash ./update.sh --tag v0.9.54` aktualisiert werden.

### v0.9.52 Weather-Underground-Key bleibt erhalten

v0.9.52 härtet das Speichern der Luftdatensensor-Einstellungen ab: Wenn das Weather-Underground-Key-Feld leer bleibt, sendet das Frontend keinen leeren Ersatz-Key mehr. Zusätzlich stellt ein Backend-Regressionstest sicher, dass der bereits verschlüsselt gespeicherte Key erhalten bleibt, wenn nur andere Luftsensor-Einstellungen geändert werden.

Image-basierte Installationen können in `/opt/bpstracker` direkt mit `bash ./update.sh --tag v0.9.52` aktualisiert werden.

### v0.9.51 Höhenkorrigierter Luftdruck

v0.9.51 ergänzt im Setup des Luftdatensensors eine Sensorhöhe in Metern. BPSTracker berechnet daraus den auf Meereshöhe korrigierten Luftdruck, zeigt den Luftdruck in den Luftdaten der Webapp in hPa an und lädt den höhenkorrigierten Wert als `baromin` zu Weather Underground hoch.

Image-basierte Installationen können in `/opt/bpstracker` direkt mit `bash ./update.sh --tag v0.9.51` aktualisiert werden.

### v0.9.50 Taupunkt für Luftdaten und Weather Underground

v0.9.50 berechnet den Taupunkt aus Temperatur und Luftfeuchte des Luftdatensensors mit der Magnus-Formel, gerundet auf eine Nachkommastelle in Grad Celsius. Der Taupunkt wird in den Luftdaten der Webapp angezeigt und als `dewptf` zu Weather Underground hochgeladen.

Image-basierte Installationen können in `/opt/bpstracker` direkt mit `bash ./update.sh --tag v0.9.50` aktualisiert werden.




### v0.9.71 Direktdownload-Backup, Restore und Compose-aware Updates

v0.9.71 stellt verschlüsselte Backups auf einen clientseitigen Ablauf um. Neue Backups werden nur noch temporär im Backend erzeugt, direkt vom Browser heruntergeladen und nach Abschluss der HTTP-Antwort automatisch gelöscht. Dadurch belegen Backup-Archive keinen dauerhaften Speicherplatz mehr auf dem BPSTracker-Host. Unter Setup kann eine zuvor heruntergeladene `.bpsenc`-Datei nun wieder hochgeladen und mit ihrem Backup-Passwort wiederhergestellt werden. Vor dem eigentlichen Restore werden Verschlüsselungsheader, Manifest, Archivstruktur und Pfade geprüft; unsichere Archiveinträge werden abgelehnt. Der PostgreSQL-Import läuft in einer einzigen Transaktion, sodass ein fehlgeschlagener Restore zurückgerollt wird und keine teilweise wiederhergestellte Datenbank zurückbleibt. Persistente Backend-Daten aus dem Archiv werden ebenfalls wiederhergestellt. Alte serverseitige Backups aus 0.9.68 und älter bleiben über die Kompatibilitäts-API erreichbar, werden von aktuellen Versionen aber nicht mehr neu angelegt. Die Host-Datei `.env` und der `SECRET_KEY` werden beim Restore bewusst nicht überschrieben; für einen Umzug auf einen anderen Host muss deshalb der ursprüngliche `SECRET_KEY` separat übernommen werden.

Auch das Update einer Image-Installation berücksichtigt jetzt Compose-Änderungen. `update.sh` lädt vor dem Image-Pull die passende `docker-compose.images.yml`, validiert sie mit Docker Compose, sichert die bisherige Datei mit Zeitstempel und startet erst danach die Dienste neu. Bei einem Tag-Update wird die Compose-Datei aus demselben Git-Tag geladen; `--latest` verwendet `main`. Damit gehen zukünftige Service-, Dependency- oder Volume-Änderungen bei Installationen unter `/opt/bpstracker`, die kein Git-Checkout sind, nicht mehr verloren.

### v0.9.68 Zuverlässige verschlüsselte Backups mit PostgreSQL 16

v0.9.68 behebt die Erstellung verschlüsselter Backups gegen die von BPSTracker verwendete PostgreSQL-16-Datenbank. Das Backend-Image installiert jetzt gezielt `postgresql-client-16` aus dem offiziellen PostgreSQL-Repository statt des Debian-Bookworm-Standardclients (PostgreSQL 15), der keinen PostgreSQL-16-Server sichern kann. Fehler von `pg_dump` werden nun protokolliert und mit einer verständlichen API-Fehlermeldung zurückgegeben, einschließlich fehlendem Client und Timeout. Die Backup-Oberfläche zeigt während der Erstellung außerdem eine eindeutige Fortschrittsmeldung und meldet Fehler über einen Alert-Bereich.

### v0.9.67 Automatische Reparatur der Backend-Datenrechte

v0.9.67 behebt Backup-Fehler wie `PermissionError: [Errno 13] Permission denied: '/app/data/backups'`, wenn der persistente Host-Bind-Mount `/opt/bpstracker/data/backend` falsche Besitzrechte hat. Alle Compose-Varianten starten nun vor dem eigentlichen Backend einen kurzlebigen Dienst `backend-data-init`. Dieser legt bei Bedarf das Backup-Verzeichnis an und setzt die Besitzrechte von `/app/data` auf UID/GID `10001:10001`. Das normale BPSTracker-Backend läuft weiterhin als unprivilegierter Benutzer `bpstracker` mit schreibgeschütztem Root-Dateisystem und entfernten Capabilities. Dadurch reparieren auch normale Updates mit `docker compose pull` / `docker compose up -d` den Backend-Datenordner automatisch, ohne dass vorher manuell `chown` ausgeführt werden muss.

### v0.9.66 Selbstheilender Messwert-Poller

v0.9.66 macht den dauerhaft laufenden Messwert-Poller robuster. Eine unerwartete Exception außerhalb der gerätespezifischen Fehlerbehandlung (zum Beispiel ein vorübergehender Datenbank-/Sessionfehler beim Vorbereiten eines Poll-Zyklus) wird mit Stacktrace protokolliert und beendet die Hintergrund-Task nicht mehr. BPSTracker wartet das normale Poll-Intervall ab und fährt automatisch mit dem nächsten Zyklus fort; ein reguläres Abbrechen der Task beim Herunterfahren wird weiterhin korrekt weitergegeben.

### v0.9.65 Ortsnetz-Statuskachel auf jeder Seite

v0.9.65 zeigt die kompakte **Ortsnetz-API**-Statuskachel im Kopfbereich auf allen Hauptseiten (Dashboard, Verlauf, Setup und Hilfe) dauerhaft an. Dadurch bleibt der Übertragungsstatus auch beim Navigieren durch BPSTracker sichtbar. Das bestehende dreizeilige Layout, die Statusfarben und das Link-Verhalten bleiben unverändert.

### v0.9.71 Temporärer Backup-Arbeitsbereich auf Datenträger

v0.9.71 behebt die Erstellung größerer Backups bei gehärteten Installationen, in denen `/tmp` absichtlich auf 64 MiB begrenzt ist. Backup-Erstellung und Wiederherstellung verwenden nun `/app/data/.backup-work` als temporären Arbeitsbereich auf dem Datenträger. Der Arbeitsbereich wird nach jedem Vorgang bereinigt und vom Backup-Inhalt ausgeschlossen; heruntergeladene Backups bleiben daher weiterhin nicht dauerhaft auf dem Host liegen.




### v0.9.77 Geschützte SECRET_KEY-Rotation und sicherere Updates

v0.9.77 ergänzt das separate Wartungsskript `rotate-secret-key.sh`. Vor jeder Schlüsseländerung erstellt und prüft es ein vollständiges lokales Recovery-Backup unter `security-backups/`. Enthalten sind ein PostgreSQL-Dump im Custom-Format, PostgreSQL-Globals, die Backend-Daten, die ursprüngliche `.env`, Deployment-Dateien, Docker-Inspect-Snapshots, ein Manifest und SHA-256-Prüfsummen. Mit `--backup-only` wird ausschließlich dieses Recovery-Backup erstellt.

Für die eigentliche Rotation gibt der Administrator den neuen `SECRET_KEY` zweimal verdeckt ein. BPSTracker erzeugt oder zeigt den neuen Schlüssel nicht automatisch an; er muss mindestens 32 Zeichen lang sein. Vorhandene verschlüsselte TOTP-Secrets, Shelly-Passwörter, Weather-Underground-Zugangsdaten, Pushover-Zugangsdaten, Gotify-Tokens und weitere `_ciphertext`-Einstellungen werden transaktional neu verschlüsselt. Bei einem Fehler versucht das Skript sowohl die vorherigen verschlüsselten Werte als auch die ursprüngliche `.env` wiederherzustellen. Nach einer erfolgreichen Rotation sind bestehende Login-Sitzungen ungültig.

Auch der Image-Updater wurde abgesichert: Fehlt `.env`, bricht `update.sh` jetzt ab, statt eine Ersatzdatei anzulegen. Vor dem Update wird eine geschützte `.env`-Sicherung erstellt, heruntergeladene Deployment-Dateien werden validiert, das aktuelle Rotationsskript wird installiert und `update.sh` selbst wird erst nach einem erfolgreichen Container-Update ersetzt. Recovery-Backups enthalten Secrets und müssen ausschließlich für root lesbar bleiben.

### v0.9.76 Vertrauenswürdige Proxys nur noch über die Umgebung

Vertrauenswürdige Reverse-Proxys sind jetzt eine Deployment-Sicherheitsgrenze und keine normale Web-Einstellung mehr. `BPSTRACKER_TRUSTED_PROXIES` wird ausschließlich in der geschützten `.env` als kommagetrennte Liste von Proxy-IPs/CIDRs gesetzt (zum Beispiel `BPSTRACKER_TRUSTED_PROXIES=192.168.178.247`). Im Setup wird die wirksame Liste in der Client-IP-Diagnose nur noch angezeigt. Nach einer Änderung muss der Backend-Container neu erstellt werden. Die Install-/Update-Skripte schützen `.env` mit Modus `0600`, verwenden `umask 077`, überschreiben vorhandene Werte nicht und geben `SECRET_KEY` nicht mehr im Klartext auf der Konsole aus.

### v0.9.75 Login-Schutz mit vertrauenswürdiger Proxy-Kette

BPSTracker kann jetzt eine ermittelte Source-IP nach wiederholten fehlgeschlagenen Passwort-Logins vorübergehend sperren. Die Funktion ist nach dem Update standardmäßig deaktiviert, bis die neue Client-IP-Diagnose geprüft wurde. Als vertrauenswürdig soll nur der tatsächliche vorgeschaltete Reverse-Proxy eingetragen werden, zum Beispiel die Traefik-Host-IP oder ein möglichst enges CIDR. BPSTracker wertet `X-Forwarded-For` von rechts nach links aus und entfernt nur ausdrücklich konfigurierte Proxy-Hops, bevor die Client-IP bestimmt wird. Im Setup werden der direkte Backend-Peer, `X-Real-IP`, `X-Forwarded-For`, die Trusted-Proxy-Liste und die ermittelte Client-IP angezeigt. Fehlversuche und Sperrdauer sind konfigurierbar; ein erfolgreicher Login setzt den Fehlversuchszähler zurück. Optional kann eine neue Sperre über Pushover oder Gotify gemeldet werden. Die vorhandenen kurzfristigen Rate-Limits bleiben als zusätzliche Schutzschicht aktiv.

### v0.9.74 Dashboard-Screenshot und Ortsnetz-Bezeichnung

v0.9.74 ersetzt den Dashboard-Übersichtsscreenshot durch die aktuelle Oberfläche. Auch in der englischen Oberfläche bleibt der deutsche Projektname **Ortsnetz-API** erhalten und wird nicht mehr als „Grid API“ übersetzt.

### v0.9.73 Pushover-Geräteauswahl

v0.9.73 ergänzt in den Benachrichtigungseinstellungen ein optionales Feld **Pushover Device**. Wird dort der Name eines registrierten Pushover-Geräts eingetragen, werden BPSTracker-Warnungen und Tagesberichte gezielt nur an dieses Gerät gesendet. Bleibt das Feld leer, sendet Pushover wie bisher an alle aktiven Geräte des konfigurierten Benutzers.

### v0.9.72 Benachrichtigungen und Systemüberwachung

v0.9.72 ergänzt optionale Benachrichtigungen über Pushover oder Gotify. Die Backend-Überwachung erkennt ausbleibende Messwerte, sendet pro Störung nur eine Warnung und kann nach Wiederaufnahme der Messung eine Entwarnung schicken. Optional wird zu einer frei einstellbaren Uhrzeit ein Tagesbericht mit PV-Erzeugung, Netzbezug, Einspeisung und berechnetem PV-Eigenverbrauch versendet; verwendet wird die in BPSTracker eingestellte Zeitzone. Zugangsdaten werden verschlüsselt gespeichert. Ein vollständiger Host- oder Container-Ausfall benötigt weiterhin eine externe Erreichbarkeitsüberwachung, da ein ausgeschaltetes System selbst keine Nachricht senden kann.

### v0.9.78 Optionales Proxmox-LXC und First-Boot-Schlüsseleinrichtung

v0.9.78 ergänzt unter `proxmox/` einen optionalen Proxmox-VE-Installationsweg. `proxmox/create-lxc.sh` kann entweder einen unprivilegierten Debian-12-LXC erstellen oder eine wiederverwendbare Proxmox-Vorlage vorbereiten. Im LXC werden Docker/Compose installiert und für die Ersteinrichtung ein temporärer HTTPS-Wizard auf Port 8443 gestartet. Ein nur für root lesbarer einmaliger Setup-Code pro LXC verhindert, dass ein anderer LAN-Client die Ersteinrichtung übernehmen kann; nach erfolgreichem Setup wird er gelöscht.

Bei einer Neuinstallation sammelt der Wizard Maus-/Pointerbewegungen und deren Zeitabstände als zusätzliche Entropie und mischt sie mit `crypto.getRandomValues()` des Browsers. Nach SHA-256 entsteht daraus ein 64-stelliger hexadezimaler `SECRET_KEY`. Der erzeugte Schlüssel wird einmal angezeigt; die Installation kann erst fortgesetzt werden, nachdem seine sichere Ablage bestätigt wurde. Alternativ kann ein vorhandener `SECRET_KEY` zweimal eingegeben werden; er muss mindestens 32 Zeichen lang sein. Diese Variante ist für Migrationen vorgesehen, damit verschlüsselte Secrets aus einem vorhandenen `.bpsenc`-Backup weiterhin entschlüsselt werden können. Das eigentliche Backup wird weiterhin ausschließlich über die normale BPSTracker-Backup/Restore-Oberfläche eingespielt.

Der Wizard erzeugt `/opt/bpstracker/.env` als `root:root` mit Modus `0600`, legt ein separates zufälliges PostgreSQL-Passwort an, startet die passende BPSTracker-Version und deaktiviert sich nach erfolgreichem Healthcheck. Der Proxmox-Weg ist vollständig optional und verändert bestehende Docker/GHCR-Installationen nicht. Details stehen in `proxmox/README.md`.


### v0.9.79 Jahresübersicht und Stromtarifhistorie

Ein eigener Eintrag **Jahresübersicht** im Hamburgermenü zeigt je Jahr Gesamtverbrauch, Solarerzeugung, Strombezugskosten und die Einsparung durch PV-Eigenverbrauch. Das laufende Jahr wird fortlaufend berechnet. Zum 31.12. wird ein vorläufiger Jahresdatensatz angelegt (die letzte Ausführung berücksichtigt die eingestellte UI-Zeitzone); nach Ablauf des vollständigen UTC-Messtages am 1.1. wird der Datensatz abgeschlossen. Verpasste Jahreswechsel werden anhand dauerhaft gespeicherter Tagessummen nachgeholt. Administratoren können abgeschlossene Jahre ausdrücklich neu berechnen; CSV-Export ist für angemeldete Benutzer möglich.

Die Stromkosten umfassen den Netzbezug zum jeweils gültigen **datierten Stromtarif** und eine optional einstellbare monatliche Grundgebühr. Die Ersparnis ist der selbst verbrauchte Solarstrom multipliziert mit dem gültigen Arbeitspreis. Administratoren verwalten historische Tarife auf der Jahresübersicht. Änderungen von Arbeitspreis bzw. Grundgebühr in den Finanz-Einstellungen werden mit Wirkung ab dem nächsten UTC-Tag in der Tarifhistorie gespeichert. Zeiträume ohne bekannte frühere Tarife sind als **Preis geschätzt** gekennzeichnet. Einspeisevergütung und historische Währungsumrechnungen sind nicht enthalten. Die Jahreswerte beruhen auf den vorhandenen UTC-Tagessummen und können bei Messlücken unvollständig sein. Ein abgeschlossener Jahresdatensatz wird durch spätere Tarifänderungen nicht automatisch verändert; dafür gibt es „Neu berechnen“.
