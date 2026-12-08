---
status: umgesetzt
datum: 2026-12-08
---

# 0104 — Runde 08.12.: Leiste, „Wie war's?“, Auswahl, Markierung

**Quelle:** Enrico, 08.12.2026 (diktiert): „Wenn man nur ganz leicht hochscrollt (Finger festhalten),
wird die Such- und Filterleiste komplett eingeblendet – man sollte schon stärker nach oben scrollen
müssen“; „Drücke ich bei ‚Wie war's?‘ auf 3 Sterne, geht das Kommentarfenster auf und wieder zu –
Klick auf die Sterne soll den Dialog nicht öffnen“; „Öffne ich aus der Auswahl einen Eintrag und gehe
zurück, flasht die Auswahl kurz auf und geht zu – sie soll einfach offen bleiben, ich will genau da
weitermachen“; „Markiere ich im Eingabefeld des AI Agents Text, sind die Griffe abgeschnitten“.
**Kritischer Pfad:** nein (nur Darstellung und Bedienung, keine Daten).

## Ziel

Die Leiste bleibt weg, bis ich wirklich zurückscrolle; die Sterne bewerten nur; aus der Auswahl
geöffnet und zurück, stehe ich wieder in der Auswahl; die Markierungsgriffe im Eingabefeld sind ganz.

## Nicht-Ziele

- Das 1:1-Mitgehen der Leiste beim Scrollen (Spec 0086/0092) bleibt; nur das Einrasten ändert sich.
- Andere Fenster, die beim Öffnen eines Eintrags schließen, bleiben, wie sie sind.

## Anforderungen

**REQ-001 — Leiste rastet erst nach deutlichem Hochscrollen ein.** Kommt die Leiste beim Hochscrollen
weniger als zur Hälfte heraus, geht sie beim Ruhen wieder unter die Leiste; ab der Hälfte kommt sie
ganz. Nahe am Anfang (wo sie weg eine leere Fläche ließe) kommt sie wie bisher. Gilt für jede Liste
mit Such- und Filterleiste und die Übersicht. Offline: offline vollständig.

- AC-001: Angenommen die Leiste ist weg und ich scrolle nur wenige Punkte zurück · Wenn das Scrollen
  ruht · Dann bleibt sie weg Und ab der halben Höhe kommt sie ganz
- AC-002: Angenommen nahe am Anfang · Wenn ich ein wenig zurückscrolle · Dann kommt sie ganz

**REQ-002 — Sterne in „Wie war's?“ öffnen kein Fenster.** Ein Tipp auf die Sterne bewertet, auch auf
dem Handy und in der Web-App; das Fenster „Sterne und Kommentar“ geht dabei nicht auf, auch nicht
kurz. „Passt so“ und „Nicht gemacht“ ebenso. Der Rest der Karte öffnet es weiter (0098, Nachtrag
07.12.). Offline: wie bisher (Bewerten braucht Netz).

- AC-003: Angenommen eine Karte in „Wie war's?“ · Wenn ich auf den dritten Stern tippe · Dann steht
  „★ 3 für Mario“ Und das Fenster war nie zu sehen
- AC-004: Angenommen eine Karte · Wenn ich „Nicht gemacht“ tippe · Dann geht die Karte Und das Fenster
  war nie zu sehen

**REQ-003 — Auswahl bleibt offen.** Öffnet ein Eintrag aus dem Fenster „Auswahl“ als eigene Seite
(Rezept, Restaurant, Aktivität), bleibt die Auswahl darunter offen; zurück (Knopf „Zurück“ oder
Wischen/Browser) steht sie da, ohne vorher zu- und wieder aufzugehen. Schließen geht wie immer mit ✕.
Zeigt „Erleben“ den Eintrag in der Seite selbst (Schnellansicht), schließt die Auswahl wie bisher.
Offline: offline lesend.

- AC-005: Angenommen die Auswahl ist offen · Wenn ich „Linsensuppe“ öffne und zurückgehe · Dann ist die
  Auswahl offen und blieb es beim Zurück Und nach ✕ ist sie zu

**REQ-004 — Platz für die Markierungsgriffe.** Das Textfeld im Eingabefeld des AI Agents hat innen
oben, unten, links und rechts Platz für die Griffe der iOS-Markierung; außen wird er wieder
abgezogen, Größe und Lage von Text und Knöpfen bleiben gleich. Offline: offline vollständig.

- AC-006: Angenommen das Eingabefeld · Dann hat sein Text innen 6 pt seitlich und 8 pt oben und unten
  mehr Platz Und eine Zeile ist so hoch wie vorher

## Entscheidungen

1. Schwelle „halbe Leistenhöhe am Stück“ (Enrico, 08.12., Option „half“). Umgesetzt in
   `toolbarSnap`: die Richtung des letzten Scrollens entscheidet weiter, nur „hoch“ braucht jetzt die
   halbe Höhe.
2. Ursache REQ-002: In react-native-web löst ein `Pressable` sein `onPress` über das `click`-Ereignis
   aus, das ein Tipp auf die Sterne (eigene Responder-Logik) ebenfalls bis zur Karte schickt. Die
   Sterne behalten es (`stopPropagation`). Von mir entschieden.
