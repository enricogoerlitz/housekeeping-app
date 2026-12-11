---
status: umgesetzt
datum: 2026-12-10
---

# 0116 — Runde 5: Blätter und Dialoge

**Quelle:** UX-Review 4 (`tmp/ux-review-4/REVIEW.md`), Bereich Blätter und Dialoge, von Enrico
freigegeben: V-01, V-16, V-22, V-28, V-31, V-37, unsicher V-43, V-44, V-45; dazu die offenen
Punkte aus Review 3: R-07, R-09, R-14, R-19, R-21, R-22, R-24. **Kritischer Pfad:** nein
(Bewegung und Darstellung; geschrieben wird nur über bestehende Wege).

## Ziel

Auf dem iPhone kommen und gehen Fenster wie ein Blatt: Sie gleiten sichtbar herein, bleiben beim
Schließen in einer Bewegung und lassen das nächste Fenster erst kommen, wenn sie weg sind. Kein
Fenster hängt, kein Geist bleibt stehen, die Seite dahinter springt nicht. Im Tagesfenster und im
Kochmodus steht beim Wischen der Nachbar daneben.

## Nicht-Ziele

- Wie sich ein Fenster beim Kommen der Tastatur verhält (Höhe, Feld über der Tastatur), bleibt bei
  der Tastatur-Runde (V-17). Diese Spec ändert nur, wann und wie das Fenster einfährt.
- Kein gemeinsames Fenster für Serie und Einzeleintrag (V-44, siehe Entscheidung 8 und Spec 0126).
- Am Tablet und Desktop ändert sich nichts; dort gibt es weder Blatt-Einfahrt noch Wischen.

## Anforderungen

**REQ-001 — „Haushalt wechseln“ hängt nicht (V-01).** Nach ✕ und erneutem Öffnen schließt das
Fenster wieder, wenn die Seite es schließt (Haushalt gewählt); auch dann, wenn die Seite dafür
länger braucht als das Hinausgleiten. Offline: offline lesend (Wechseln braucht Netz wie bisher).

- AC-001: Angenommen „Haushalt wechseln“ wurde mit ✕ geschlossen und wieder geöffnet · Wenn die Seite das Fenster schließt · Dann gleitet es hinaus und ist weg, auch wenn die Seite dafür länger braucht als das Hinausgleiten
- AC-002: Angenommen das Fenster wurde mit ✕ geschlossen · Wenn ich es wieder öffne · Dann gleitet es von unterhalb des Bildschirms herein
- AC-003: Angenommen das Fenster gleitet nach ✕ noch hinaus · Wenn ich es wieder öffne · Dann kommt es von dort zurück, wo es gerade ist, und bleibt

**REQ-002 — Schließt die Seite ein Fenster, gleitet es in einem Zug hinaus (R-14, R-19).** Auch
das Hinausgleiten nach dem Schließen durch die Seite läuft auf dem Compositor (Web Animations), wie
nach ✕; mit offener Tastatur fährt es von seinem Platz auf der Tastatur hinab, ohne Satz und ohne
leere Fläche. Offline: offline vollständig.

- AC-004: Angenommen ein Fenster mit offener Tastatur · Wenn die Seite es schließt · Dann gleitet es per Web Animation von seinem Platz auf der Tastatur hinaus Und der Abstand unten bleibt dabei bei der Höhe der Tastatur

**REQ-003 — Nach dem Haushaltswechsel kein Stillstand (R-21).** Die Seite wechselt unter dem noch
hinausgleitenden Fenster sofort zum neuen Haushalt; die Überblendung der alten Seite wartet, bis das
Fenster weg ist. Offline: offline lesend.

- AC-005: Angenommen „Haushalt wechseln“ gleitet nach der Wahl hinaus · Wenn die Seite wechselt · Dann läuft der Wechsel sofort unter der Kopie der alten Seite Und deren Ausblenden beginnt erst, wenn das Fenster weg ist

