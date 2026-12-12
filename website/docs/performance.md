# Statische Performance-Optimierungen

Der lokale Stand basiert auf dem freigegebenen Main-Commit 542521d5e3fabc606421a19ae9502665ee5f87ae. Er verändert weder Produkttexte noch Shop-API, Warenkorb oder Checkout. Noch nicht veröffentlicht.

## Bilder

Logo und Hero behalten ihre Originaldateien und das bisherige Layout. Die versionierten Varianten unter public/images/site-previews werden mit dem vorhandenen Sharp erzeugt:

    npm run images:site

Nach einer Änderung der Originale ist dieser Befehl nötig. Das Manifest content/site-image-previews.json bindet die Varianten an Originalinhalt und Rezept. Der Export prüft die Bindung; veraltete oder fehlende Varianten verhindern einen Build. Logo-PNG und verlustfreie WebP-Varianten erhalten die Transparenz. Der Hero erhält responsive WebP-Varianten sowie einen passenden hoch priorisierten Preload. Metadaten und Social-Media-Bilder verwenden weiterhin die bestehenden Original-URLs.

Produktvorschauen behalten ihre bisherigen JPEG-Fallbacks. WebP mit Qualität 86 und zusätzlicher langer Kante 960 wird beim Export aus denselben Originalen erzeugt. Die WebP-Pfade enthalten webp-v1: bei späteren Änderungen des Kodierungsrezepts ist diese Version vor Verwendung langer Cache-Laufzeiten zu erhöhen. Originalbilder werden erst beim Öffnen der Großansicht geladen. Die Hero-Auswahl berücksichtigt die für object-fit: cover nötige Auflösung statt nur die schmale Bildschirmbreite. Die native picture/img-Ausgabe ersetzt den im statischen Export unnötigen Next-Image-Clientcode. Header und Footer nutzen dieselben kleinen Logoquellen.

## Hosting-Konfiguration separat prüfen

Der markierte Block CARMAJA STATIC PERFORMANCE in hosting/.htaccess und .htaccess.publish.example ergänzt gzip für CSS, JavaScript und SVG, falls die optionalen Apache-Module verfügbar sind. JSON, PHP und Bestands-/Warenkorbdaten gehören nicht zu diesen Kompressionstypen.

Ein Jahr immutable gilt ausschließlich für erfolgreiche HTTP-200-Antworten aus den versionierten Next-, Produktvorschau- und Websitebildpfaden. HTML, normale Produktoriginale mit stabilen Dateinamen, API, Warenkorb, Checkout und Fehlerantworten bleiben außerhalb dieser Regeln. ETag/Last-Modified und bestehende Sicherheits-/Redirectregeln bleiben bestehen.

Der normale Produktionswebsite-Workflow schließt die Root-.htaccess absichtlich aus. Die Hosting-Regeln werden daher durch einen späteren gewöhnlichen Website-Deploy NICHT automatisch aktiviert. Vor einer ausdrücklich freigegebenen Veröffentlichung müssen sie über den getrennten Hosting-Wartungsweg mit der tatsächlichen Serverkonfiguration abgeglichen werden. Keine automatische Änderung von Produktionsservern oder Deployment-Workflows ist Bestandteil dieses lokalen Stands.

## Verifikation

    npm run lint -- --deny-warnings
    npm test
    npm run build

Die Apache-Integration läuft automatisch, wenn Apache unter /usr/sbin/apache2 verfügbar ist, oder mit CARMAJA_APACHE_BINARY und CARMAJA_APACHE_MODULES. Ohne Apache wird nur dieser zusätzliche Integrationstest als nicht verfügbar ausgewiesen. Der Test startet ausschließlich eine kurzlebige localhost-Instanz und prüft gzip/identity, Vary, Cache-Abgrenzung, API no-store, 404 und fehlende optionale Module. Die bestehenden Deployment-/Warenkorbtests bleiben aktiv.

Lokale Vorher-/Nachher-Messungen und Sicht-/Shopprüfungen sind von den öffentlichen PageSpeed-Messungen zu unterscheiden. Neue Google-PageSpeed-Ergebnisse für die optimierte Live-Seite sind erst nach einem später ausdrücklich freigegebenen Deploy möglich.

## Ergebnis der lokalen Prüfung am 18.11.2026

