---
status: umgesetzt
datum: 2026-12-10
---

# 0120 — Vorschau-Fixes: Einkaufen und Sterne

**Quelle:** Enricos Test der Vorschau vom 10.12.2026 (nach Spec 0119). Wörtlich: „nach dem klick
auf ‚ein andern mal‘ geht eintrag smooth raus, aber nach ca 1s knallt alles darunter nochmal so
wenige pixel hoch“ – „wenn ich auf das entfernen symbol gehe, wird sofort entfernt -> sollte
nachgefragt werden weil man aus versehen drauf landen kann. bzw rückgängig machen ginge auch. wäre
sogar besser in diesem fall“ – zu Testpunkt 11 („Sterne setzen, × tippen → ‚Rückgängig‘“): „ich will
kein rückgängig machen dort haben. ich habe ja schon zeit das zu bearbeiten! das abfragen raus!“,
„ich bewerte doch und lösche nichts!“, „ich hatte ja nie was von dem ‚x‘ gesagt, also das
ignorieren!“. **Kritischer Pfad:** nein. REQ-002 nutzt die Laden-Warteschlange nur mit einer schon
vorhandenen Aktion (`notAvailable`); an Warteschlange, Sync und Datenbank ändert sich nichts.

## Ziel

In „Einkaufen“ gleitet eine Zeile, die „ein andermal“ geht, zu und die Zeilen darunter stehen danach
still. Wer aus Versehen auf ⊘ („nicht da“) tippt, holt die Zeile mit „Rückgängig“ an ihren Platz
zurück, auch ohne Netz. Wer Sterne setzt oder ändert, bekommt keine Rückfrage und kein
„Rückgängig“: die Sterne lassen sich am Eintrag jederzeit ändern.

## Nicht-Ziele

- Eine Rückfrage vor ⊘ („nicht da“): „Rückgängig“ ist schneller und für Enrico „sogar besser“.
- _Abgelöst durch Spec 0146, REQ-001 (auch AC-010): das × gibt es nicht mehr._ Das × an den Sternen ändert sich nicht: es löscht Sterne und Kommentar sofort, mit „Bewertung
  gelöscht“ und „Rückgängig“ (Spec 0119, REQ-004).
- Eine Bewegung für die Zeile, die nach ⊘ zu „Woanders kaufen“ wandert (bleibt wie bisher).
- „Rückgängig“ für „Nicht gemacht“ in „Wie war’s?“ bleibt (das löscht den Eintrag aus der Frage).

## Anforderungen

**REQ-001 — „Ein andermal“ endet im fertigen Bild.** Faltet eine Zeile in „Einkaufen“ nach „Ein
andermal einkaufen“ zu, stehen die Zeilen darunter am Ende der Bewegung (200 ms) an ihrem
endgültigen Platz; danach bewegt sich nichts mehr. Dasselbe gilt umgekehrt für „Doch heute
einkaufen“. Offline: offline vollständig (nur Anzeige; „ein andermal“ geht über die
Laden-Warteschlange, Spec 0108).

- AC-001: Angenommen „Vorschau Brot“, „Vorschau Joghurt“ und „Vorschau Milch“ unter „Ohne Bereich“
  · Wenn ich bei „Vorschau Joghurt“ ⋯ › „Ein andermal einkaufen“ wähle · Dann gleitet „Vorschau
  Milch“ hoch Und steht 300 ms nach Beginn der Bewegung 8 pt unter „Vorschau Brot“ Und bewegt sich
  danach nicht mehr
- AC-002: Angenommen „Vorschau Brot“ ist die erste oder „Vorschau Milch“ die letzte Zeile ihres
  Bereichs · Wenn sie „ein andermal“ geht · Dann gilt dasselbe (kein Rest-Abstand)
- AC-003: Angenommen „Vorschau Joghurt“ ist ein andermal · Wenn ich „Doch heute einkaufen“ tippe ·
  Dann gleitet die Zeile mit ihrem Abstand auf, ohne Sprung danach

**REQ-002 — ⊘ „nicht da“ mit „Rückgängig“.** ⊘ wirkt sofort und sagt, wohin die Zeile ging:
„„Vorschau Joghurt“ unter „Woanders kaufen““ mit „Rückgängig“; „Rückgängig“ stellt sie wieder auf
„da“, an ihren Platz im Bereich. Offline: offline vollständig (beides als Aktion der
Laden-Warteschlange; ohne Netz zurückgenommen, gehen beide in Reihenfolge an den Server).