**REQ-004 — Ein Fenster mit Autofokus kommt mit der Tastatur (R-09).** Das Fenster wartet nicht mehr
auf die Tastatur, es gleitet im Tipp sofort herein. Kommt die Tastatur mit, geht das Hereingleiten
Bild für Bild weiter, je gezeichnetem Bild höchstens 25 ms: Hält iOS das Zeichnen an, während es die
Tastatur bringt, läuft die Bewegung nicht ungesehen ab. Ohne Tastatur läuft es frei auf dem
Compositor, damit es auch gleitet, während die Seite das Fenster aufbaut. Der Code liegt im
gemeinsamen Blatt (`overlay.tsx`), den auch die Tastatur-Runde (V-17) nutzt. Offline: offline
vollständig.

- AC-006: Angenommen Handy · Wenn ein Fenster im selben Tipp öffnet, der die Tastatur anfordert · Dann gleitet es sofort herein und wartet nicht auf die Tastatur
- AC-007: Angenommen das Fenster gleitet mit kommender Tastatur herein · Wenn zwischen zwei gezeichneten Bildern 100 ms vergehen · Dann rückt es nur um 25 ms seiner Bewegung weiter; ohne Tastatur läuft die Animation ungebremst auf dem Compositor

**REQ-005 — Sichtbares Hereingleiten (V-45).** Die Kurve des Hereingleitens ist die eines
iOS-Blatts (`cubic-bezier(0.32, 0.72, 0, 1)`), nicht eine, die im ersten Bild schon 85 % offen ist.
Offline: offline vollständig.

- AC-008: Angenommen Handy · Wenn ein Fenster öffnet · Dann gleitet es mit `cubic-bezier(0.32, 0.72, 0, 1)` herein

**REQ-006 — Weggezogen mit Tastatur geht das Fenster sofort (R-24).** Wer ein Fenster mit offener
Tastatur nach unten zieht, nimmt dem Feld den Cursor; das Fenster bleibt dabei auf seinem Platz über
der Tastatur und fliegt an ihr vorbei hinaus, statt unter sie zu rutschen und ~0,4 s stehen zu
bleiben. Offline: offline vollständig.

- AC-009: Angenommen Kalender › „Hinzufügen“ mit offener Tastatur · Wenn ich das Fenster nach unten wegziehe · Dann geht die Tastatur sofort Und das Fenster bleibt auf seinem Platz und fliegt an der Tastatur vorbei hinaus

**REQ-007 — Eine Rückfrage lässt das Fenster darunter stehen (R-22).** Öffnet über einem Fenster mit
offener Tastatur eine Rückfrage („Entwurf verwerfen?“), behält das Fenster darunter seine Lage, auch
wenn beide gehen. Offline: offline vollständig.

- AC-010: Angenommen „Neues Rezept“ mit offener Tastatur · Wenn „Entwurf verwerfen?“ öffnet und ich „Verwerfen“ wähle · Dann steht das Fenster darunter, bis es mit der Rückfrage geht

**REQ-008 — Zurück aus „Auf die Liste“ ohne Geist (V-22).** Das Fenster des Eintrags kommt erst
zurück, wenn das Bedarfsfenster weg ist. Offline: offline lesend (der Knopf ist offline grau).

- AC-011: Angenommen das Bedarfsfenster aus dem Eintrag · Wenn ich ✕ tippe · Dann erscheint das Fenster des Eintrags frühestens 150 ms später

**REQ-009 — „Auf die Liste“ ist ein Knopf mit Worten (V-43).** Im Fenster eines Rezept-Eintrags
steht „Auf die Liste“ als Knopf mit Symbol und Text wie „Rezept öffnen“ daneben, nicht als runder
Symbol-Knopf. Offline: offline lesend.

- AC-012: Angenommen das Fenster eines Rezept-Eintrags · Dann zeigt der Knopf „Auf die Liste“ diesen Text

**REQ-010 — „Duplizieren“ ohne Geist (V-31).** Das Fenster des Eintrags gleitet erst hinaus, dann
kommt „Hinzufügen“ mit dem Eintrag. Offline: offline lesend.