Geprüft wurde der uncommittete Stand im Branch codex/performance-optimierung. Der bestehende GitHub-CI-Ablauf wurde lokal mit Node 24.16.0 und gesperrten Abhängigkeiten nachgebildet: npm ci, npm audit --audit-level=moderate (0 Schwachstellen), Lint mit --deny-warnings (0 Warnungen/Fehler), npm test (295 Node-Tests erfolgreich, kein übersprungener Node-Test, einschließlich echtem Apache) und Produktionsbuild mit erfolgreicher Exportprüfung. Alle vier bestehenden Deployment-Shelltests waren erfolgreich. Der darin auf Linux mangels PHP ausgelassene Klickstatistik-Test wurde separat unter Windows mit PHP 8.4.22 erfolgreich ausgeführt. Es gab keinen GitHub-Push oder Workflowstart.

Die Browserprüfung erfasste 30 Seiten, 84 interne Ziele und alle 15 Produkte. Geprüft wurden Galerie/Originalzoom, mobile Navigation, Hinzufügen zum Warenkorb, Mengenänderung, Angebotspreis, Checkout-Weiterleitung mit lokalem Zahlungsstub sowie Ausverkauf, API-503 mit erneutem Abruf und ungültige Währung. Keine echte Bestellung oder Zahlung. Eine zusätzliche Prüfung aller 15 Produkte bestätigte unveränderte Beschreibungen und Product-Daten, korrekte aus der simulierten API abgeleitete Offer-Preise sowie übereinstimmende Versand-/Rückgaberichtlinien. Keine JavaScript-Seitenfehler.

Desktop 1440 × 900 und Mobil 390 × 844: Überschriften-, Logo- und Bildrechtecke auf Startseite, Katalog und Sodalith waren gegenüber dem bisherigen Produktionsexport exakt gleich. Screenshots wurden verglichen. Eine zusätzliche Layoutprüfung bei 320 × 760 war erfolgreich.

Die folgende Dateigrößenmessung erfolgte lokal im frischen Chrome-Kontext mit DPR 1; es sind tatsächlich ausgewählte Bilddateien, keine Google-Schätzungen. Andere Auflösungen/DPR wählen andere passende Varianten.

| Bild | Vorher | Nachher | Einsparung |
| --- | ---: | ---: | ---: |
| Logo | 333.166 B | 2.790 B | 99 % |
| Hero Mobil | 233.773 B | 95.176 B | 59 % |
| Hero Desktop | 233.773 B | 168.044 B | 28 % |
| Erstes Katalogbild | 58.306 B | 45.264 B | 22 % |
| Sodalith Hauptbild Mobil | 60.560 B | 49.046 B | 19 % |
| Sodalith Hauptbild Desktop | 168.914 B | 84.258 B | 50 % |

Drei frische lokale Aufrufe je Seite/Gerät ergaben LCP-Mediane (vorher → nachher): Desktop Startseite 248 → 280 ms, Katalog 292 → 252 ms, Sodalith 276 → 344 ms; Mobil Startseite 340 → 220 ms, Katalog 276 → 204 ms, Sodalith 316 → 212 ms. CLS war jeweils 0. Diese localhost-Läufe ohne CPU-/4G-Drosselung und mit simulierter Shop-API sind Funktions-/Regressionsmessungen. Sie belegen keine entsprechenden Live-LCP-Werte; die Desktopzeiten zeigen die Laufzeitschwankung. JavaScript blieb praktisch gleich groß (Startseite/Katalog +141 B, Sodalith −304 B unkomprimiert), eine erhebliche JS-Verkleinerung wird nicht behauptet. INP/Felddaten wurden nicht gemessen.

Offen bis zu einer später freigegebenen Veröffentlichung: reale Hosting-Kompression und Cache-Header aktivieren/prüfen, danach neue PageSpeed-Mobil-/Desktopmessungen mit demselben Seitenumfang. Die lokal getesteten Regeln sind noch nicht auf dem Server aktiv. Die bestehenden Produkttexte, Originalbilder, Rechtsangaben, Preis-/Bestandsquelle, Shop-API und Zahlungssteuerung sowie package-lock.json blieben unverändert.

## Mobile Ladeprüfung vom 08.12.2026 – Korrektur nur lokal

Ausgang ist `main` bei `45ccd80afcd33828c394ad86e921e6cc56c954f7`; die Korrektur liegt isoliert auf `codex/mobile-loading-fix`. Die obigen Veröffentlichungsgrenzen vom November beschreiben den damaligen Stand. Am 8. Dezember waren Kompression und Cache-Header öffentlich bereits nachweisbar aktiv. Keine Server-, Produkt-, Bestands- oder Konfigurationsänderung in diesem Auftrag.

