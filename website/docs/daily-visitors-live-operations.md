# Tagesbesucher: laufender IONOS-Betriebsnachweis

Stand: 28. November 2026, 22:32 UTC. **Tagesbesucherstatistik live seit 22:29:10 UTC (23:29:10 Berlin); echter Mitternachtsnachweis offen.**

## Produktionsbereitstellung aus PR #133

PR #133 wurde nach erfolgreichen Website- und vollständigen PHP-/Paketprüfungen
kontrolliert integriert. Geprüfter und bereitgestellter main-Stand:
`80c3d1066daf6087cb21e18a44abd3890d49186a`.
Die unabhängigen Artikel-/Setänderungen aus PR #132 sind enthalten und unverändert.

- Statistikhosting: [46194587516](https://github.com/Bumpers210/armband-rechner/actions/runs/46194587516),
  alle Prüf-/Installationsschritte erfolgreich; neun erlaubte Hostingdateien,
  keine Übernahme oder Ersetzung vorhandener Statistikdaten.
- Website: [46195678898](https://github.com/Bumpers210/armband-rechner/actions/runs/46195678898),
  Build, manuelle SHA-Prüfung, Deployment, HTTP-Smoke und `mark_verified`
  erfolgreich; verifiziert um 22:19:29 UTC. Beide Deploymentgates danach false.
- Frisches verschlüsseltes Backup vor der Rechtstextbindung:
  `20261128T221506Z-30462b0664d7`. Vorherige Server-/Offsite-Statusprüfung ohne
  Rückstand. Kein neuer Restorelauf als Bestandteil dieses Statistikschritts behauptet.
- Neue Datenschutzfassung `cmj-production-legal-2026-11-28-v9`: kanonischer
  Hash lokal und serverseitig geprüft, Archiv live vorhanden und hashgebunden,
  alle 37 Datenschutzüberschriften/-absätze auf der Live-Seite bestätigt.
  Nur ein neuer freigegebener Eintrag in `legal_bundles`; v8 vollständig erhalten.
  Private Shop-Runtime atomar ausschließlich bei `activeLegalBundleId` geändert;
  alle übrigen Werte identisch, private Rückfallsicherung und Modus 0600 geprüft.
- Privater Wartungsroot `/home/www/carmaja-production-stats-maintenance`,
  CLI-Programme aus demselben SHA, per Hash und PHP 8.4 geprüft. Konfigurationen
  und Laufdaten 0600, Verzeichnisse 0700, keine Secrets in öffentlichen Dateien.
  Schreib-/Lesepfad ist `data/daily-visitors.json`; die neue Statistikdatei war leer.
  `CARMAJA_DAILY_VISITORS_CONFIG` und `CARMAJA_DAILY_VISITORS_FILE` sind in
  der separat gesicherten `.htaccess` gebunden; deren ursprünglicher Inhalt
  blieb vollständig erhalten.
- Eigene IONOS-Jobs `Carmaja-Statistics-Production-Prune` (`*/15`) und
  `Carmaja-Statistics-Production-Observe` (`*/5`) aktiv; fünf vorhandene Jobs
  einschließlich isolierter Mitternachtstests unverändert. Separater externer
  Wächter `Carmaja Statistics Production`, fünf Minuten plus zwei Minuten
  Toleranz, bestehender E-Mail-Kanal aktiv. Nur leere technische Signale.
  Direkte Initialläufe 22:07 UTC zählen nicht als Cronnachweis. Echte Wächterläufe
  22:11:23, 22:16:22 und 22:21:24 UTC, jeweils rund 1,1 Sekunden, Exit 0,
  Alarmsignal angenommen. Erster automatischer Produktions-Prune 22:27:19 UTC,
  1.019 ms, Exit 0. Der verzögerte erste Start ist ausdrücklich protokolliert;
  daraus wird keine punktgenaue Ausführung oder bereits bewiesene produktive
  Viertelstundenstabilität abgeleitet. Die isolierten Viertelstundenläufe sind
  separat unten belegt; der produktive Wächter überwacht das Wartungsalter.
- Browser: Einwilligungsoberfläche und Ablehnungsbestätigung live sichtbar,
  Shop weiter erreichbar. Statistik ohne Anmeldung 401; privater Helper 403;
  Erfassungsendpunkt ohne Zustimmung 204, mit gültigem Consent 200;
  `no-store` und `noindex` bestätigt.
  Geschützte Statistikansicht zeigt Tagesbesucher/Besuchertage getrennt von
  historischen Seitenaufrufen.

### Aktivierung und tatsächlicher Browsernachweis

Erst nach erfolgreichem automatischem Produktions-Prune und mindestens zwei
echten Wächterläufen wurden `enabled` und `privacyApproved` um 22:29:10 UTC
atomar auf true gesetzt. Vorherige private Konfiguration rollbackfähig gesichert,
0600 und frischer Wartungsnachweis geprüft. Website-Buildvariable
`CARMAJA_DAILY_VISITORS_ENABLED=true` bleibt für konsistente spätere Builds
gesetzt. Website-/Statistikhosting-/Testdeploymentgates sind wieder false;
die Publisher- und API-Deploygates wurden nicht verändert.

| Live-Prüfung | Beobachtung |
| --- | --- |
| Ohne Zustimmung / gespeicherte Ablehnung nach Neuladen | Endpunkt 204, keine neue Tageszählung, kein Prüfwert |
| Zustimmung über die echte Oberfläche | Erfolgsmeldung, genau eine Tageszählung und ein Prüfwert |
| Seitenwechsel, Neuladen und zweiter Browser-Tab | Zustimmung erhalten, weiterhin genau eine Zählung |
| Geschützte Statistikansicht | Besuchertage 1; vorhandene Seitenaufrufe getrennt sichtbar |
| Direkter Widerruf und erneutes Laden | Widerruf bestätigt, Ablehnung erhalten, weiterhin nur eine Zählung |
| Fremde Origin / private Verwaltungsseite | 403 / 400, leere Antwort, keine zusätzliche Zählung |
| Serverdatum / Cookieablauf | 28. November; Ablauf 23:00 UTC = tatsächliche nächste Berliner Mitternacht; noch kein Löschbeweis |

Der eigene genehmigte Browser-Smoke-Test hat eine Tageszählung erzeugt. Diese
wird nicht nachträglich aus der aktiven Statistik entfernt. Keine Besucherkennung
wurde ausgegeben oder in Belege übernommen. Ergänzend 22 gezielte Node-
Vertrags-/Datenschutztests ohne Fehler oder Skip und `git diff --check` bestanden.

Der einmalige lokale Bindungshelfer und serverseitige Aktivierungs-Tempdateien
sind entfernt. Private Rückfallsicherungen bleiben absichtlich erhalten.
Der isolierte Test war um 22:22 UTC gesund: künstlicher Prüfwert noch vom
28. November, letzte automatische Bereinigung 22:18:40 UTC; Tagesanzahlen und
Legacy-Kontrollfixture unverändert. Echte Mitternacht und Test-Cleanup bleiben offen.
Der spätere Restnachweis muss den realen Tageswechsel um 23:00 UTC und die
Entfernung alter Prüfwerte bis 23:15 UTC erfassen, ohne Zählrequests oder direkte
Ersatzbereinigung im Test. Bei Fehlschlag Erfassung wieder deaktivieren und
Ursache beheben; Tagesanzahlen und Altstatistik erhalten.

## Neue ausdrückliche Freigabe vor dem Tageswechsel

Die Betreiberseite bestätigte: „Vorzeitige Live-Schaltung freigegeben;
Mitternachtsnachweis bleibt offen.“ Damit entfällt ausschließlich die Wartepflicht
vor der Liveschaltung. Der echte Mitternachtstest wird weder als bestanden
markiert noch durch errechnete oder simulierte Zeitwerte ersetzt. Die isolierten
Testjobs bleiben dafür aktiv; ihr endgültiger Cleanup folgt erst nach dem
Nachweis. Bestehende Statistikdaten und andere Cronjobs bleiben erhalten.

`daily-visitors-policy.json` verwendet `approved` als ausdrücklich erteilte
Veröffentlichungsfreigabe. Das gesonderte Betriebsfeld lautet dagegen
`accepted_with_open_midnight`, mit `midnightProof=not_run`. Es bedeutet gerade
keine vollständige Betriebsabnahme. Der Statistik-Abschluss-PR samt Commit,
Push und Merge nach grüner CI ist freigegeben; die zuvor verlangte Reihenfolge
„erst echter Tageswechsel“ ist durch diese neuere Bestätigung aufgehoben.
Weitere Build-, Datenschutz-, Archiv-, Cron- und Sicherheitsprüfungen bleiben
unverändert erforderlich. Deploy- und Erfassungsschalter bleiben bis zur
kontrollierten Bereitstellung aus.

Bis 21:27 UTC: Bereinigung und Wächter gesund; letzte Bereinigung 21:18:41 UTC,
1.011 ms, letzter Wächter 21:23:32 UTC, 1.074 ms. Künstliche Tagesanzahlen und
Altstatistik unverändert, Prüfwert noch dem 28. November zugeordnet. Ein lokaler
SSH-Überwachungsabruf lief in einen Verbindungstimeout; die anschließende
lesende Prüfung war erfolgreich. Das war kein fehlgeschlagener Cronlauf.

## Bisheriger Nachweis und zeitliche Entwicklung

PR #131 ist inzwischen kontrolliert integriert: `main`
`12e997d6fe2a50723ba64282db6c91b8af365f7e`. PR-CI und beide Merge-Läufe
[Statistik 46179971780](https://github.com/Bumpers210/armband-rechner/actions/runs/46179971780)
und [Website 46179971753](https://github.com/Bumpers210/armband-rechner/actions/runs/46179971753)
sind erfolgreich; sämtliche Deploymentjobs wurden übersprungen. Die vier
Repository-Gates für Website, Statistikhosting, Publisher und Testdeployment
stehen weiterhin auf false. Kein Produktionsdeployment oder Aktivierungsnachweis.

Erneute Betriebsprüfung um 19:23 UTC: Der Bereinigungsjob ist in IONOS aktiv,
privater Befehl und `*/15 * * * *` sind korrekt gespeichert. Seit dem erneuten
Aktivieren/Speichern um 19:04/19:05 ist jedoch weder ein neuer Start noch ein
Abschluss der Bereinigung protokolliert. Letzte Wartung bleibt 18:27:50 UTC.
Der Wächter meldet den Ausfall weiterhin korrekt; zuletzt abgeschlossener
Lauf 19:18:35 UTC, Exit 1, 3.053 ms. Künstliche Tagesanzahlen und Altstatistik
sind unverändert; beide Erfassungsgates bleiben false. Ursache der fehlenden
IONOS-Ausführung nicht abschließend bestimmt. Ein versuchter Austausch nur
dieses Testjobs wurde von der Sicherheitsprüfung vor der Löschung blockiert;
der Dialog wurde abgebrochen, der vorhandene Job blieb zunächst unverändert.
Die anschließende ausdrückliche Betreiberfreigabe erlaubt ausschließlich den
Austausch dieses Testjobs. Der alte Job wurde entfernt (Abwesenheit in der neu
geladenen Liste bestätigt) und bis 19:32 UTC ein neuer aktiver UnixCron mit
identischem Namen, Befehl und `*/15 * * * *` angelegt. Die vier anderen Jobs
blieben unverändert. Die abschließende Serverprüfung zeigte einen erfolgreichen
Bereinigungslauf um 19:28:56 UTC, 1.014 ms, mit frischem Wartungsnachweis. Dieser
Lauf liegt vor der Neuanlage und wird deshalb ausdrücklich NICHT als Nachweis
des Ersatzjobs gewertet. Der verzögerte Wiederanlauf des alten Jobs ist damit
beobachtet, seine Ursache bleibt ungeklärt; echte Intervalle des Ersatzjobs sind
weiter offen. Tagesanzahlen und Altstatistik bleiben unverändert.
Der echte Wächterlauf um 19:33:31 UTC bestätigte den gesunden Zustand in
1.071 ms; Healthchecks zeigte den tatsächlichen Wechsel zurück auf UP.
Für den noch offenen Timeout-Zustellnachweis wurde anschließend ausschließlich
das isolierte Test-Kindprogramm verzögert. Der echte Cronlauf endete
19:38:39 UTC nach 10.258 ms mit Exit 124, einem Versuch und angenommenem
Fehlersignal. Healthchecks wechselte 19:38 UTC auf DOWN; die Email-Integration
meldete Delivered. Das unveränderte Wartungsskript wurde unmittelbar danach
wiederhergestellt und gegen den lokalen SHA-256 geprüft. Der tatsächliche
Empfang dieser Timeout-Warnmail wurde separat erfragt und von der Betreiberseite
mit „Timeout-Warnmail angekommen“ bestätigt. Der nächste echte Wächterlauf
19:43:29 UTC endete mit Exit 0 in 1.070 ms; Healthchecks bestätigte den Wechsel
DOWN auf UP um 19:43 UTC. Kein manueller Aufruf als Wiederanlaufersatz.
Der Ersatz-Bereinigungscron startete erstmals tatsächlich um 19:48:46 UTC und
endete um 19:48:47 UTC erfolgreich in 1.016 ms. Der nächste echte Wächterlauf
19:53:31 UTC war ebenfalls gesund. Die lesende Kontrolle bestätigt unveränderte
künstliche Tagesanzahlen und Altstatistik sowie beide Erfassungsgates auf false.
Der zweite echte Bereinigungslauf endete um 20:03:43 UTC erfolgreich in
1.020 ms. Abstand der beiden Abschlüsse: 896 Sekunden, vier Sekunden
Schedulerabweichung zum vorgesehenen Viertelstundenintervall. Beide liefen
ohne direkten Wartungsaufruf; Kontrollzahlen bleiben unverändert. Die echte
Berliner Mitternacht ist weiterhin offen. Die automatische Erholung nach dem
Timeout und die beiden Ersatzcronläufe ersetzen nicht die Mitternachtsabnahme.

Die Betreiberseite hatte den zusätzlichen Statistik-Abschluss-PR einschließlich
Commit, Push und Merge nach grüner CI zunächst erst nach tatsächlich bestandener
Mitternachtsprüfung freigegeben. Diese damalige Wartebedingung wurde durch die
oben dokumentierte spätere ausdrückliche Freigabe aufgehoben; der Nachweis bleibt offen.

Der Auftrag zur autonomen Statistik-Liveschaltung ersetzt die früheren
Vorbereitungsbeschränkungen ausschließlich für dieses Statistikpaket. Die
Abnahmekriterien bleiben bestehen. Bestehende Statistiken, Shopdaten, Produkte,
Bestände und andere Cronjobs dürfen nicht verändert werden.

Basis: `main` nach PR #129, Commit
`9a5538423f3ef51946d09eda0ef0fedebd1dcb07`. Merge-CI
[46170459210](https://github.com/Bumpers210/armband-rechner/actions/runs/46170459210)
bestanden; sämtliche Deploymentjobs übersprungen. Der zusätzliche private
Scheduler, seine Tests und die Datenschutzbindung sind auf
`codex/statistics-live-operations` vorbereitet; sie sind nicht Bestandteil dieses
main-SHAs. Commit, Push, PR und Merge nach grüner CI wurden ausdrücklich
freigegeben. Das ist keine vorgezogene Aktivierung bei offenen Betriebsnachweisen.

## Privater Betriebsvertrag

- Zwei getrennte IONOS-UnixCronjobs: `prune` mit `*/15 * * * *`, `observe`
  mit `*/5 * * * *`. Beide starten `/usr/bin/php8.4` und die private
  `program/daily-visitors-scheduled.php`, niemals einen HTTP-Endpunkt.
- `config/operations.json` außerhalb aller Webroots, Modus 0600, enthält
  Format `daily-visitors-operations-v1`, Umgebung, geprüften Webroot und die
  private Healthchecks-Pingadresse. Keine Adresse oder Zugangsdaten in Git,
  Befehlsargumenten, Protokollen oder Alarmtexten.
- Ausschließlich leere HTTPS-POSTs zu Healthchecks, Zertifikatsprüfung aktiv,
  keine Weiterleitungen. Nur HTTP 200 mit exakt `OK` bestätigt die Annahme.
  Es werden keine Besucher-, Bestell-, Statistik- oder Diagnosedaten gesendet.
- Der Wächter prüft den tatsächlichen Wartungszustand, nicht nur die eigene
  Erreichbarkeit. Kindprozess maximal zehn Sekunden; einmaliger kurzer Retry
  bei Fehlern, kein Retry nach Timeout; Signalübertragung maximal sechs Sekunden.
  Der Bereinigungsjob sendet selbst kein pauschales Gesundsignal.
- Healthchecks erwartet alle fünf Minuten ein Signal, mit zwei Minuten
  Schonfrist. Der externe Dienst erkennt damit auch den Ausfall des
  IONOS-Wächters. Tatsächliche Schedulerabweichungen sind weiter zu prüfen.
- Private technische Runlogs enthalten Beginn/Ende in UTC, Aktion, Laufzeit,
  Exitcode, Versuche und Annahmestatus; keine Kennungen, Empfänger oder Pfade.

## Bislang beobachtet

Alle folgenden Serverprüfungen betreffen ausschließlich die neu angelegte
künstliche Fixture `daily-visitors-e2e-20261128-8d7c9a21`. Konfigurationen 0600,
beide Erfassungsgates false, keine öffentliche Route und keine Produktions-
konfiguration eingebunden. Kontrollzahlen und künstliche Altstatistik unverändert.

| Nachweis | Beobachtung | Status |
| --- | --- | --- |
| Bereitstellung | Private Dateien hashgleich; PHP 8.4 und curl verfügbar | bestanden |
| Dateisperre | 18:02:17 UTC: begrenzter Fehler, zwei Versuche, 756 ms; freier Folgelauf erfolgreich | bestanden |
| Timeout | Direkter Vorversuch 18:02:31 UTC; echter Cron-Retest 19:38:39 UTC: Exit 124 nach 10.258 ms; Warnmail bestätigt, Original hashgleich wiederhergestellt, automatischer Wiederanlauf 19:43:29 UTC | bestanden |
| Provider-Restore | 13 Tage alte künstliche Kopie zunächst gesperrt, nach Bereinigung Prüfwerte entfernt und Tagesanzahlen erhalten; Restoredateien entfernt | bestanden |
| Echter Wächterlauf | 18:06:53 UTC, Exit 0, 1.418 ms, ohne direkten CLI-Aufruf | bestanden |
| Wächterausfall | Nur neuer Testwächter pausiert; Healthchecks wechselte 18:13 UTC auf DOWN; Email-Integration meldet Delivered; Betreiber bestätigt „Warnmail angekommen“ | Ausfallerkennung und Warnungsempfang bestanden |
| Wiederanlauf | Testwächter wieder aktiviert; echte Läufe 18:18:33 und 18:23:30 UTC, Exit 0, 1.091/1.071 ms; Healthchecks UP; Betreiber bestätigt „Entwarnung angekommen“ | Wiederanlauf und Entwarnungsempfang bestanden |
| Zwei Bereinigungsläufe | Ersatzjob: echte Abschlüsse 19:48:47 und 20:03:43 UTC, Exit 0, 1.016/1.020 ms; Abstand 896 Sekunden, dokumentierte Schedulerabweichung -4 Sekunden | bestanden; weiterer Dauerlauf bis zur Mitternachtsprobe |
| Bereinigungsausfall | Letzte Wartung 18:27:50 UTC, echte Fehler ab 18:58:32 UTC; begrenzte Wiederholung, Erfassung gesperrt, Zähler bytegleich. Automatische Bereinigung 19:28:56 UTC und gesunder Wächter 19:33:31 UTC | technische Sperre, Alarm und automatischer Wiederanlauf bestanden; Schedulerstabilität weiter prüfen |
| Berliner Mitternacht | Erst nach tatsächlichem Tageswechsel am 29. November, spätestens 00:15 Berlin prüfbar; keine Zeitmanipulation | offen |
| Cleanup | Eigene Testjobs und Fixture für noch laufende Nachweise erhalten; endgültige Entfernung erst danach | offen |

Direkte CLI-Läufe gelten ausdrücklich nicht als Cronnachweis. Healthchecks-
Annahme oder der Anbieterstatus Delivered ersetzen keine bestätigte Sichtbarkeit
der Warnung und Entwarnung im vorgesehenen Postfach. Der genaue Empfangszeitpunkt
der bestätigten Warnmail wurde nicht genannt und wird nicht erfunden.

Der Bereinigungsjob war aktiv und mit richtigem privaten Befehl sowie `*/15`
in IONOS gespeichert, hatte bis 18:26 UTC aber noch keinen automatischen Lauf
im Runlog. Der unveränderte Job wurde deshalb einmal erneut gespeichert;
IONOS bestätigte die Speicherung. Kein zusätzlicher Job, kein Shell-crontab
und kein manueller Lauf als Ersatznachweis. Ursache und tatsächliche
Viertelstunden-Ausführung bleiben zu prüfen. Nach dem erneuten Speichern folgte
der erste automatische Bereinigungslauf um 18:27:51 UTC. Das ist kein Beleg für
eine Ausführung exakt an einer kalendarischen Viertelstunde; Intervall und
Mitternachtsfrist werden anhand tatsächlicher Laufzeiten geprüft. Der Wächter
lief nach seiner Wiederaktivierung bereits zweimal mit 297 Sekunden Abstand.
Weitere echte Wächterläufe folgten 18:28:30, 18:33:30, 18:38:33 und 18:43 UTC.
Für den getrennten Bereinigungsausfall wurde ausschließlich der neue Test-
Bereinigungsjob vorübergehend pausiert. Healthchecks meldete 18:58 UTC DOWN,
die Mailintegration Delivered; der zweite Fehlerlauf erzeugte keinen zweiten
Statuswechsel. Nach diesen beiden Beobachtungen wurde der Test-Bereinigungsjob
gegen 19:04 UTC wieder aktiviert und um 19:05 UTC mit unverändertem Befehl und
Intervall gespeichert. Bestehende Backup-, Shop- und Test-Warenkorbjobs bleiben
aktiv und unverändert.

## Lokale Regression

PHP 8.4.22: drei neue PHP-Dateien ohne Syntaxfehler; 16 Scheduler-, 43 Betriebs-,
95 Tagesbesucher- und 93 Berichtsprüfungen sowie bestehende Klickstatistik
bestanden. Fünf POSIX-Betriebsprüfungen unter Windows nicht ausführbar;
Linux-Nachweis des unveränderten Basiscodes in obiger Merge-CI. Der neue
Scheduler bestand auf IONOS 17 Prüfungen einschließlich Modus 0600.

Website-Lint, Node-Regression, Deployment-Shelltests, Testbuild und lokaler
Produktionsbuild mit deaktivierter Zählung samt Exportprüfungen bestanden.
Abschließendes `npm test`: 327 Node-Prüfungen, 325 bestanden, zwei optionale
Apache-Prüfungen lokal übersprungen; keine Fehler. Alle Deployment-Shelltests
bestanden. Diese zwei Prüfungen werden in CI mit Apache erneut ausgeführt.
Git-Sicherheitskonfiguration nur prozesslokal für
diesen verifizierten Worktree; keine Änderung der globalen Git-Konfiguration.
Der zunächst durch fremde Dateieigentümerschaft blockierte lokale Testlauf ist
kein Produktfehler. Der von WSL mangels PHP ausgelassene Klicktest wurde nativ
mit PHP 8.4 erfolgreich nachgeholt.

Die anschließende Legal-Bundle-Verdrahtung verursachte zunächst einen Fehler
der strikten Testexportprüfung: Die zusätzliche dynamische Eigenschaft im
gemeinsamen `siteTarget` verhinderte die Entfernung eines Produktions-
Trackingverweises aus dem Testbundle. Der Schalter wird deshalb ausschließlich
bei der serverseitigen Legal-Auswahl ausgewertet; `siteTarget` ist unverändert.
Erneute vollständige Node-Regression, Lint, Testexport und Produktionsbuild mit
deaktivierter Statistik bestanden. Die Aktivierung mit weiterhin ausstehender
Betriebsfreigabe bricht zusätzlich wie vorgesehen schon vor dem Build ab.

Zusätzlicher Grenztest vor der Mitternachtsprobe: Der bisherige Wächter meldete
Vortagsprüfwerte bereits um 00:00 als Fehler, obwohl die vereinbarte Löschfrist
bis 00:15 läuft. Der Fehler wurde zuerst mit einem fehlschlagenden künstlichen
Test nachgewiesen. Nur Vortagswerte dürfen nun bei frischer Wartung bis
ausschließlich 00:15 verbleiben. Ab 00:15, bei älteren Restorewerten, über 30
Minuten Wartungsalter oder Abbruchresten bleibt der Alarm aktiv. Winter- und
Sommerzeitgrenzen und bytegleiche lesende Prüfung sind abgedeckt.
PHP-Retest: 58 Betriebs-, 95 Tagesbesucher- und 93 Berichtsprüfungen bestanden;
fünf POSIX-Prüfungen bleiben dem neuen Linux-CI-Lauf vorbehalten. Kein Eingriff
in laufende Produktionsdaten oder den produktiven Helper.

PR #131 erhielt während der CI einen echten Integrationskonflikt durch PR #130
auf `main` (`8f55ad9`). Dessen Artikel-/Set-Änderungen und alle freigegebenen
v8-/historischen v7-Texte bleiben vollständig erhalten. Nach fachlicher
Konfliktauflösung: 330 Node-Prüfungen, 328 bestanden, zwei lokale Apache-Skips;
Deployment-Shelltests, Website-Lint, Testbuild und deaktivierter Produktionsbuild
samt Exportprüfung bestanden. Neue Statistik-Datenschutzfassung: v9.

Nach dem Merge wurde eine eng begrenzte Regression im lokalen
`test-cart-legal-transition.mjs` nachgewiesen: Dessen VM-Lader kannte weder die
neue Datenschutzdatei noch den ausdrücklich deaktivierten Statistikschalter.
Nur der Testladeweg wurde ergänzt; ein neuer Node-Test führt ausschließlich
den echten lesenden Lader aus, ohne private Konfiguration, PHP-Kindprozess
oder Datenbankzugriff. Aktueller lokaler Retest: 331 Node-Prüfungen, 329 bestanden,
zwei optionale Apache-Prüfungen lokal übersprungen; sämtliche Deployment-
Shelltests, Testbuild/Export, Lint und `git diff --check` bestanden. Zusätzlich
16 Scheduler-, 58 Betriebs- und 95 Tagesbesucher-PHP-Prüfungen bestanden;
unveränderte POSIX-Prüfungen bleiben dem Linux-CI-Nachweis vorbehalten.
Abschließende Regression nach Übernahme des aktuellen main mit PR #132 und
der ausdrücklichen Ausnahme: 332 Node-Prüfungen, 330 bestanden, zwei optionale
Apache-Skips, keine Fehler. Alle Deployment-Shelltests, Website-Lint, Testbuild
mit Exportprüfung, lokaler Produktionsbuild mit aktiviertem Statistikschalter
und Datenschutz-v9-Archiv sowie `git diff --check` bestanden. Dies sind lokale
Build-/Vertragsnachweise, keine produktive Aktivierung. Die unveränderten
PHP-Suites sind oben separat ausgewiesen. Der korrigierte Testladeweg und
diese Fortschreibung werden im freigegebenen Abschluss-PR gesichert.

## Noch vor Live erforderlich

Die bereits bestätigten Datenschutztexte sind lokal vollständig in der
unveränderlichen Kandidatenfassung `content/daily-visitors-legal-v9.json`
gebunden. Status `approved` bezieht sich auf die bestätigte Textfreigabe,
**nicht auf eine aktivierte Messung oder bestandene Betriebsabnahme**.
AGB, Widerruf und Versand bleiben exakt auf der inzwischen integrierten
Artikel-/Set-Fassung v8 aus PR #130; alte Fassungen bleiben unverändert.
Der ursprüngliche Statistik-v8-Kandidat wurde nie aktiviert und vor dem Merge
durch v9 ersetzt, um keine bereits vergebene Bundle-ID mit anderem Inhalt zu
belegen. Die bestätigten Statistiktexte selbst wurden dabei nicht geändert.
Nur die widersprechende Aussage über ausschließlich notwendige bzw. keine
Analysecookies wird angepasst, danach die freigegebene Statistikrevision exakt
einmal ergänzt. Nur der ausdrücklich gesetzte Statistik-Buildschalter wählt
die neue Fassung und ihr Archiv. Ohne Schalter bleiben aktive Fassung und
Archive unverändert; keine Shop-Runtime oder Datenbank wurde verändert. Das
Produktions-Buildgate verlangt weiterhin die bestätigte Freigabe und die
vollständige Datenschutzbindung. Die oben dokumentierte Ausnahme setzt den
Freigabestatus auf `approved`, aber nicht den offenen Mitternachtsnachweis.

1. Die geprüfte Ausnahme und Testkorrektur über Versionskontrolle und CI absichern.
2. Private
   Produktionswartung samt externem Wächter, Statistikpaket und Website
   rollbackfähig und SHA-gebunden bereitstellen; bestehende Zähler nicht ersetzen.
3. Vorbereitete Datenschutzfassung v9 aktiv binden und ihre Übereinstimmung mit
   Website, Archiv und neuer Checkout-Zuordnung prüfen; alte Archive und
   Bestell-Snapshots unverändert erhalten.
4. Bei allen übrigen bestandenen Gates im Rahmen der ausdrücklichen Ausnahme
   Erfassung aktivieren; Einwilligung,
   Ablehnung, Widerruf, Tages-Deduplizierung und Statistikansicht live prüfen.
5. Den echten Berliner Mitternachtsnachweis separat nachholen, erst anschließend
   eigene Testressourcen kontrolliert bereinigen und deren Abwesenheit prüfen.
   Bei fehlgeschlagener Bereinigung Erfassung ausschalten, Zähler erhalten.

Kein Produktionsdeployment und keine Besucherzählung wurden durch diesen
Zwischenstand aktiviert. Die leere Nachweisvorlage bleibt unverändert.