- AC-004: Angenommen „Vorschau Brot“, „Vorschau Joghurt“, „Vorschau Milch“ unter „Ohne Bereich“ ·
  Wenn ich bei „Vorschau Joghurt“ ⊘ tippe · Dann steht sie unter „Woanders kaufen“ Und der Hinweis
  „„Vorschau Joghurt“ unter „Woanders kaufen““ mit „Rückgängig“ erscheint Und beim Server ist sie
  „nicht da“
- AC-005: Angenommen AC-004 · Wenn ich „Rückgängig“ tippe · Dann steht „Vorschau Joghurt“ wieder
  an ihrem Platz im Bereich Und „Woanders kaufen“ ist weg Und beim Server ist sie „da“; auch nach
  dem Neuladen, wenn alle drei im selben Aufruf auf die Liste kamen („Aus Kalender …“)
- AC-006: Angenommen ohne Netz · Wenn ich bei „Vorschau Milch“ ⊘ und „Rückgängig“ tippe und bei
  „Vorschau Brot“ nur ⊘ · Dann steht „Vorschau Milch“ an ihrem Platz · Wenn das Netz zurück ist ·
  Dann ist beim Server „Vorschau Milch“ „da“ und „Vorschau Brot“ „nicht da“

**REQ-003 — Sterne setzen ohne „Rückgängig“.** Setzen oder Ändern der eigenen Sterne zeigt keine
Rückfrage und kein „Rückgängig“; wo die Karte oder das Fenster dabei verschwindet, sagt ein
Hinweis ohne Knopf, was gespeichert ist („★ 4 für Vorschau Mario“). Gilt für die Karte und das
Fenster von „Wie war’s?“ und das Fenster eines Termins einer Serie; Kalendereintrag, „Besuche“ und
Reise zeigten schon nichts. Offline: offline lesend (Bewerten braucht Netz, wie bisher).

- AC-007: Angenommen „Vorschau Mario“ gestern in „Wie war’s?“ · Wenn ich 4 Sterne tippe · Dann
  erscheint nach dem Fenster „★ 4 für Vorschau Mario“ ohne „Rückgängig“
- AC-008: Angenommen „Vorschau Mario“ vorgestern · Wenn ich im Fenster von „Wie war’s?“ 3 Sterne und
  „Vorschau ok“ speichere · Dann „★ 3 für Vorschau Mario“ ohne „Rückgängig“
- AC-009: Angenommen der Termin „Vorschau Tierpark“ einer Serie vor drei Tagen · Wenn ich in seinem
  Fenster 5 Sterne tippe · Dann schließt es mit „★ 5 für Vorschau Tierpark“ ohne „Rückgängig“
- AC-010: Angenommen meine Sterne an „Vorschau Mario“ · Wenn ich im Kalendereintrag × tippe · Dann
  „Bewertung gelöscht“ mit „Rückgängig“ wie bisher

## Entscheidungen

1. **Das „Entfernen-Symbol“ ist ⊘ („nicht da“).** In „Einkaufen“ gibt es kein anderes Symbol, das
   einen Posten wegnimmt (⋯ öffnet ein Menü, „−“ steht nur auf der Einkaufsliste und fragt schon,
   Spec 0036); ⊘ sieht wie „entfernen“ aus und die Zeile verschwindet aus dem Bereich ans Ende. Der
   Hinweis nennt deshalb, wohin sie ging.
2. **„Rückgängig“ ist die Gegen-Aktion in der Laden-Warteschlange**, wie bei „ein andermal“ (Spec
   0102): `setItemNotAvailable(id, false)`. Kein `undoAction`, weil das offline ablehnt. Ist ⊘ noch
   nicht gesendet (ohne Netz), nimmt die Warteschlange den Eintrag wieder heraus (ein Umschalten
   zurück auf den Stand vor dem ersten Eintrag fällt weg, `enqueue`), der Server sieht nichts; ist
   es gesendet, geht „Rückgängig“ als zweiter Eintrag in Reihenfolge hinterher. An der
   Warteschlange ändert sich nichts.
3. **Gleicher Platz:** Posten aus einem Aufruf haben dasselbe `created_at`; bei Gleichstand hing
   ihre Reihenfolge davon ab, in welcher Folge Zwischenspeicher oder volles Laden sie lieferten. So
   stand „Vorschau Eier“ nach ⊘ und „Rückgängig“ nach dem Neuladen am Ende ihres Bereichs
   (Desktop-Test gesehen). `groupItems` ordnet bei Gleichstand nach der id: Posten aus einem Aufruf
   stehen in einer festen, zufälligen Folge, die keine Änderung mehr umwirft; das gilt auch für die
   Einkaufsliste.