- AC-013: Angenommen das Fenster eines Eintrags · Wenn ich „Duplizieren“ tippe · Dann erscheint „Hinzufügen“ frühestens 150 ms später

**REQ-011 — Der Auswahl-Knopf verdeckt keine Aktionen (V-28).** Steht der schwebende Knopf über einer
angemeldeten Aktionszeile („Einplanen · Auf die Liste“ von Rezept und Sammlung), tritt er beiseite
(unsichtbar, nimmt keine Tipps); ist die Zeile weggescrollt, ist er wieder da. Ein Knopf, der selbst
in der angemeldeten Leiste steht („Einkaufen“ über „Was fehlt?“, Spec 0119), bleibt. Offline:
offline vollständig.

- AC-016: Angenommen ein Rezept in der Auswahl · Wenn „Einplanen · Auf die Liste“ unter dem schwebenden Knopf steht · Dann ist der Knopf unsichtbar und nimmt keine Tipps
- AC-017: Angenommen der Knopf ist beiseite getreten · Wenn die Zeile weggescrollt ist · Dann ist er wieder da

**REQ-012 — Tagesfenster und Kochmodus wischen wie Seiten (R-07).** Beim Ziehen steht der Nachbartag
bzw. der Nachbarschritt daneben. Nach dem Loslassen gleiten beide zusammen weiter; der Tag wechselt
erst, wenn der Nachbar an seinem Platz steht, und der alte Inhalt kommt nicht zurück. Die
Wochenleiste steht still. Offline: offline vollständig.

- AC-018: Angenommen Tagesfenster am Do 10. Dez. · Wenn ich nach links ziehe · Dann steht Fr 11. Dez. daneben, nicht bedienbar
- AC-019: Angenommen ich lasse nach einem Wisch los · Wenn die Bewegung steht · Dann ist Fr 11. Dez. der Tag Und bis der neue Tag gezeichnet ist, bleibt der Nachbar an seinem Platz
- AC-020: Angenommen ich ziehe den Tag · Dann bewegt sich die Wochenleiste nicht

**REQ-013 — Kommentar löschen ohne Sprung (V-37).** Nach „Löschen“ bleibt der Kommentar stehen,
solange die Rückfrage hinausgleitet; dann faltet er sich zu und „Noch keine Kommentare.“ faltet
sich im selben Zug auf. Die Seite gleitet, statt unter der Rückfrage zu springen. Offline: offline
lesend (Löschen ist offline grau).

- AC-021: Angenommen ein Kommentar faltet sich zu · Dann meldet er sich erst, wenn er weg ist
- AC-022: Angenommen eine Seite steht an ihrem Ende · Wenn sich ein Kommentar zufaltet · Dann wird er zum Messen nie flach gesetzt (Safari würde die Seite sofort nachziehen)
- AC-023: Angenommen der Kommentar „Runde5 Kommentar“ · Wenn ich ihn lösche · Dann steht er nach „Löschen“ noch mindestens 150 ms Und danach steht „Noch keine Kommentare.“

**REQ-014 — „Haushalt wechseln“ nach dem Schließen der Tastatur (V-16).** `nicht nachstellbar`: in
vier Läufen auf dem iPhone Air (Simulator) blieb das Fenster voll; keine Änderung.

**REQ-015 — Serienfenster wie Einzeleintrag (V-44).** `verworfen` für diese Runde, siehe
Entscheidung 8; gebaut in [Spec 0126](../0126-serie-bearbeiten-wie-eintrag/spec.md).

## Entscheidungen

1. Das Hinausgleiten nach dem Schließen durch die Seite nutzt dieselbe Web Animation wie nach ✕
   (`startExit`): beide laufen auf dem Compositor, den iOS weiterzeichnet, während es die Tastatur
   bewegt. Das behebt R-19 und R-14 zusammen.
