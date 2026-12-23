---
status: umgesetzt
datum: 2026-12-23
---

# 0228 — Sport: Warteschlange hält nichts auf

**Quelle:** Nachprüfung zu Spec 0223 (`tmp/sport-3/VORBEREITUNG.md`, „Zuerst“ 1, 2 und 5).
**Kritischer Pfad:** ja: Sync, Offline-Warteschlange, Abmelden.

## Ziel

„Rückgängig“ holt ein gelöschtes Training auch dann zurück, wenn beim Löschen das Netz wackelte. Ein
Training, das gerade nicht zusammengeführt werden kann, hält Einkauf, Packen und andere Trainings
nicht mehr auf. Wer sich abmeldet, hinterlässt auf dem Gerät nichts, auch wenn noch eine Antwort
unterwegs war.

## Nicht-Ziele

- Vorgehende Uhr (Basis passt nicht, es wird einmal mehr zusammengeführt) und „settling nicht
  gespeichert“ (Neuladen zwischen Antwort und Abgleich): bleiben, siehe Entscheidung 8.
- Kein neuer Hinweis und keine neue Anzeige: Ein wartendes Training heißt weiter „Wird gesendet“.
- Keine Änderung an der Datenbank.

## Anforderungen

**REQ-001 — „Rückgängig“ holt das Training zurück, auch wenn die Antwort auf das Löschen verloren
ging.** Offline: offline vollständig.

- AC-001: Angenommen das Löschen kam an, die Antwort nicht · Wenn die Person „Rückgängig“ tippt · Dann
  ist das Training auf dem Server und allen Geräten wieder da Und kein Hinweis erscheint
- AC-002: Angenommen dasselbe, und die App wird vor der Antwort geschlossen · Wenn sie wieder startet ·
  Dann ist das Training wieder da
- AC-003: Angenommen das Löschen kam nicht an und Enrico ändert inzwischen einen Satz · Wenn Nadja
  „Rückgängig“ tippt · Dann bleibt Enricos Satz
- AC-004: Angenommen gelöscht, zurückgeholt, wieder gelöscht und wieder zurückgeholt, ohne eine
  Antwort dazwischen · Wenn gesendet wird · Dann ist das Training da
- AC-005: Angenommen das Löschen wurde nie gesendet und Enrico hat dasselbe Training gelöscht · Wenn
  „Rückgängig“ gesendet wird · Dann bleibt es gelöscht, mit Hinweis (wie bisher)

**REQ-002 — Ein Training, das nicht zusammengeführt werden kann, hält nichts auf.** Offline: offline
vollständig.

- AC-006: Angenommen nur der Abgleich scheitert, und hinter einem Training, das zusammengeführt werden
  muss, warten Einkauf, Packen und ein weiteres Training · Wenn der dritte Abgleich gescheitert ist ·
  Dann kommen die anderen an, auch alles Spätere, Und das Training bleibt „Wird gesendet“
- AC-007: Angenommen der Abgleich geht wieder · Wenn er gelaufen ist · Dann wird das Training von selbst
  zusammengeführt, beide Änderungen stehen auf beiden Geräten Und bis dahin gab es keine Dauerversuche
- AC-008: Angenommen die App wird inzwischen neu geladen · Wenn der Abgleich weiter scheitert und später
  wieder geht · Dann ist nichts verloren, neue Aktionen gehen durch, das Training wird zusammengeführt
- AC-009: Angenommen das zurückgestellte Training wird geändert, gelöscht und zurückgeholt · Wenn
  gesendet wird · Dann gilt die Reihenfolge der Person; das Löschen geht sofort raus
- AC-010: Angenommen der Abgleich scheitert nur zweimal · Wenn gesendet wird · Dann bleibt die
  Reihenfolge wie bisher, das Training zuerst
- AC-011: Angenommen zwei Trainings müssen zusammengeführt werden · Wenn der Abgleich lange scheitert ·
  Dann gibt es keine Schleife Und später werden beide zusammengeführt
- AC-012: Angenommen ein zurückgestelltes Training · Wenn die Person sich abmeldet und eine andere sich
  anmeldet · Dann wird nichts davon gesendet

**REQ-003 — Nach dem Abmelden ändert nichts mehr den Gerätespeicher.** Offline: offline vollständig.

- AC-013: Angenommen ein Training ist unterwegs · Wenn die Person sich abmeldet und die Antwort danach
  kommt · Dann bleibt der Gerätespeicher leer