Der [externe mobile PageSpeed-Lauf vom 08.12.2026, 10:08 MEZ](https://pagespeed.web.dev/analysis/https-www-carmaja-perlen-de/ljw3ag35h7bifutfymyfep?form_factor=mobile) prüfte die öffentliche Startseite mit Lighthouse 13.7, Moto-G-Power-Emulation, langsamem 4G und Erstbesuch: Performance 78, FCP 1,2 s, LCP 3,3 s, TBT 40 ms, CLS 0,279. Dies sind Labordaten, keine Messung auf dem konkreten Telefon und keine realen Nutzerdaten. Einzelne lokale HTTP-Abrufe waren mit etwa 0,1–0,35 s unauffällig; sie ersetzen den gedrosselten mobilen Test nicht.

Bestätigte Ansatzpunkte und lokale Korrekturen:

- Der nach dem Laden eingeblendete Statistik-Hinweis lag im normalen Dokumentfluss und verschob die Seite. Er liegt nun am unteren Fensterrand außerhalb des Dokumentflusses, mit begrenzter Höhe und internem Scrollen. Beide Entscheidungen, Texte, Detailinformationen, Widerruf und Speicherfristen bleiben unverändert. Ein fehlgeschlagenes Speichern der Entscheidung bleibt sichtbar.
- Das LCP-Hintergrundbild des Adventsmotivs wurde erst über CSS entdeckt. Ein Preload verweist nun auf exakt dieselbe erzeugte Bilddatei; keine zweite Bildkopie.
- Die Größenangabe für das Startbild überschätzte dessen dargestellte Breite. Die korrigierte Angabe nutzt die vorhandenen Bildvarianten: Bei der geprüften mobilen Auswahl reichen 480 statt 960 Pixel, 34.192 statt 95.176 Byte (rund 64 % weniger für dieses Bild). Andere Bildschirmbreiten und Pixeldichten wählen weiterhin größere Varianten; Original- und Vergrößerungsbilder bleiben unverändert.
- Im externen Lauf trat bei `/shop/v3/context` ein Netzwerk-Timeout auf, den lokale Abrufe nicht reproduzierten. Seine Server-/Netzwerkursache ist nicht nachgewiesen. Öffentliche GET-Leseaufrufe für Kontext, Warenkorb und Live-Produkt haben nun eine Acht-Sekunden-Grenze einschließlich Antwortkörper. Das ist eine Ausfallschutzmaßnahme, kein Nachweis einer behobenen Netzwerkursache. Kein automatischer Neuversuch und keine Änderung an schreibenden Warenkorb-/Checkoutaufrufen oder deren Idempotenz.

Lokale Nachweise: Lint, Testexport und lokaler Produktionsbuild mit Exportprüfung erfolgreich. Von 352 Node-Tests bestanden unter Windows 347, zwei Apache-Integrationstests waren mangels Apache nicht verfügbar und drei unveränderte Shell-/Berechtigungstests scheiterten an der Windows-Ausführungsumgebung. Diese drei sowie drei weitere Shell-Suiten bestanden anschließend isoliert unter Linux mit künstlichen Zielen; der darin enthaltene zusätzliche PHP-Klickstatistiktest war mangels Linux-PHP nicht verfügbar. Kein PHP- oder Hostingcode wurde geändert. Acht neue gezielte Tests prüfen Ladefristen, Abbruch, Antwortkörper, Fehler/Erholung, Layoutvertrag, Bildgrößen und die Abgrenzung zu Mutationen.

Die lokale Browserprüfung mit simulierter Shop-API bestätigte bei 375 CSS-Pixeln unveränderte Position des Hauptinhalts vor und nach Ablehnen beziehungsweise Wiederöffnen des Hinweises. Auch bei 305 × 480 CSS-Pixeln bleiben Details scrollbar und ohne horizontalen Überlauf. Bei API-503 erscheint eine verständliche Fehlermeldung samt erneutem Abruf. Keine echte Zahlung oder Bestellung. Diese Funktionsprüfung ohne 4G-/CPU-Drosselung ist kein neuer Lighthouse-/Live-Geschwindigkeitsnachweis.

Offen: Prüfung/Commit/PR und ausdrücklich freigegebene Veröffentlichung; anschließend erneuter externer Mobilvergleich und Prüfung auf dem betroffenen Handy. Die Netzwerk-Timeout-Ursache bleibt bei erneuter Beobachtung separat zu untersuchen. Nicht als bereits live behoben ausweisen.

## Mobil- und Angebotsabruf vom 12.12.2026

Vor der Umstellung: [PageSpeed auf langsamem 4G](https://pagespeed.web.dev/analysis/https-www-carmaja-perlen-de/wg51vqes8eidct2htls01h?form_factor=mobile) zeigte 1,2 s bis zum ersten Inhalt, 3,4 s bis zum großen Bildbereich und CLS 0,279. Die Website bereitet zusätzlich die Verbindung zur jeweils konfigurierten Shop-API vor. Der Verbindungsaufbau liest weder Preise noch Warenkörbe.

Das separat verwaltete PHP-Modul `_internal/product-offers.php` benötigt cURL mit asynchronem DNS und gültigem CA-Speicher. Vor Installation PHP 8.4 und echte öffentliche Lesezugriffe prüfen. Statt zwei unabhängiger Stream-Timeouts gilt für den serverseitigen Preisabruf ein gemeinsames monotones Zeitbudget von 3 s inklusive Antwortkörper. Der erste Versuch erhält bis zu 1,2 s, ein zweiter nur die Restzeit; Verbindungsaufbau jeweils höchstens 800 ms. Keine Wiederholung von Zertifikatsfehlern, Weiterleitungen, 4xx oder ungültigen Angeboten. Bei Ausfall bleibt das bekannte 503-Verhalten mit sichtbarem Produkt und erneuter Browserprüfung erhalten. Kein Angebotscache. Der statische Website-Workflow installiert dieses Modul nicht.

Bei Rollback nur das vorab geprüfte und gesicherte Modul atomar zurücknehmen. Website und Modul bleiben unabhängig kompatibel. Nach jeder Aktivierung öffentliche Detailseiten, initiale Angebote, Fehlerstatus, Cache-Regeln und den mobilen Erstaufruf prüfen. Eine begrenzte Wartezeit auf ein Angebot behebt keine externe Störung des HTTPS-Verbindungsaufbaus.

## Produktseiten ohne öffentlichen Rückruf – lokaler Kandidat, 12.12.2026

Für den Seitenaufbau soll kein zweiter HTTP-Auftrag im selben Hosting warten müssen. Nur für eine bereits vom Renderer geprüfte, veröffentlichte Kaufseite liest ein privater PHP-8.4-Prozess über `loadOfferBatch` ein einzelnes Angebot aus dem vorhandenen Shop. Die private Konfiguration wird nicht im Websiteprozess geladen. Kein Zwischenspeicher, keine neue HTTP-Route, kein externer Dienst, keine Warenkorb- oder Bestandsmutation. Bei deaktiviertem Checkout bleibt die Verfügbarkeit aus. Öffentliches API-Ratenlimit, Browserprüfung, Kaufbedingungen und Feed bleiben unverändert. Das begrenzt die Abhängigkeit der Produktanzeige vom zweiten Webaufruf; Wartezeit vor Erreichen des Webservers oder Ausfall der Browser-API behebt es nicht.

Freigabe und Rückbau (keine Aktivierung durch den statischen Build):

1. PHP-8.4-Paket-CI, Linux-Abbruchtest und Vergleich der öffentlichen Projektion. Vor Aktivierung die aktuellen beiden Hostingdateien privat sichern und bytegleich prüfen. Nachweis der Backup- und Rückbaumöglichkeit. Keine aktive Runtime überschreiben.
2. Separat `product-offer-private/product-offer-reader.php` ausschließlich nach `/home/www/carmaja-private-shop/product-offer-reader.php` (0600) neben dem vorhandenen privaten `program/` installieren. Die Datei enthält keine Konfiguration. PHP-Lint, Eigentümer, Pfade, Rechte und Live-Vergleich für jede veröffentlichte Kaufseite prüfen. Der Aufrufer benötigt das Linux-Programm `/usr/bin/timeout` und `/usr/bin/php8.4`.
3. Vor dem Wechsel den Aufruf aus der **Web-PHP-Umgebung** geschützt, ohne öffentliche Diagnoseroute testen: `proc_open` mit Argumentliste ohne Shell, privater Leser, leere Umgebung, 1,5-s-Grenze. Auch Mehrfachaufrufe und Prozessbudget prüfen. Keine Aktivierung bei fehlenden Rechten, Abweichungen oder Fehlern. CLI-Erfolg allein reicht nicht.
4. Zunächst die abwärtskompatible Bibliothek `_internal/product-offers.php`, zuletzt den Einstieg `product-offer.php` jeweils atomar ersetzen. Preise, Verfügbarkeit, JSON-LD, no-store, Wunscharmband und gesperrten Kauf bei Fehler prüfen. Bei Abweichung **zuerst** den vorherigen Einstieg, dann die Bibliothek hashgeprüft zurücknehmen. Erst danach den neuen privaten Leser entfernen. Keine Cron-, DNS-, Shop- oder Datenänderungen.