2. R-09: Das Warten auf die Tastatur (`KEYBOARD_WAIT_MS`) entfällt. Das Fenster kommt mit der
   Tastatur. iOS zeichnet beim Bringen der Tastatur zweimal ~100 ms gar nichts, auch den Compositor
   nicht (gemessen mit Abfragen an einen lokalen Log-Server). Deshalb rückt die Bewegung mit
   kommender Tastatur je Bild höchstens 25 ms vor; die Pausen bleiben, aber die Bewegung läuft nicht
   ungesehen ab. Ohne Tastatur bleibt sie auf dem Compositor (e2e 0090 AC-025 prüft das): dort
   würde das Takten im Hauptthread jedes Stocken beim Aufbau des Fensters sichtbar machen.
   Ersetzt Spec 0044, AC-024 (Fenster wartet auf die Tastatur) und Spec 0091, AC-009.
3. Ein verdecktes Fenster (Rückfrage darüber) behält die Tastaturlage, die es hatte, als es zuletzt
   oben lag (R-22).
4. Beim Wegziehen mit Tastatur hält das Fenster die Tastaturlage fest und gibt den Cursor ab Beginn
   des Ziehens ab (R-24); die Tastatur geht dadurch sofort.
5. Fensterwechsel innerhalb eines Eintrags (V-22, V-31) warten mit `afterSheetLeaves`, bis das alte
   Fenster weg ist. Rund 200 ms steht dazwischen nur die Seite; das ist ruhiger als ein Geist mit
   hartem Schnitt.
6. Der Auswahl-Knopf tritt nur an Zeilen beiseite, die sich mit `useToastAvoid` anmelden (dieselbe
   Anmeldung, die schon Toasts ausweichen lässt); die Anmeldung zog dafür nach `avoided-bands.ts`.
7. R-07: `SwipeArea` bekommt optional `neighbours` (Nachbar zeichnen) und `header` (steht still).
   Ohne `neighbours` bleibt das bisherige Verhalten (Planen-Blatt, KI-Agent).
8. V-44 ist nachgestellt, aber nicht gebaut. Das Einzelfenster speichert live mit „Fertig“ im Kopf,
   „Serie bearbeiten“ hat „Speichern“/„Zurück“ unten, eine andere Reihenfolge der Felder und keine
   Notiz. Ein gemeinsames Fenster ändert, wie eine Serie gespeichert wird, und braucht Enricos
   Entscheidung. Entschieden (Option A: Aussehen wie das Einzelfenster, „Speichern“ bleibt) und
   gebaut in [Spec 0126](../0126-serie-bearbeiten-wie-eintrag/spec.md).

## Daten

Keine Änderung. Gelesen und geschrieben wird über die bestehenden Wege.

## Umsetzung

- [x] 1. V-01: Fenster nach ✕ und erneutem Öffnen geht wieder, wenn die Seite es schließt; Tests rot
      zuerst (AC-001 bis AC-003)
- [x] 2. R-14/R-19: Hinausgleiten durch die Seite per Web Animation (AC-004)
- [x] 3. R-21: `crossfadeScreen` mit Warten auf das Fenster, Haushaltswechsel nutzt es (AC-005)
- [x] 4. R-09/V-45: Einfahren ohne Warten, bildweise, neue Kurve (AC-006 bis AC-008)
- [x] 5. R-24, R-22: Tastaturlage beim Wegziehen und unter einer Rückfrage (AC-009, AC-010)
- [x] 6. V-22, V-31, V-43 im Fenster des Eintrags (AC-011 bis AC-013)
- [x] 7. V-28: Auswahl-Knopf weicht angemeldeten Zeilen aus (AC-016, AC-017)
- [x] 8. R-07: Nachbar beim Wischen in Tagesfenster und Kochmodus (AC-018 bis AC-020)
- [x] 9. V-37: Kommentar bleibt, dann faltet er sich zu; `Unfold` misst ohne flach zu werden
      (AC-021 bis AC-023)