3. Ursache REQ-003: Die Auswahl schloss vor dem Öffnen; ihr Schließen lief auf der verdeckten Seite
   nicht zu Ende und zeigte sich beim Zurück kurz. Jetzt bleibt `fenster=auswahl` im Eintrag der
   Seite, und das Fenster (über allem gezeichnet) wartet, solange eine andere Seite obenauf ist
   (`useIsFocused`). Enrico, 08.12.: „einfach geöffnet bleiben“.
4. REQ-004: Im iPhone-Simulator (iOS 27.2, Safari) waren die Griffe nicht abgeschnitten; der Platz
   ist eine Vorsorge, die nichts verschiebt. Bleibt es auf Enricos iPhone, braucht es ein
   Bildschirmfoto.

## Umsetzung

- [x] 1. ui: `toolbarSnap` mit Schwelle; Tests rot zuerst (AC-001, AC-002)
- [x] 2. ui: Sterne behalten den Klick (AC-003, AC-004)
- [x] 3. App: Auswahl bleibt beim Öffnen eines Eintrags offen, wartet ohne Fokus (AC-005)
- [x] 4. ui: Platz für Griffe im Composer; Test rot zuerst (AC-006)
- [x] 5. e2e `rundgang-runde-0812-0104.spec.ts` (AC-003–AC-005), AC-001 in
      `rundgang-uebergaenge-kopf-0092.spec.ts`
- [x] 6. iPhone-Simulator: Markierung im Eingabefeld vorher/nachher → `tmp/ui-verify/0104/`

## Nachweis

- Unit rot zuerst: `header-motion.test.ts` AC-001 rot (Leiste kam ganz), danach 22/22 grün;
  `controls.test.tsx` AC-006 ohne Änderung rot, mit grün.
- e2e rot zuerst: `rundgang-runde-0812-0104` AC-003 rot (Fenster „Wie war's?“ offen nach Tipp auf
  3 Sterne), AC-005 rot (Auswahl ging zu und kam erst wieder); danach grün.
- iPhone-Simulator: Layout des Eingabefelds vorher/nachher gleich, Griffe ganz.

## Nachtrag 08.12.2026 — Auswahl gleitet beim Zurück nicht neu herein

**Quelle:** Enrico, Vorschau 08.12. (Bildschirmvideo): „Bleibt zwar offen, flasht aber kurz zu – für den
Bruchteil einer Sekunde geht der Auswahl-Dialog runter und wieder hoch.“ Befund: Das Fenster wurde
beim Verlassen der Seite entfernt und beim Zurück neu eingeblendet; es glitt dabei von unten herein
(e2e: Oberkante in 12 Frames von 783 auf 624 px).

- AC-005 verschärft: Angenommen die Auswahl ist offen · Wenn ich „Linsensuppe“ öffne und zurückgehe ·
  Dann steht die Auswahl sofort an ihrem Platz, ohne hereinzugleiten
- Entscheidung 3 ergänzt: Das Fenster bleibt die ganze Zeit offen; solange eine andere Seite obenauf
  ist, ist es nur verborgen (`Sheet suspended`, die Ebene wird ausgeblendet, Zustand und Lage
  bleiben) und erscheint beim Zurück ohne Animation.
- Nachweis: `overlay.test.tsx` „spec 0104, AC-005“ ohne Änderung rot, mit grün; e2e
  `rundgang-runde-0812-0104` AC-005 misst die Lage Frame für Frame – vorher rot (12 Lagen), jetzt
  grün (eine Lage).

## Nachtrag 08.12.2026 — Filterwörter unter der Suche auf dem Handy sichtbar

**Quelle:** Enrico, 08.12. (Bildschirmfoto): „Auf dem Handy ist das Such-Filter-Dropdown hinter den
anderen Sachen, bei ‚Schlagwort:‘ sieht man es nicht.“ Ursache: Neben dem Ansichtsschalter steht die
Suche in einer eigenen Zeile ohne Ebene; die Chip-Zeile danach lag über den Vorschlägen. Die
Suchzeile liegt jetzt über der Chip-Zeile (gilt für Rezepte, Restaurants, Aktivitäten).

- AC-007: Angenommen das Handy · Wenn ich in der Suche „sch“ tippe · Dann steht „Schlagwort:“ über der
  Chip-Zeile und lässt sich antippen
- Nachweis: `filter-bar.test.tsx` „Enrico 08.12.“ und e2e `rundgang-runde-0812-0104` „filter words“
  ohne Änderung rot, mit grün.

## Nachtrag 08.12.2026 — Filterwörter lassen sich auf dem Handy scrollen

**Quelle:** Enrico, 08.12.: „Das Dropdown bei ‚Schlagwort‘ ist eigentlich scrollbar, auf dem Handy
scrollt aber die Seite statt der Liste.“ Ursache: Ein Wischen auf der Werkzeugleiste scrollt die Seite
(Spec 0092, REQ-002) – auch in der Vorschlagsliste, die in ihr liegt. Jetzt behält etwas, das in der
Leiste selbst scrollen kann, Finger und Mausrad; an ihren Enden gibt die Liste das Scrollen nicht an
die Seite weiter.

- AC-008: Angenommen das Handy und „schlagwort:“ in der Suche · Wenn ich in der Liste nach oben wische ·
  Dann scrollt die Liste Und die Seite bleibt stehen
- Nachweis: `header-scroll.test.tsx` „Enrico 08.12.“ und e2e `rundgang-runde-0812-0104` „finger
  scrolls“ ohne Änderung rot, mit grün.