4. **Abstand in der Faltung (REQ-001):** Ursache des zweiten Sprungs war der `gap` der Liste: die
   gefaltete Zeile stand noch 200 ms als leere Hülle (`RowTransition`) in der Liste, mit 8 pt
   Abstand; erst beim Entfernen schloss er sich (`LinearTransition`, gut 100 ms). Jede Zeile trägt
   ihren Abstand jetzt selbst (`paddingBottom` in `Unfold`), der Bereich gleicht den letzten mit
   `marginBottom: -8` aus. Sync und Zwischenspeicher waren nicht beteiligt.
5. **Hinweis ohne Knopf statt keinem Hinweis (REQ-003):** Karte und Fenster verschwinden beim
   Bewerten; der Hinweis sagt, was gespeichert ist (Review 03.12., Befund 17). Enrico störte das
   „Rückgängig“ („ich habe ja schon Zeit, das zu bearbeiten“). Ersetzt Spec 0119, Entscheidung 4
   für das Setzen und Ändern; das × bleibt.

## Daten

Keine Änderung an Schema, Sync oder Warteschlange. Geschrieben wird wie bisher `not_available`
über `set_shopping_item_not_available` (zweimal bei „Rückgängig“).

## Umsetzung

- [x] 1. Abstand der Zeilen in ihrer Faltung (AC-001–AC-003)
- [x] 2. ⊘ mit Hinweis und „Rückgängig“ (AC-004–AC-006)
- [x] 3. `groupItems`: Gleichstand nach id (AC-005)
- [x] 4. „Rückgängig“ aus dem Setzen der Sterne (AC-007–AC-010)
- [x] Nachweis: `pnpm format && pnpm check` grün, e2e eigene Konfiguration, Simulator-Video

## Nachweis

- **Rot zuerst, dann grün:**
  - e2e `rundgang-vorschau-0120` (eigene Konfiguration `tmp/0120/pw.config.ts`, Dev-Server Port
    8091, ohne Reset, Haushalt „Vorschau …“, danach gelöscht): gegen den alten Code rot – AC-001 und
    AC-002 „a late second movement of the rows below“ (266 → 258 px ab etwa 400 ms), AC-004/AC-006
    kein Hinweis, AC-007 „Expected: 0, Received: 1“ (Knopf „Rückgängig“ da). Danach 5/5 grün.
  - Core `shopping.test.ts` „spec 0120, AC-005“: rot („eier“ rückt ans Ende), danach 60/60 grün
    (`shopping`, `shopping-mode`). Dass ⊘ und „Rückgängig“ ohne Netz einander aufheben, belegt der
    bestehende Test `store-queue.test.ts` („"nicht da" toggles coalesce like checks“).
- **iPhone-Simulator** (iPhone 18 Pro, Safari, 60 Bilder/s aus `simctl io recordVideo`, Oberkante
  der Karten in Gerätepixeln):
  - Vorher: Zuklappen endet bei 987, dann nach etwa 400 ms ein zweiter Ruck auf 963 (23 px ≈ 8 pt).
  - Nachher: Zuklappen endet nach etwa 180 ms bei 963 und bleibt dort (3 s beobachtet).
  - ⊘ zeigt „„Vorschau Brot“ unter „Woanders kaufen“ · Rückgängig“, hell und dunkel;
    „Rückgängig“ setzt die Zeile an den Anfang zurück. 4 Sterne in „Wie war’s?“: „★ 4 für Vorschau
    Mario“ ohne Knopf.
- **Desktop** (Playwright 1440 × 900, hell und dunkel): Hinweis mit „Rückgängig“, Zeile zurück.
- **Verwandte e2e** grün: `rundgang-einkaufsgang-0108`, `kalender-bewerten-0079`, `besuche-0079`,
  `kommentare-0098`, `uebersicht-serie-wischen-0082`, `reisen-bewerten-0099`, `runde-0812-0104`,
  `runde5-0119` bis auf AC-007 (Notiz einer Serie): 400 der lokalen Datenbank, der die Migration
  `20261210113558_activity_series_notes` fehlt (geteilte Datenbank, nicht von dieser Spec).
  `rundgang-ein-andermal-0102` nicht gelaufen: es beendet den Einkaufsgang des geteilten
  Demo-Haushalts.
