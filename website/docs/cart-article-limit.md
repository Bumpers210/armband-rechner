# Artikelgrenze einschließlich Sets – lokaler Stand 28. November 2026

Der Betreiber hat am 28. November klargestellt: maximal zehn Artikel je
Bestellung; ein Set zählt als ein Artikel. Die bestehende Summierung der
Artikelmengen entspricht dieser Regel. Keine Umrechnung in die Anzahl
physischer Armbänder, keine Änderung an Preis, Bestand oder Reservierung.

Produktseite, Warenkorb und Mengenfehler erklären diese Zählweise ausdrücklich.
Der gemeinsame Browserhinweis steht in `lib/cart-client.ts`; die PHP-API hat
dieselbe Fehlermeldung bei unverändertem Fehlercode und HTTP-Status.

## Lokal abgestimmte Vertragsfassung

Die v7 bleibt als `cartProductionLegalBundleV7` einschließlich ihres Hashs
unverändert archiviert. Der ebenfalls unveränderte Prüftentwurf
`cartArticleUnitLegalDraftV8` wird durch eine eigene freigegebene v8-Instanz
ergänzt. Lokal verwenden Website, Paketprüfung, Runtime-Vorlage,
Shopvertrag und Cutover-Vorlage dieselbe neue ID:

`cmj-production-legal-2026-11-28-v8`

Der freigegebene Inhalts-Hash ist
`0854170422bbb0540a14884682b1a9bbbdb352290eb3c02626234d0954b9f079`.
Der Entwurf behält seinen separaten Hash
`3add741200cffb5556f50524dd727f88cd64b3b446f0234893a0b88d8fd1b900`.
Die Paketprüfung bindet weiterhin die exakten Texte und beide Hashs;
ein bloß als freigegeben markierter, abweichender Text wird nicht akzeptiert.
Datenschutz, Widerruf, Versandpreis und Zahlungsbedingungen bleiben erhalten.
Der Produktionsbuild exportiert die neue Archivseite neben der historischen v7.

## Lokaler Integrationsnachweis

`node scripts/test-cart-legal-transition.mjs --local-mysql` baut und prüft das
private Paket und ruft `tests/mysql/cart-legal-transition.php` auf. Benötigt
PHP 8.4 mit den bereits installierten Erweiterungen `pdo_mysql` und `openssl`
sowie eine ausdrücklich eingerichtete leere Loopback-Testdatenbank. Der Test
akzeptiert ausschließlich die feste lokale Fixture-Konfiguration unter
`sys_get_temp_dir()/carmaja-legal-v8-20261128/connection.json` und den separaten
Datenbanknamen `cmj_legal_v8_fixture` auf `localhost:33128` mit geprüftem TLS.
Keine Laufzeitkonfiguration oder echten Produktdaten werden gelesen.

Nachgewiesen mit MySQL 8.0.46, TLS 1.3 und PHP 8.4.22: echte Migrationen und
Transaktionen, v8-Angebot/Reservierung/Checkout/Bestellung, erforderliche
Zustimmung, Mengen- und Hashfehler, Wiederholung ohne Doppelbestellung sowie
Abschluss einer bestehenden v7-Zahlung nach dem Wechsel. Der Stripe-Client
ist injiziert und rein lokal; Bestätigungsereignisse und Bestellungen sind
ausschließlich künstlich. Keine echte Zahlung oder E-Mail wird ausgelöst.

## Spätere Veröffentlichung bleibt getrennt

Dieser lokale Abgleich ändert keine produktive Vertragsregistrierung oder
Runtime. Vor einem später ausdrücklich beauftragten Release die tatsächlich
aktive Paket-/Runtime-Fassung erneut lesen und die v8 als zusätzliche
freigegebene Zeile mit genau diesem Hash registrieren; v7 und ihre bisherigen
Zustimmungen, Bestellungen, Quotes und Zahlungen behalten. Registrierung und
Runtime-Umschaltung nur über den vorhandenen geschützten Betriebsweg und mit
Rollbacknachweis ausführen. Neue Quotes benötigen die v8; bereits gebundene
v7-Vorgänge bleiben an v7 gebunden. Keine erneute Bestandsmigration durchführen.
Ein statischer Website-Deploy allein aktualisiert weder die Vertragsregistrierung
noch die Runtime oder PHP-Fehlermeldung im separaten API-Dienst.

Am 28. November hat der Betreiber nach den lokalen Tests Push und koordinierte
Veröffentlichung ausdrücklich freigegeben, nach erfolgreicher CI. Vor der
Aktivierung den aktuellen Produktionsstand lesend abgleichen und einen engen,
geprüften Rollback für Vertragsregistrierung, Runtime und API-Dateien vorbereiten.
Keine echte Bestellung oder Zahlung als Liveprüfung auslösen.
