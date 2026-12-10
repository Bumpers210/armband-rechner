# Produktfeed auf IONOS

Die vorgesehene Feed-URL ist `https://www.carmaja-perlen.de/merchant-feed.xml`.
Der Feed läuft mit PHP und Apache. Der normale Next.js-Produktionsbuild
generiert `out/merchant-catalog.json` mit Artikelnummer, öffentlicher
Produkt-ID, Slug, Titel, Kurzbeschreibung und Hauptbild. Beim späteren
Katalogexport wird diese Datei mit dem aktuellen Katalog neu erzeugt. Die
Exportprüfung vergleicht ihren Inhalt mit der freigegebenen Produktquelle und
prüft zu jeder Zeile Sitemap, Detailseite und Bild.

PHP liest Preis und Verfügbarkeit bei jedem Abruf über die bestehende
öffentliche Shop-API. Es verwendet die Angebotsvalidierung der Produktseiten.
Der Feed liest bis zu 24 Artikel je Anfrage über `GET /shop/v3/product-offers?ids=…`.
Der Checkoutdienst liest Preise, bestätigten Bestand und blockierende Reservierungen
in einer Datenbankabfrage. Die API prüft das bestehende Anfragelimit auch für diesen
Endpunkt. Bei 24 Kaufartikeln benötigt ein Feedabruf eine API-Anfrage. Größere
Kataloge werden gruppenweise gelesen. Für den vollständigen Feed gelten TLS-Prüfung,
festes Ziel, begrenzte Antwortgröße und 22 Sekunden Abrufbudget.
Bei vorübergehenden Transportfehlern oder ausgewählten
5xx-Antworten wird einmal wiederholt. Ein HTTP 429 veranlasst keine Wiederholung.
Bei fehlendem Katalog oder fehlerhaftem Angebot antwortet der gesamte Feed
mit HTTP 503 und `Retry-After: 60`. Es gibt keinen Feed- oder Preis-Cache.

Der Feed führt ausverkaufte Kaufartikel weiterhin auf. Das Wunscharmband und
Rückgabeangaben fehlen. Versand für Deutschland wird über die im Merchant
Center gespeicherte Versandrichtlinie zugeordnet. Der Feed wird nicht in die
Sitemap aufgenommen. `X-Robots-Tag: noindex` steuert die Suchindexierung der XML-Datei.

## Lokale Prüfungen

Im Verzeichnis `website` ausführen.

```sh
npm run build
npm run lint
node --test tests/node/merchant-feed.test.mjs
php tests/php/merchant-feed-test.php
php tests/php/shop-offer-batch-test.php
```

Der PHP-Test arbeitet mit simulierten API-Angeboten. Er prüft XML, frische
Preise, Ausverkauf, Teil- und Komplettausfall, ungültige Katalogdaten sowie
GET, HEAD und unerlaubte Methoden. Der Node-Test deckt die gemeinsame
Auswahl und XML-Ausgabe des lokalen Vorschaufeeds ab. Der Test der Shop-API
vergleicht die 24 gebündelten Angebote mit Einzelabrufen in einer lokalen
SQLite-Datenbank (PHP-Erweiterung PDO_SQLite), auch bei Reservierungen und
Preisänderungen.

## Spätere Aktivierung nach Freigabe

Bei der Umstellung auf den gebündelten Abruf zuerst den neuen Leseendpunkt im
Checkoutdienst bereitstellen und seine Angebote mit Einzelabrufen vergleichen.
Danach die interne Feed-PHP-Datei aktualisieren. Für einen Rückwechsel zuerst
den bisherigen Feed wiederherstellen. Der Einzelabruf bleibt für ältere
Feedversionen, Produktseiten und den Warenkorb verfügbar.

1. Die Web-PHP-Version 8.4, aktiviertes cURL, TLS-Zertifikatsprüfung, Zugriff
   auf die öffentliche API und den bestehenden Zugriffsschutz von `/_internal/`
   auf dem Zielhosting bestätigen. Die Laufzeit verwendet die bereits
   installierte Datei `_internal/product-offers.php`.
2. Die aktuelle Root-`.htaccess` sichern. Den separat vorliegenden Block aus
   `merchant-feed-hosting/apache-rules.conf` nach den HTTPS-/www- und
   allgemeinen Wartungsregeln sowie vor einer allgemeinen Auffangregel
   einfügen. Er schützt die Katalogdatei und aktiviert die XML-Route erst bei
   vorhandener Feed-Einstiegsdatei.
3. Den passenden statischen Export mit `merchant-catalog.json` über den
   vorhandenen Website-Prozess aktivieren. `merchant-feed-hosting/_internal/merchant-feed.php`
   und anschließend `merchant-feed-hosting/merchant-feed.php` separat in
   den Webroot übernehmen. Der statische Prozess verpackt keine PHP-Laufzeit.
4. HTTPS, GET/HEAD, RSS-Header, alle erwarteten IDs und Links sowie
   Preis und Verfügbarkeit prüfen. `/merchant-catalog.json` muss HTTP 403
   liefern und `/merchant-feed.php` HTTP 404. Jede Einreichung im Merchant Center
   erhält eine eigene Freigabe.
5. Bei einer Störung zuerst die Feed-Einstiegsdatei aus dem Webroot nehmen.
   Den Zugriffsschutz für die Katalogdatei bis zu deren Entfernung beibehalten.
   Anschließend kann der gesicherte Stand der Hosting-Regeln wiederhergestellt werden.