- AC-014: Angenommen dasselbe, und eine andere Person desselben Haushalts meldet sich sofort an · Wenn
  die Antwort kommt · Dann liegt nur ihr Stand auf dem Gerät, ihre wartende Eingabe bleibt, kein
  Haushalt der ersten Person taucht auf Und deren Training geht nicht unter der neuen Anmeldung raus
- AC-015: Angenommen ein Abgleich ist gerade angekommen · Wenn dabei abgemeldet wird · Dann schreibt er
  nichts mehr
- AC-016: Angenommen das Aufräumen von Bildern oder das Laden beim Start läuft noch · Wenn abgemeldet
  wird · Dann schreibt und löscht es im Speicher der nächsten Person nichts

## Entscheidungen

1. **Das Löschen merkt sich selbst, dass es vielleicht ankam** (`maybeArrived` am wartenden Eintrag,
   gesetzt beim Senden, mit gespeichert). Bisher wusste das nur der Augenblick des Fehlschlags. Ein
   „Rückgängig“ an seiner Stelle bleibt dann `restore`; wird wieder gelöscht, bleibt der Vermerk.
2. Grenze wie bisher: Kam das eigene Löschen nicht an und hat inzwischen jemand anderes gelöscht, holt
   „Rückgängig“ das Training zurück. Das Gerät kann beides nicht unterscheiden.
3. **„Ein paar“ sind drei gescheiterte Abgleiche hintereinander** (über die ganze Warteschlange
   gezählt, etwa 3 s, bei hängendem Server länger). Danach wartet jedes weitere Training nach einem
   einzigen gescheiterten Abgleich, damit mehrere Trainings nicht nacheinander bremsen.
4. **Zurückgestellt heißt übersprungen, nicht verschoben:** Der Eintrag bleibt an seiner Stelle in der
   Warteschlange (je Training einer), neue Änderungen kommen in ihn. Nichts Neues wird gespeichert:
   Nach dem Neuladen wird neu gezählt.
5. **Neuer Versuch, sobald ein Abgleich gelungen ist** (jede Minute, nach jeder gesendeten Aktion, beim
   Zurückkehren in die App), nicht nach Zeit: Ohne Abgleich ist jeder Versuch vergeblich und würde den
   Rest erneut aufhalten.
6. Nur der gescheiterte Abgleich stellt zurück. Ohne Netz oder bei gestörtem Server wartet wie bisher
   die ganze Warteschlange in ihrer Reihenfolge. Das Löschen eines zurückgestellten Trainings braucht
   keinen Abgleich und geht raus.
7. **Eine abgemeldete Engine gleicht nicht mehr ab.** Ursache war: Die späte Antwort löste einen neuen
   Abgleich aus, der die Abmeldung nicht bemerkte und als nächste Person lief. Zusätzlich prüft das
   Schreiben selbst (`persistCache`, Bilder, Laden beim Start).
8. **Bekannte Grenzen, nicht geändert:**
   - Wird die App zwischen der Antwort auf ein Training und dem nächsten Abgleich neu geladen, zeigt sie
     bis zu diesem Abgleich den älteren Stand; ein gerade gelöschtes Training steht so lange wieder da.
     Der Server hat den neuen Stand. Wer aber in dieser Zeit auf dem alten Stand weiterarbeitet, führt
     mit sich selbst zusammen: Ein Satz, den er vorher geändert hatte und jetzt entfernt, kommt zurück;
     ein gelöschtes Training, das er jetzt ändert, bleibt gelöscht, mit Hinweis. Scheitert der Abgleich
     lange, ist diese Zeit entsprechend länger. Abhilfe wäre, die beantworteten Einträge mitzuspeichern.
   - Geht die Uhr eines Geräts vor, wird einmal mehr zusammengeführt. Haben dabei zwei Geräte zufällig
     auf die Millisekunde dieselbe Zeit vergeben, kann ein Satz verloren gehen (1 von 3000 Zufallsfolgen,
     vorher wie nachher). Abhilfe wäre, dass der Server `edited_at` zurückgibt (Migration).
   - Kommt das Netz gleich nach dem Löschen wieder, ersetzt „Alle Änderungen gesendet“ den Hinweis mit
     „Rückgängig“; das war schon vorher so.

## Daten

Kein Schema, keine Migration. Der wartende Lösch-Eintrag auf dem Gerät trägt zusätzlich
`maybeArrived`; ein unlesbarer Wert zählt als nicht gesetzt, ältere App-Versionen überlesen ihn.

## Risiken

