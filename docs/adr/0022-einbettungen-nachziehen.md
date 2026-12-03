---
status: angenommen
datum: 2026-12-03
autor: agent
betrifft:
  [
    0078,
    supabase/migrations/20261203160622_search_embeddings.sql,
    supabase/functions/_shared/embeddings.ts,
  ]
---

# ADR-0022 — Einbettungen nachziehen statt beim Speichern

## Status

`angenommen` (Enrico, 03.12.2026, mit der Freigabe von Spec 0078)

## Kontext

Der AI Agent soll Einträge nach ihrer Bedeutung finden. Dafür braucht jedes Rezept, Restaurant und jede Aktivität einen
Vektor, der zum aktuellen Text passt. Der Text ändert sich auf vielen Wegen: Speichern in der App, Rückgängig, ein
umbenannter Artikel (ändert alle Rezepte mit ihm), das Skript `recipe-crud`, ältere App-Versionen. Enrico will keinen
unsichtbaren Dauerjob, der einen bezahlten Dienst ruft, und Speichern darf nicht auf Azure warten. Enrico und Nadja
öffnen die App oft zur selben Zeit.

## Entscheidung

Wir erneuern veraltete Vektoren nur, wenn jemand sie braucht: beim Start der App, beim Öffnen des Agent, vor einer Suche
und auf Knopfdruck; die Datenbank erkennt Veraltetes am Hash des Textes und reserviert jeden Eintrag für einen Aufruf.

## Betrachtete Optionen

### Option A — Nachziehen mit Reservierung (gewählt)

- **Pro:** Ein einziger Weg für alle Arten von Änderungen, auch für Skripte und alte Apps. Kein Trigger, kein Job, also
  keine Schleife möglich. Speichern bleibt schnell. Ist alles aktuell, geht keine Anfrage an Azure.
- **Contra:** Nach einem großen Import dauert es einmal ein paar Sekunden, bis alles gefunden wird.

### Option B — Beim Speichern einbetten

- **Pro:** Sofort aktuell nach dem Speichern eines Rezepts.
- **Contra:** Erfasst weder Skripte noch umbenannte Artikel noch eine gleich geschlossene App; ein Nachziehen braucht es
  trotzdem. Zwei Wege statt einem.

### Option C — Supabase „Automatic Embeddings“ (Trigger, `pgmq`, `pg_net`, `pg_cron` alle 10 s)

- **Pro:** Native Lösung, immer fast aktuell.
- **Contra:** Genau der Dauerjob, den Enrico nicht will; mehr Infrastruktur und Geheimnisse im Vault; eine Schleife fiele
  erst auf der Rechnung auf.

### Option D — Vektor als Spalte in `recipes`

- **Pro:** Keine zweite Tabelle.
- **Contra:** Jede Einbettung ändert `updated_at`; alle Geräte lüden das Rezept samt Vektor neu.

## Begründung

Ausschlaggebend ist die Zahl der Wege, auf denen sich ein Text ändert. Ein Hash über den in SQL gebauten Text trifft sie
alle und nur sie (nicht Foto, Schritte, Sterne). Der Hash statt `updated_at` ist nötig, weil ein umbenannter Artikel das
Rezept nicht anfasst.

Die Reservierung ist eine Anweisung mit `for update skip locked`, gilt 2 Minuten und ist an Hash und Zeitpunkt gebunden:
Wer zu spät zurückkommt, speichert nichts. Versuche zählen beim Reservieren, so ist auch ein immer wieder abstürzender
Aufruf nach drei Malen zu Ende. Gegen einen längeren Ausfall, der alle Versuche verbraucht, hilft der Knopf: Er beginnt
bewusst von vorn.

## Konsequenzen

**Positiv:** `private.search_embeddings` ist reine Ableitung. Sie darf jederzeit geleert werden und füllt sich für unter
einen Cent je 300 Einträge neu. Ein neues Modell ist eine Konstante (`SEARCH_MODEL`); alte Vektoren gelten dann als
veraltet und werden nie mit neuen verglichen.

**Negativ:** Jede Abfrage des Stands baut die Texte des ganzen Haushalts neu (4 ms bei 313 Einträgen gemessen). Eine Änderung
am Textbau in SQL macht alle Einträge einmal veraltet.

**Folgearbeiten:** Keine.

## Wann diese Entscheidung neu bewertet wird

Wenn ein Haushalt über etwa 10.000 Einträge kommt (Textbau und genaue Suche werden dann spürbar), wenn die Suche in der App
selbst nach Bedeutung gehen soll oder wenn Azure das Modell abschaltet (laut Azure 09.02.2028).
