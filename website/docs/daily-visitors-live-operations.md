# Tagesbesucher: laufender IONOS-Betriebsnachweis

Stand: 28. November 2026, 19:05 UTC. **In Bearbeitung, noch nicht live.**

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
| Timeout | 18:02:31 UTC: künstlicher Kindprozess nach 10.075 ms beendet, Exit 124; Fehler vom Alarmdienst angenommen; Originalprogramm danach wiederhergestellt | technischer Timeout bestanden; tatsächlicher Mail-Empfang noch offen |
| Provider-Restore | 13 Tage alte künstliche Kopie zunächst gesperrt, nach Bereinigung Prüfwerte entfernt und Tagesanzahlen erhalten; Restoredateien entfernt | bestanden |
| Echter Wächterlauf | 18:06:53 UTC, Exit 0, 1.418 ms, ohne direkten CLI-Aufruf | bestanden |
| Wächterausfall | Nur neuer Testwächter pausiert; Healthchecks wechselte 18:13 UTC auf DOWN; Email-Integration meldet Delivered; Betreiber bestätigt „Warnmail angekommen“ | Ausfallerkennung und Warnungsempfang bestanden |
| Wiederanlauf | Testwächter wieder aktiviert; echte Läufe 18:18:33 und 18:23:30 UTC, Exit 0, 1.091/1.071 ms; Healthchecks UP; Betreiber bestätigt „Entwarnung angekommen“ | Wiederanlauf und Entwarnungsempfang bestanden |
| Zwei Bereinigungsläufe | Erster automatischer Lauf 18:27:51 UTC, Exit 0, 1.014 ms; zweiter Lauf und Intervall noch offen | teilweise |
| Bereinigungsausfall | Letzte Wartung 18:27:50 UTC, echter Fehler um 18:58:32 und 19:03:35 UTC; begrenzte Wiederholung, 3.365/3.346 ms; künstliche Erfassung gesperrt, Zähler bytegleich | technische Sperre/Alarm bestanden; Wiederanlauf läuft |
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
Produktions-Buildgate bleibt durch `approved_pending_operations` gesperrt.

1. Die bestätigte Warn-/Entwarnungszustellung um echte Cronintervalle,
   längeren Wartungsausfall und Berliner Mitternacht vervollständigen.
2. Eigene Testressourcen kontrolliert bereinigen und Abwesenheit prüfen.
3. Vorbereitete Datenschutzfassung v9 nach Betriebsabnahme aktiv binden und
   ihre Übereinstimmung mit Website, Archiv und neuer Checkout-Zuordnung prüfen;
   alte Archive und Bestell-Snapshots unverändert erhalten.
4. Scheduleränderung über Versionskontrolle und CI absichern. Private
   Produktionswartung samt externem Wächter, Statistikpaket und Website
   rollbackfähig und SHA-gebunden bereitstellen; bestehende Zähler nicht ersetzen.
5. Erst bei vollständig bestandenen Gates Erfassung aktivieren; Einwilligung,
   Ablehnung, Widerruf, Tages-Deduplizierung und Statistikansicht live prüfen.

Kein Produktionsdeployment und keine Besucherzählung wurden durch diesen
Zwischenstand aktiviert. Die leere Nachweisvorlage bleibt unverändert.