| Risiko                                                | Gegenmaßnahme                                                  | Test                                            |
| ----------------------------------------------------- | -------------------------------------------------------------- | ----------------------------------------------- |
| „Rückgängig“ holt zurück, was jemand anderes löschte  | nur wenn das eigene Löschen gesendet wurde                     | `commands-workouts-0228` AC-005, core AC-001    |
| Zurückgestelltes Training geht verloren               | bleibt in der gespeicherten Warteschlange, zählt beim Abmelden | AC-006, AC-008, Zufallsfolgen                   |
| Einträge eines Trainings überholen sich               | weiter ein Eintrag je Training, an seiner Stelle               | AC-009, AC-010                                  |
| Dauerversuche belasten Gerät und Server               | nächster Versuch erst nach einem gelungenen Abgleich           | AC-007, AC-011                                  |
| Daten der abgemeldeten Person bei der nächsten Person | kein Abgleich und kein Schreiben nach dem Abmelden             | AC-012 bis AC-016 (fremde Person direkt danach) |
| Senden unter der Anmeldung der nächsten Person        | Zusammenführen bricht ab, wenn der Abgleich nicht läuft        | AC-012, AC-014                                  |
| Kaputter gespeicherter Vermerk verwirft das Löschen   | nachsichtig gelesen                                            | `offline-queue.test.ts` AC-002                  |

**Sicherheits-Check (`/security-check`, 23.12.2026):** eigener Diff gegen Grundregeln, Sitzung, Speicher
im Browser und Datenschutz geprüft, keine offenen Befunde. Der behobene Fehler aus REQ-003 war selbst
einer: Die Daten der abgemeldeten Person landeten im Speicher der nächsten, und ein Training ging unter
deren Anmeldung raus. Hinweis: Ist beim Abmelden ein „Rückgängig“ mit Bildern der Mitschrift unterwegs,
können die Bilder noch unter der nächsten Anmeldung angehängt werden; der Server prüft die Mitgliedschaft.

## Umsetzung

- [x] 1. Löschen merkt sich das Senden (AC-001 bis AC-005)
- [x] 2. Training zurückstellen (AC-006 bis AC-012)
- [x] 3. Nach dem Abmelden nichts mehr schreiben (AC-013 bis AC-016)
- [x] 4. `sync.md`, `31-sync.md`, ADR-0024 (Fehlerwege)
- [x] Nachweis: `pnpm format:check && pnpm check`, Zufallsfolgen vorher und nachher

## Nachweis

- Rot zuerst: core 3 Tests, Engine 12 von 30; danach alle grün. Die eigene Variante fand
  noch einen Fall (wieder gelöscht, während „Rückgängig“ wartet, nach einem Neuladen): core 1 Test rot, behoben.
- Zufallsfolgen der Nachprüfung, je 3000 (Fehlschläge vorher → nachher):

  | Folge                        | ein Gerät | 2–3 Geräte |
  | ---------------------------- | --------- | ---------- |
  | ohne Löschen                 | 7 → 7     | 1 → 1      |
  | mit Löschen und „Rückgängig“ | 162 → 10  | 0 → 0      |

  Jeder verbliebene Fehlschlag durchgesehen: Neuladen vor dem Abgleich, und einmal zwei gleiche
  Zeiten bei vorgehender Uhr (Entscheidung 8). Eigene Variante mit lange scheiterndem Abgleich und
  Einkauf dazwischen, je 3000: ohne Löschen 21 (ein Gerät) und 1 (2–3 Geräte), mit Löschen 22 und 0; kein Einkauf ging verloren oder wartete dahinter, alle
  Fehlschläge aus derselben Grenze (Neuladen vor dem Abgleich).

- Browser mit zwei Personen (Produktions-Build von `develop` vorher, eigener Stand nachher): „Rückgängig“
  nach verlorener Antwort 0/3 → 2/2; zweites Training hinter einem blockierten 0/1 → 2/2, danach beide
  Änderungen da 2/2; abgemeldet und sofort als andere Person angemeldet 0/1 (Nadjas Daten in Enricos
  Speicher) → 2/2. Nachher am Desktop hell und am Telefon dunkel (Chrome, nicht im iPhone-Simulator).

## Nachtrag 23.12.2026 (Sicherheitsprüfung vor dem Release)

- Nach dem Abmelden sendet die alte Engine auch keine weitere Runde mehr: nicht das erneute Anlegen
  nach „deleted“ (0229, AC-033), nicht das Speichern nach dem Zusammenführen, nicht die Bilder von
  „Rückgängig“.
- Beim Abmelden gehen auch ein laufender Zirkel und die Nutzung der Vorlagen vom Gerät. Noch nicht
  übernommene Zirkel-Vorlagen bleiben am Gerät (Spec 0234, Risiken).