- [x] 10. e2e `rundgang-runde5-blaetter-0116.spec.ts`, rot zuerst (AC-011 bis AC-013, AC-023)
- [x] 11. iPhone-Simulator vorher/nachher als Video; hell und dunkel
- [x] Nachweis: `pnpm format && pnpm check` grün

## Nachweis

- Unit rot zuerst (gegen den Blatt-Code von develop): `overlay-transitions`/`overlay-handy`
  10 Tests rot (AC-001, AC-002, AC-004 ×2, AC-006, AC-007, AC-008 über AC-025 von 0090 mit der neuen
  Kurve); AC-003 war schon grün und bleibt als Schutz. AC-007 ohne Tastatur rot, solange immer
  getaktet wurde. Einzeln rot: AC-005 (`crossfade.test.tsx`),
  AC-009, AC-010, AC-016 (`avoided-bands.test.tsx`), AC-018 bis AC-020 (`swipe-area.test.tsx`),
  AC-021 und AC-022 (`unfold.test.tsx`). Danach alle grün; ui 137 Dateien, 2199 Tests.
- e2e rot zuerst (`rundgang-runde5-blaetter-0116`, Handy 390 × 844, eigener Haushalt „Runde5 …“,
  gegen die App-Dateien von develop): AC-012 rot (Knopf ohne Text), AC-011 rot (Eintrag nach 34 ms
  zurück), AC-013 rot („Hinzufügen“ nach 40 ms), AC-023 rot (Kommentar nach dem Tipp nie mehr zu
  sehen). Danach 4/4 grün. Verwandte e2e einzeln grün: siehe PR. Nicht gelaufen, weil sie ohne
  Reset in den Seed-Haushalt schreiben: `rundgang-kalender-tag`, `rundgang-kalendereintrag-0096`,
  `rundgang-rezepte-kochmodus`.
- iPhone-Simulator (iPhone Air, Safari, Videos in `tmp/0116/vid/`):
  - V-01: ✕, erneut öffnen, Haushalt wählen – Fenster geht, Seite bedienbar.
  - R-21: Stillstand nach der Wahl von ~270 ms auf ~66 ms (`r21-before`/`r21-after`).
  - R-09/V-45: Fenster und Tastatur kommen zusammen (`r09-after`, `r09-final2`); das Einfahren
    selbst fällt mit Tastatur großteils in die Zeichenpause von iOS (1–2 Bilder). Ohne Tastatur
    gleitet es sichtbar über mehrere Bilder, das erste halb offen statt 85 % (`r09-final`).
  - R-14/R-19: ✕ mit Tastatur 3/3 ohne Satz und leere Fläche (`r14-x*`).
  - R-24: Fenster fliegt an der Tastatur vorbei hinaus (`r24-after`).
  - R-22: Fenster unter „Entwurf verwerfen?“ steht still (`r22-after`, `r22-discard`).
  - V-22, V-31: kein Geist mehr (`v22-after`, `v31-after`).
  - V-28: Knopf weg über „Einplanen · Auf die Liste“, wieder da nach dem Scrollen.
  - R-07: vorher rechts leer und der alte Tag kam zurück (`r07-before`), nachher steht Fr 11.
    daneben, die Wochenleiste steht still (`r07-after`); Kochmodus ebenso (`ck-after`).
  - V-37: vorher Sprung unter der Rückfrage (`v37-del`), nachher ruhig, dann gleitet die Seite
    (`v37-after3`).
  - V-16: 4 Läufe ohne Befund.
  - Hell und dunkel geprüft (Fenster des Eintrags mit „Auf die Liste“, Tagesfenster `r07-dark`).
- Nach dem Rebase auf 0117–0119: `rundgang-kopf-listen-0118` AC-008 rot, weil der „Einkaufen“-Knopf
  (0119) in der angemeldeten Leiste „Was fehlt?“ steht und vor sich selbst beiseite trat. Unit-Test
  (`avoided-bands.test.tsx`, Knopf in der eigenen Leiste) rot, dann grün; AC-008 danach grün.
- `pnpm format && pnpm check` grün.
