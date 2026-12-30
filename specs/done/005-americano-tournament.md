# Spec / User Story: 005 — Americano-Turniermodus

- **ID**: `005`
- **Slug**: `americano-tournament`
- **Branch**: `feat/005-americano-tournament`
- **Status**: `done`
- **Ziel-Modell (Builder)**: `flash`
- **Erstellt am**: 2026-12-29

---

## 1. User Story & Ziel

**Als** angemeldeter Spieler
**möchte ich** direkt an der jeweils aktuellen Session ein **Americano-Turnier** mit frei wählbarer Punktzahl (Standard: 24 Punkte) und Rundenanzahl (Standard: 7 Runden bei 8 Spielern) starten, lokal am Gerät Punkte erfassen und am Ende eine Sieger-Tabelle sehen sowie das Ergebnis optional in der Datenbank speichern,
**damit** jeder genau einmal mit jedem zusammenspielt und gespeicherte Turniere sowohl an der Session als auch im eigenen „Turniere“-Archiv abrufbar sind.

### Akzeptanzkriterien (AC)
- [x] **AC 1 — Startpunkt an der aktuellen Session (+ Admin-Planer)**:
  - Auf der Dashboard-Karte der nächsten/aktuellen Session (`isNextSession`) erscheint neben `Court Mixer` für angemeldete Spieler (`guestId`) ab 4 gebuchten Spielern (`filled >= 4`) der Button **„Turnier starten“** (`.btn.btn-sec.btn-sm`, Icon `trophy`).
  - Existiert für diese Session bereits ein lokaler Entwurf in `localStorage`, zeigt der Button **„Turnier fortsetzen (X/Y)“** (`.btn.btn-ok.btn-sm`).
  - Auch im Admin-Sessionplaner (`#view-admin-plan`) kann für nicht abgesagte Sessions mit `filled >= 4` ein Turnier gestartet bzw. fortgesetzt werden.
- [x] **AC 2 — Setup-Konfiguration (Standard: 24 Punkte, 7 Runden bei 8 Spielern)**:
  - Im Setup-Schritt von `#mo-tournament` sind konfigurierbar:
    - **Punkte pro Runde**: Standard `24`, Schnellwahl-Pills `16`, `21`, `24`, `32` + Stepper (`min=4`, `max=99`).
    - **Anzahl Runden**: Auto-Default nach Spieler-/Court-Zahl (`7` bei 8 Spielern / 2 Courts, `3` bei 4, `5` bei 5, `9` bei 9, `11` bei 12, `13` bei 13, `15` bei 16; sonst `N - 1` bei geradem `N`, `N` bei ungeradem `N`), anpassbar per Stepper (`1–30`).
    - **Courts**: Auto-Default `min(activeCourts, floor(N / 4))` mit echten Court-Namen der Session (`getCourtLabel()`), anpassbar per Stepper (`1–maxCourts`).
    - **Teilnehmer**: Alle gebuchten Spieler der Session inkl. Gäste (`pid|g1`, `pid|g2` sauber unterscheidbar) vorausgewählt, einzeln ab-/anwählbar (mind. 4 erforderlich).
- [x] **AC 3 — Mathematisch exakter Americano-Spielplan (keine doppelten Partner)**:
  - Exakte Whist-Turnierpläne (nach Fisher-Yates-Shuffle der Spielerreihenfolge) für `N ∈ {4, 5, 8, 9, 12, 13, 16}` mit passender Court-Zahl: Bei 8 Spielern / 2 Courts / 7 Runden spielt **jeder exakt 1× mit jedem** als Partner und **exakt 2× gegen jeden** als Gegner, 0 doppelte Paarungen, 0 doppelte Matches.
  - Für alle anderen Spieler-/Court-Kombinationen (z. B. 6, 7, 10, 11, 14 oder 8 Spieler auf 1 Court): fairer balancierter Fallback-Algorithmus mit Bank-Rotation (`max(played) - min(played) <= 1`), strikter Vermeidung doppelter Partner-Paarungen und ausbalancierter Court-Verteilung.
- [x] **AC 4 — Lokale Live-Durchführung mit Browser-Auto-Save**:
  - Während des Spielens wird der gesamte Zustand automatisch unter `localStorage['courtle_americano_draft_' + sessId]` gesichert (überlebt Reload & versehentliches Schließen des Modals).
  - Punkteeingabe pro Match mit **Auto-Komplement** (`scoreB = pointsPerRound - scoreA` und umgekehrt), großen Touch-Targets (`>= 44px`), `inputmode="numeric"`, `font-size: max(1rem, 18px)` (kein iOS-Zoom) sowie `+`/`-`-Steppern und Reset-Button.
  - Runden-Navigation über Runden-Pills (`R1..R7`, mit Erledigt-Status) und `Zurück` / `Nächste Runde`-Buttons sowie jederzeit umschaltbarem `Tabelle`-Tab (Live-Rangliste).
  - „Verwerfen“ löscht nach Bestätigung (`showConfirmModal`) den lokalen Entwurf.
- [x] **AC 5 — Sieger-Tabelle & Abschluss**:
  - Nach „Turnier abschließen“ (bei offenen Matches mit Bestätigungsdialog) zeigt die Abschlussansicht ein Top-3-Podium (🥇🥈🥉 mit geteilten Rängen bei Gleichstand), die vollständige Rangliste (`#`, `Spieler`, `Pkt`, `+/-`, `S-U-N`, `Sp`, und `Ø` falls ungleiche Spielanzahl) sowie alle Runden-Ergebnisse.
  - Sortierung: `points DESC`, `diff DESC`, `wins DESC`, `name ASC` (Standard-Wettbewerbsränge `1, 1, 3`).
  - Über „Bearbeiten“ kann vor dem Speichern jederzeit in die Runden zurückgesprungen werden.
- [x] **AC 6 — Optionale Speicherung & Rechte**:
  - **Ohne Speichern beenden** schließt das Turnier (nach Bestätigung) und löscht den lokalen Entwurf, ohne die DB zu berühren.
  - **Ergebnis speichern** sendet `POST /api.php/tournaments` (erlaubt für **alle angemeldeten Spieler** via `require_auth(false)`). Das Backend validiert Payload & Punktesummen und **berechnet die `standings` serverseitig neu**. Nach Erfolg wird der lokale Entwurf entfernt und der State via `loadState()` aktualisiert.
  - **Löschen** (`DELETE /api.php/tournaments/:id`) ist **nur Admins** (`require_auth(true)`) erlaubt.
- [x] **AC 7 — Abrufbarkeit an der Session**:
  - Hat eine Session mindestens ein gespeichertes Turnier, erscheint ein goldener Button **„Turnier-Ergebnis“** / **„Ergebnis“** (`.btn.btn-gld.btn-sm`) auf:
    - der Session-Karte im Dashboard (`#view-sessions`),
    - in „Buchungen“ (`#view-my-history`, kommende und vergangene Sessions),
    - im Admin-Sessionplaner (`#view-admin-plan`).
  - Klick öffnet das Read-Only-Detail-Modal `#mo-tournament-result` (bei mehreren Turnieren derselben Session mit Umschalt-Pills `Turnier #1`, `Turnier #2`, ...; Podium + Tabs `Tabelle` | `Runden`; für Admins zusätzlich `Löschen`-Button).
- [x] **AC 8 — Eigener Menüpunkt „Turniere“ & Archiv**:
  - Desktop-Topbar (`#main-nav`): neuer Button `#nav-tournaments` (Icon `trophy`, neben `Guthaben`), sichtbar für eingeloggte Spieler (`guestId`).
  - Mobile Bottom-Nav (`#bottom-nav`): neuer Button `#bnav-tournaments`, sichtbar für eingeloggte Spieler; `.bnav-btn` flexibel angepasst, sodass auch 6 Admin-Items auf 375px iPhone-Viewports sauber passen.
  - Eigenständige View `<section class="view" id="view-tournaments">` **außerhalb** von `#swipe-wrap` (`SWIPE_VIEWS = ['sessions', 'my-history', 'my-transactions']` bleibt unverändert, damit bestehende iOS-Swipe-Tests nicht brechen!).
  - Zwei Segmented Tabs in `#view-tournaments`: **Ergebnisse** (chronologische Turnier-Karten mit Top-3-Mini-Podium, Meta-Infos, `Details`-Button, Admin-`Löschen`-Icon; plus Hinweis-Banner für ggf. aktive lokale Entwürfe) und **Gesamtrangliste** (aggregierte Spielerstatistik über alle gespeicherten Turniere für registrierte Spieler: Turniere, Siege, Gesamtpunkte, Ø/Spiel, Differenz; semantische Tabelle mit `@container`-Responsive-Darstellung).
- [x] **AC 9 — 6-Sprachen-i18n, Live-Polling & Tests**:
  - Alle UI-Strings über `t()` / `data-i18n` in `de`, `en`, `es`, `it`, `fr`, `pt` in `i18n.js`.
  - `loadState()` & `pollLiveRefresh()` laden `/tournaments` in `S.tournaments` und aktualisieren `#view-tournaments` bei `.active`.
  - `php -l api.php`, `./scripts/sync-build.sh --check`, neue Playwright-Suite `tests/americano-tournament.spec.js` sowie bestehende `tests/ios-pwa.spec.js` & `tests/basic-flows.spec.js` laufen ohne Console-Errors grün.

---

## 2. Betroffene Dateien & Rollen-Guides

Vor der Umsetzung müssen vom Builder folgende Rollen-Dateien gelesen werden:
- [x] `agents/backend.md` (für `api.php`)
- [x] `agents/frontend.md` (für `app.js` / `index.html`)
- [x] `agents/pwa_ux.md` & `agents/styleguide.md` (für `style.css` / UI-Buttons / Modals)
- [x] `agents/testing.md` (immer für Verifikation)

**Zu ändernde Dateien & exakte Ankerpunkte:**
- `api.php`:
  - `db()` (ca. Zeile 148–151): `migrate_v11_tournaments($pdo)` bei `$ver < 11`
  - `handle_system_init()` (ca. Zeile 167): `migrate_v11_tournaments($db)`
  - `init_db()` (ca. Zeile 334, nach `idx_login_sessions_exp`): `CREATE TABLE IF NOT EXISTS tournaments (...)` + Indizes
  - Nach `migrate_v10_session_series_id()` (ca. Zeile 483): `migrate_v11_tournaments(PDO $db)` definieren
  - Router `$roAllowed` (Zeile 1782) & `match(true)` (ca. Zeile 1835): `'tournaments'` erlauben (GET read-only) + `GET /tournaments`, `POST /tournaments`, `DELETE /tournaments/:id`
  - `handle_session_delete()` (ca. Zeile 2591–2593): `UPDATE tournaments SET session_id = NULL WHERE session_id = ?`
  - `handle_export()` (ca. Zeile 3150–3161) & `handle_import()` (ca. Zeile 3163–3273): Tabelle `tournaments` exportieren/importieren
  - Dateiende (nach `handle_session_history_get()`, ca. Zeile 3695): `compute_tournament_standings()`, `handle_tournaments_list()`, `handle_tournament_create()`, `handle_tournament_delete()`
- `i18n.js`:
  - Nach `"nav.transactions"` in allen 6 Sprachen (Zeilen 59, 1000, 1866, 2739, 3612, 4484): `"nav.tournaments"`
  - Nach `"teams.bench"` in allen 6 Sprachen (Zeilen 746, 1633, 2506, 3379, 4250, 5170): alle `tournament.*`-Keys
- `index.html`:
  - `#main-nav` (nach `#nav-my-transactions`, ca. Zeile 88): `#nav-tournaments`
  - Nach `<!-- EXPENSES -->` (ca. Zeile 229, außerhalb von `#swipe-wrap`): `<section class="view" id="view-tournaments">`
  - `#bottom-nav` (nach `#bnav-my-transactions`, ca. Zeile 848): `#bnav-tournaments`
  - Nach `#mo-teams` (ca. Zeile 1396, vor `#mo-leave-confirm`): `#mo-tournament` und `#mo-tournament-result`
- `style.css`:
  - `.bnav-btn` (Zeile 225): mobile Breite/Padding für 6 Buttons
  - Nach `#mo-emoji` (Zeile 1460): `#mo-confirm { z-index: 260; }`
  - Dateiende (nach Zeile 4717): `.sc-tools-row` und alle `.tr-*` Styles
- `app.js`:
  - Initialer State `S` (ca. Zeile 10): `tournaments: [],`
  - `syncGuestIdentity()` (Zeilen 1118–1225): `#nav-tournaments` & `#bnav-tournaments` ein-/ausblenden
  - `renderSessions()` (ca. Zeile 1277): Turnier-IDs & lokalen Draft-Status in `window._lastSessionHash` aufnehmen
  - `buildSessionCard()` (Zeilen 1423–1426 & 1471): `.sc-tools-row` mit `Court Mixer`, `Turnier starten/fortsetzen` & `Turnier-Ergebnis`
  - `renderAll()` (ca. Zeile 1730): `renderTournaments()` aufrufen
  - `renderAdminPlan()` (ca. Zeile 3045–3054): Result- & Start/Resume-Buttons in `.plan-actions-left`
  - `renderMyHistory()` (ca. Zeile 5318–5325): Result-Button in `.bk-head-actions`
  - `showView(name)` (ca. Zeile 6838–6845): `if (name === 'tournaments') renderTournaments();`
  - `loadState()` (ca. Zeile 6998–7037): `/tournaments` laden & `S.tournaments` befüllen
  - `pollLiveRefresh()` (ca. Zeile 7555–7610): `/tournaments` parallel laden, Änderungen erkennen, `S.tournaments` aktualisieren, `#view-tournaments` neu rendern wenn `.active`
  - Nach `shuffleTeams()` (ca. Zeile 7720): komplettes Americano-Turnier-Modul einfügen
- `tests/americano-tournament.spec.js` (neue Playwright-Testdatei)

---

## 3. Konkreter Bauplan (Zero-Ambiguity)

### 3.1 Datenbank & Backend (`api.php`)

#### 1. Tabelle in `init_db(PDO $db)` (ca. Zeile 334, nach `idx_login_sessions_exp`)
```php
    $db->exec("CREATE TABLE IF NOT EXISTS tournaments (
        id TEXT PRIMARY KEY,
        session_id TEXT DEFAULT NULL,
        session_date TEXT NOT NULL,
        session_name TEXT DEFAULT NULL,
        mode TEXT NOT NULL DEFAULT 'americano',
        points_per_round INTEGER NOT NULL DEFAULT 24,
        rounds_count INTEGER NOT NULL DEFAULT 7,
        courts_count INTEGER NOT NULL DEFAULT 2,
        players_json TEXT NOT NULL DEFAULT '[]',
        rounds_json TEXT NOT NULL DEFAULT '[]',
        standings_json TEXT NOT NULL DEFAULT '[]',
        created_by TEXT DEFAULT NULL,
        created_at TEXT NOT NULL
    )");
    $db->exec("CREATE INDEX IF NOT EXISTS idx_tournaments_session ON tournaments(session_id)");
    $db->exec("CREATE INDEX IF NOT EXISTS idx_tournaments_date ON tournaments(session_date)");
```

#### 2. Migration `migrate_v11_tournaments(PDO $db)` (nach `migrate_v10_session_series_id()`, ca. Zeile 483)
```php
function migrate_v11_tournaments(PDO $db): void {
    $db->exec("CREATE TABLE IF NOT EXISTS tournaments (
        id TEXT PRIMARY KEY,
        session_id TEXT DEFAULT NULL,
        session_date TEXT NOT NULL,
        session_name TEXT DEFAULT NULL,
        mode TEXT NOT NULL DEFAULT 'americano',
        points_per_round INTEGER NOT NULL DEFAULT 24,
        rounds_count INTEGER NOT NULL DEFAULT 7,
        courts_count INTEGER NOT NULL DEFAULT 2,
        players_json TEXT NOT NULL DEFAULT '[]',
        rounds_json TEXT NOT NULL DEFAULT '[]',
        standings_json TEXT NOT NULL DEFAULT '[]',
        created_by TEXT DEFAULT NULL,
        created_at TEXT NOT NULL
    )");
    $db->exec("CREATE INDEX IF NOT EXISTS idx_tournaments_session ON tournaments(session_id)");
    $db->exec("CREATE INDEX IF NOT EXISTS idx_tournaments_date ON tournaments(session_date)");
    $db->prepare("INSERT OR REPLACE INTO config (key, value) VALUES ('schema_version', '11')")->execute();
}
```
Registrieren in **beiden** Stellen:
- In `db()` direkt nach `if ($ver < 10) { migrate_v10_session_series_id($pdo); }`:
  ```php
    $ver = (int)$pdo->query("SELECT value FROM config WHERE key='schema_version'")->fetchColumn();
    if ($ver < 11) {
        migrate_v11_tournaments($pdo);
    }
  ```
- In `handle_system_init()` direkt nach `migrate_v10_session_series_id($db);`:
  ```php
    migrate_v11_tournaments($db);
  ```

#### 3. Router (ca. Zeilen 1782 & 1835)
In `$roAllowed` ergänzen:
```php
$roAllowed = ['players', 'transactions', 'expenses', 'sessions', 'series', 'config', 'health', 'tournaments'];
```
In `match(true)` (z. B. nach `series`):
```php
            // ── Tournaments ──
            $resource === 'tournaments' && $method === 'GET' && !$id    => handle_tournaments_list(),
            $resource === 'tournaments' && $method === 'POST' && !$id   => handle_tournament_create(),
            $resource === 'tournaments' && $method === 'DELETE' && $id  => handle_tournament_delete($id),
```

#### 4. Session löschen (`handle_session_delete()`, ca. Zeile 2591)
Direkt **vor** `$db->prepare("DELETE FROM sessions WHERE id=?")->execute([$sessId]);` einfügen (damit Turnier-Ergebnisse beim Löschen einer abgesagten Session erhalten bleiben):
```php
    $db->prepare("UPDATE tournaments SET session_id = NULL WHERE session_id = ?")->execute([$sessId]);
```

#### 5. Export / Import (`handle_export()` ca. Zeile 3150 & `handle_import()` ca. Zeile 3168)
- In `handle_export()` im zurückgegebenen Array ergänzen:
  ```php
        'tournaments'     => $db->query("SELECT * FROM tournaments")->fetchAll(),
  ```
- In `handle_import()`:
  - Im `DELETE`-Block ergänzen: `$db->exec("DELETE FROM tournaments;");` (oder `DELETE FROM tournaments;` in die bestehende Zeile aufnehmen).
  - Nach der `session_history`-Schleife (vor `config`):
  ```php
    foreach (($b['tournaments'] ?? []) as $tr) {
        $db->prepare("INSERT OR IGNORE INTO tournaments (id,session_id,session_date,session_name,mode,points_per_round,rounds_count,courts_count,players_json,rounds_json,standings_json,created_by,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)")
            ->execute([
                $tr['id'] ?? uuid_v4(),
                $tr['session_id'] ?? null,
                $tr['session_date'] ?? date('Y-m-d'),
                $tr['session_name'] ?? null,
                $tr['mode'] ?? 'americano',
                (int)($tr['points_per_round'] ?? 24),
                (int)($tr['rounds_count'] ?? 7),
                (int)($tr['courts_count'] ?? 1),
                $tr['players_json'] ?? '[]',
                $tr['rounds_json'] ?? '[]',
                $tr['standings_json'] ?? '[]',
                $tr['created_by'] ?? null,
                $tr['created_at'] ?? date('c'),
            ]);
    }
  ```

#### 6. Neue Tournament-Handler (am Ende von `api.php` nach `handle_session_history_get()`)
```php
// ── Tournaments (Americano) ──
function compute_tournament_standings(array $players, array $rounds): array {
    $stats = [];
    foreach ($players as $p) {
        $pid = (string)($p['id'] ?? '');
        if ($pid === '') continue;
        $stats[$pid] = [
            'playerId'      => $pid,
            'name'          => (string)($p['name'] ?? '?'),
            'isGuest'       => !empty($p['isGuest']),
            'points'        => 0,
            'pointsAgainst' => 0,
            'diff'          => 0,
            'played'        => 0,
            'wins'          => 0,
            'draws'         => 0,
            'losses'        => 0,
            'avg'           => 0.0,
        ];
    }

    foreach ($rounds as $rd) {
        $matches = $rd['matches'] ?? [];
        if (!is_array($matches)) continue;
        foreach ($matches as $m) {
            if (!is_array($m)) continue;
            $scoreA = $m['scoreA'] ?? null;
            $scoreB = $m['scoreB'] ?? null;
            if ($scoreA === null || $scoreB === null) continue;
            $sA = (int)$scoreA;
            $sB = (int)$scoreB;
            $teamA = is_array($m['teamA'] ?? null) ? $m['teamA'] : [];
            $teamB = is_array($m['teamB'] ?? null) ? $m['teamB'] : [];

            foreach ($teamA as $pid) {
                $k = (string)$pid;
                if (!isset($stats[$k])) continue;
                $stats[$k]['points'] += $sA;
                $stats[$k]['pointsAgainst'] += $sB;
                $stats[$k]['played'] += 1;
                if ($sA > $sB) $stats[$k]['wins'] += 1;
                elseif ($sA < $sB) $stats[$k]['losses'] += 1;
                else $stats[$k]['draws'] += 1;
            }
            foreach ($teamB as $pid) {
                $k = (string)$pid;
                if (!isset($stats[$k])) continue;
                $stats[$k]['points'] += $sB;
                $stats[$k]['pointsAgainst'] += $sA;
                $stats[$k]['played'] += 1;
                if ($sB > $sA) $stats[$k]['wins'] += 1;
                elseif ($sB < $sA) $stats[$k]['losses'] += 1;
                else $stats[$k]['draws'] += 1;
            }
        }
    }

    $list = array_values($stats);
    foreach ($list as &$row) {
        $row['diff'] = $row['points'] - $row['pointsAgainst'];
        $row['avg'] = $row['played'] > 0 ? round($row['points'] / $row['played'], 2) : 0.0;
    }
    unset($row);

    usort($list, function(array $a, array $b): int {
        if ($b['points'] !== $a['points']) return $b['points'] <=> $a['points'];
        if ($b['diff'] !== $a['diff']) return $b['diff'] <=> $a['diff'];
        if ($b['wins'] !== $a['wins']) return $b['wins'] <=> $a['wins'];
        return strcasecmp($a['name'], $b['name']);
    });

    $rank = 0;
    $prev = null;
    foreach ($list as $idx => &$row) {
        $sig = [$row['points'], $row['diff'], $row['wins']];
        if ($prev !== $sig) {
            $rank = $idx + 1;
            $prev = $sig;
        }
        $row['rank'] = $rank;
    }
    unset($row);

    return $list;
}

function format_tournament_row(array $r): array {
    return [
        'id'             => $r['id'],
        'sessionId'      => $r['session_id'] ?? null,
        'sessionDate'    => $r['session_date'],
        'sessionName'    => $r['session_name'] ?? null,
        'mode'           => $r['mode'] ?? 'americano',
        'pointsPerRound' => (int)$r['points_per_round'],
        'roundsCount'    => (int)$r['rounds_count'],
        'courtsCount'    => (int)$r['courts_count'],
        'players'        => json_decode($r['players_json'] ?? '[]', true) ?: [],
        'rounds'         => json_decode($r['rounds_json'] ?? '[]', true) ?: [],
        'standings'      => json_decode($r['standings_json'] ?? '[]', true) ?: [],
        'createdBy'      => $r['created_by'] ?? null,
        'createdByName'  => $r['created_by_name'] ?? null,
        'createdAt'      => $r['created_at'],
    ];
}

function handle_tournaments_list(): void {
    $db = db();
    $totalPrivacy = $db->query("SELECT value FROM config WHERE key='total_privacy_mode'")->fetchColumn() === '1';
    $privacyMode  = $db->query("SELECT value FROM config WHERE key='privacy_mode'")->fetchColumn() === '1';
    if (($totalPrivacy || $privacyMode) && !token_valid()) {
        json_out([]);
    }

    $sessionId = trim((string)($_GET['session_id'] ?? ''));
    if ($sessionId !== '') {
        $stmt = $db->prepare("
            SELECT t.*, p.name AS created_by_name
            FROM tournaments t
            LEFT JOIN players p ON t.created_by = p.id
            WHERE t.session_id = ?
            ORDER BY t.session_date DESC, t.created_at DESC
        ");
        $stmt->execute([$sessionId]);
    } else {
        $stmt = $db->query("
            SELECT t.*, p.name AS created_by_name
            FROM tournaments t
            LEFT JOIN players p ON t.created_by = p.id
            ORDER BY t.session_date DESC, t.created_at DESC
        ");
    }

    $out = [];
    foreach ($stmt->fetchAll() as $row) {
        $out[] = format_tournament_row($row);
    }
    json_out($out);
}

function handle_tournament_create(): void {
    require_auth(false); // Alle angemeldeten Spieler & Admins dürfen speichern
    $db = db();
    $b = body();

    $mode = (string)($b['mode'] ?? 'americano');
    if ($mode !== 'americano') err('Unsupported tournament mode.', 400);

    $pointsPerRound = filter_var($b['pointsPerRound'] ?? null, FILTER_VALIDATE_INT);
    if ($pointsPerRound === false || $pointsPerRound < 4 || $pointsPerRound > 99) {
        err('pointsPerRound must be an integer between 4 and 99.', 400);
    }

    $players = $b['players'] ?? null;
    if (!is_array($players) || count($players) < 4) {
        err('At least 4 players are required.', 400);
    }
    $cleanPlayers = [];
    $seenPlayerIds = [];
    foreach ($players as $p) {
        if (!is_array($p)) err('Invalid player entry.', 400);
        $pid = trim((string)($p['id'] ?? ''));
        $pname = trim((string)($p['name'] ?? ''));
        if ($pid === '' || $pname === '' || isset($seenPlayerIds[$pid])) {
            err('Invalid or duplicate player entry.', 400);
        }
        $seenPlayerIds[$pid] = true;
        $cleanPlayers[] = [
            'id'      => $pid,
            'name'    => mb_substr($pname, 0, 80),
            'isGuest' => !empty($p['isGuest']) || str_contains($pid, '|'),
        ];
    }

    $rounds = $b['rounds'] ?? null;
    if (!is_array($rounds) || count($rounds) < 1) {
        err('At least one round is required.', 400);
    }

    $cleanRounds = [];
    $scoredMatches = 0;
    foreach ($rounds as $rIdx => $rd) {
        if (!is_array($rd) || !is_array($rd['matches'] ?? null)) {
            err('Invalid round structure.', 400);
        }
        $cleanMatches = [];
        foreach ($rd['matches'] as $m) {
            if (!is_array($m)) err('Invalid match structure.', 400);
            $teamA = $m['teamA'] ?? null;
            $teamB = $m['teamB'] ?? null;
            if (!is_array($teamA) || count($teamA) !== 2 || !is_array($teamB) || count($teamB) !== 2) {
                err('Each match must have 2 players in teamA and teamB.', 400);
            }
            $cA = [trim((string)$teamA[0]), trim((string)$teamA[1])];
            $cB = [trim((string)$teamB[0]), trim((string)$teamB[1])];
            foreach (array_merge($cA, $cB) as $mpid) {
                if (!isset($seenPlayerIds[$mpid])) err('Match references unknown player.', 400);
            }

            $rawSA = $m['scoreA'] ?? null;
            $rawSB = $m['scoreB'] ?? null;
            $scoreA = null;
            $scoreB = null;
            if ($rawSA !== null || $rawSB !== null) {
                $vA = filter_var($rawSA, FILTER_VALIDATE_INT);
                $vB = filter_var($rawSB, FILTER_VALIDATE_INT);
                if ($vA === false || $vB === false || $vA < 0 || $vB < 0 || ($vA + $vB) !== $pointsPerRound) {
                    err('Match scores must be non-negative integers summing to pointsPerRound.', 400);
                }
                $scoreA = $vA;
                $scoreB = $vB;
                $scoredMatches++;
            }

            $cleanMatches[] = [
                'courtIndex' => (int)($m['courtIndex'] ?? 0),
                'courtName'  => mb_substr(trim((string)($m['courtName'] ?? '')), 0, 60) ?: ('Court ' . ((int)($m['courtIndex'] ?? 0) + 1)),
                'teamA'      => $cA,
                'teamB'      => $cB,
                'scoreA'     => $scoreA,
                'scoreB'     => $scoreB,
            ];
        }
        $cleanBench = [];
        if (is_array($rd['bench'] ?? null)) {
            foreach ($rd['bench'] as $bp) {
                $bpid = trim((string)$bp);
                if ($bpid !== '' && isset($seenPlayerIds[$bpid])) $cleanBench[] = $bpid;
            }
        }
        $cleanRounds[] = [
            'round'   => (int)($rd['round'] ?? ($rIdx + 1)),
            'matches' => $cleanMatches,
            'bench'   => $cleanBench,
        ];
    }

    if ($scoredMatches < 1) {
        err('At least one completed match is required.', 400);
    }

    $sessionId = isset($b['sessionId']) && trim((string)$b['sessionId']) !== '' ? trim((string)$b['sessionId']) : null;
    $sessionDate = trim((string)($b['sessionDate'] ?? ''));
    $sessionName = isset($b['sessionName']) && trim((string)$b['sessionName']) !== '' ? mb_substr(trim((string)$b['sessionName']), 0, 120) : null;

    if ($sessionId !== null) {
        $sessRow = get_session_row($db, $sessionId);
        if ($sessRow) {
            $sessionId = $sessRow['id'];
            $sessionDate = $sessRow['date'];
            if ($sessionName === null && !empty($sessRow['name'])) {
                $sessionName = (string)$sessRow['name'];
            }
        }
    }
    if (!preg_match('/^\d{4}-\d{2}-\d{2}$/', $sessionDate)) {
        $sessionDate = date('Y-m-d');
    }

    $roundsCount = count($cleanRounds);
    $courtsCount = max(1, (int)($b['courtsCount'] ?? count($cleanRounds[0]['matches'] ?? [1])));
    $standings = compute_tournament_standings($cleanPlayers, $cleanRounds);

    $id = uuid_v4();
    $createdBy = get_performer_id();
    if ($createdBy === 'unknown') $createdBy = null;
    $createdAt = date('c');

    $db->prepare("INSERT INTO tournaments (id, session_id, session_date, session_name, mode, points_per_round, rounds_count, courts_count, players_json, rounds_json, standings_json, created_by, created_at)
                  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
       ->execute([
           $id,
           $sessionId,
           $sessionDate,
           $sessionName,
           $mode,
           $pointsPerRound,
           $roundsCount,
           $courtsCount,
           json_encode($cleanPlayers, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES),
           json_encode($cleanRounds, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES),
           json_encode($standings, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES),
           $createdBy,
           $createdAt,
       ]);

    $fetch = $db->prepare("
        SELECT t.*, p.name AS created_by_name
        FROM tournaments t
        LEFT JOIN players p ON t.created_by = p.id
        WHERE t.id = ?
    ");
    $fetch->execute([$id]);
    json_out(format_tournament_row($fetch->fetch()), 201);
}

function handle_tournament_delete(string $id): void {
    require_auth(true); // Nur Admins dürfen gespeicherte Turniere löschen
    $db = db();
    $stmt = $db->prepare("DELETE FROM tournaments WHERE id = ?");
    $stmt->execute([$id]);
    if ($stmt->rowCount() === 0) err('Tournament not found.', 404);
    json_out(['ok' => true]);
}
```

---

### 3.2 Lokalisierung (`i18n.js`)

Alle neuen Strings **müssen** in allen 6 Sprachen (`de`, `en`, `es`, `it`, `fr`, `pt`) exakt mit diesen Keys eingetragen werden.

#### A) Nach `"nav.transactions"` (Zeilen 59, 1000, 1866, 2739, 3612, 4484):
- `de`: `"nav.tournaments": "Turniere",`
- `en`: `"nav.tournaments": "Tournaments",`
- `es`: `"nav.tournaments": "Torneos",`
- `it`: `"nav.tournaments": "Tornei",`
- `fr`: `"nav.tournaments": "Tournois",`
- `pt`: `"nav.tournaments": "Torneios",`

#### B) Nach `"teams.bench"` (Zeilen 746, 1633, 2506, 3379, 4250, 5170):

**`de` (Deutsch):**
```javascript
      // ── Americano Tournament
      "tournament.start_btn": "Turnier starten",
      "tournament.resume_btn": "Turnier fortsetzen ({done}/{total})",
      "tournament.view_result_btn": "Turnier-Ergebnis",
      "tournament.result_short": "Ergebnis",
      "tournament.modal_title": "Americano-Turnier",
      "tournament.setup_subtitle": "Jeder spielt mit wechselnden Partnern. Wähle Punktzahl, Runden und Teilnehmer.",
      "tournament.points_label": "Punkte pro Runde",
      "tournament.points_hint": "Summe beider Teams pro Match (Standard: 24).",
      "tournament.rounds_label": "Anzahl Runden",
      "tournament.courts_label": "Anzahl Courts",
      "tournament.players_label": "Teilnehmer",
      "tournament.players_selected": "{count} ausgewählt",
      "tournament.min_players_err": "Mindestens 4 Spieler auswählen.",
      "tournament.perfect_whist_hint": "Perfekter Plan: Jeder spielt exakt 1× mit jedem und 2× gegen jeden.",
      "tournament.balanced_hint": "Fairer Plan: Keine doppelten Partner-Paarungen und gleichmäßige Spielzeit.",
      "tournament.multi_cycle_hint": "Mehrere Runden-Zyklen: Die Paarungen rotieren fair ohne direkte Wiederholung.",
      "tournament.start_action": "Turnier starten",
      "tournament.tab_rounds": "Runden",
      "tournament.tab_standings": "Tabelle",
      "tournament.round_label": "Runde {n}",
      "tournament.round_short": "R{n}",
      "tournament.scored_progress": "{done}/{total} Matches",
      "tournament.open_badge": "Offen",
      "tournament.sum_hint": "Summe: {points}",
      "tournament.reset_score": "Ergebnis zurücksetzen",
      "tournament.prev_round": "Zurück",
      "tournament.next_round": "Nächste Runde",
      "tournament.finish_btn": "Turnier abschließen",
      "tournament.discard_btn": "Verwerfen",
      "tournament.discard_title": "Turnier verwerfen?",
      "tournament.discard_desc": "Der aktuelle lokale Spielstand wird gelöscht und nicht gespeichert.",
      "tournament.finish_early_title": "Offene Matches vorhanden",
      "tournament.finish_early_desc": "{open} Match(es) haben noch kein Ergebnis. Trotzdem die Sieger-Tabelle anzeigen?",
      "tournament.finish_anyway": "Trotzdem abschließen",
      "tournament.summary_title": "Sieger-Tabelle",
      "tournament.local_notice": "Noch nicht gespeichert — du kannst das Ergebnis jetzt optional speichern oder ohne Speichern beenden.",
      "tournament.edit_scores_btn": "Bearbeiten",
      "tournament.close_without_save": "Ohne Speichern beenden",
      "tournament.close_without_save_title": "Ohne Speichern beenden?",
      "tournament.close_without_save_desc": "Das Ergebnis wird nicht in der Datenbank gespeichert und der lokale Entwurf entfernt.",
      "tournament.save_result_btn": "Ergebnis speichern",
      "tournament.saved_badge": "Gespeichert",
      "tournament.saved_toast": "Turnier-Ergebnis gespeichert.",
      "tournament.save_failed": "Turnier konnte nicht gespeichert werden.",
      "tournament.open_archive_btn": "Im Turnier-Archiv öffnen",
      "tournament.col_rank": "#",
      "tournament.col_player": "Spieler",
      "tournament.col_points": "Pkt",
      "tournament.col_diff": "+/-",
      "tournament.col_wdl": "S-U-N",
      "tournament.col_played": "Sp",
      "tournament.col_avg": "Ø",
      "tournament.col_tournaments": "Turniere",
      "tournament.col_wins": "Siege",
      "tournament.result_title": "Turnier-Ergebnis",
      "tournament.saved_by": "Gespeichert von {name}",
      "tournament.delete_title": "Turnier löschen?",
      "tournament.delete_desc": "Dieses gespeicherte Turnier-Ergebnis wird dauerhaft entfernt.",
      "tournament.deleted_toast": "Turnier gelöscht.",
      "tournament.archive_title": "Turniere",
      "tournament.archive_subtitle": "Gespeicherte Americano-Turniere und Gesamtrangliste.",
      "tournament.archive_tab_results": "Ergebnisse",
      "tournament.archive_tab_overall": "Gesamtrangliste",
      "tournament.archive_empty_title": "Noch keine gespeicherten Turniere",
      "tournament.archive_empty_desc": "Starte ein Americano-Turnier direkt an der aktuellen Session und speichere am Ende das Ergebnis.",
      "tournament.go_to_sessions": "Zu den Sessions",
      "tournament.active_draft_title": "Laufendes Turnier auf diesem Gerät",
      "tournament.details_btn": "Details",
      "tournament.meta_summary": "{points} Pkt · {rounds} Runden · {players} Spieler",
      "tournament.tournament_number": "Turnier #{n}",
```

**`en` (English):**
```javascript
      // ── Americano Tournament
      "tournament.start_btn": "Start tournament",
      "tournament.resume_btn": "Resume tournament ({done}/{total})",
      "tournament.view_result_btn": "Tournament result",
      "tournament.result_short": "Result",
      "tournament.modal_title": "Americano Tournament",
      "tournament.setup_subtitle": "Everyone plays with rotating partners. Choose points, rounds and players.",
      "tournament.points_label": "Points per round",
      "tournament.points_hint": "Combined score per match (default: 24).",
      "tournament.rounds_label": "Number of rounds",
      "tournament.courts_label": "Number of courts",
      "tournament.players_label": "Players",
      "tournament.players_selected": "{count} selected",
      "tournament.min_players_err": "Select at least 4 players.",
      "tournament.perfect_whist_hint": "Perfect schedule: Everyone partners once and faces each other twice.",
      "tournament.balanced_hint": "Fair schedule: No duplicate partnerships and balanced playing time.",
      "tournament.multi_cycle_hint": "Multiple cycles: Pairings rotate fairly without immediate repeats.",
      "tournament.start_action": "Start tournament",
      "tournament.tab_rounds": "Rounds",
      "tournament.tab_standings": "Standings",
      "tournament.round_label": "Round {n}",
      "tournament.round_short": "R{n}",
      "tournament.scored_progress": "{done}/{total} matches",
      "tournament.open_badge": "Open",
      "tournament.sum_hint": "Total: {points}",
      "tournament.reset_score": "Reset score",
      "tournament.prev_round": "Back",
      "tournament.next_round": "Next round",
      "tournament.finish_btn": "Finish tournament",
      "tournament.discard_btn": "Discard",
      "tournament.discard_title": "Discard tournament?",
      "tournament.discard_desc": "The current local progress will be deleted and not saved.",
      "tournament.finish_early_title": "Unscored matches remaining",
      "tournament.finish_early_desc": "{open} match(es) have no score yet. Show the final standings anyway?",
      "tournament.finish_anyway": "Finish anyway",
      "tournament.summary_title": "Final Standings",
      "tournament.local_notice": "Not saved yet — you can optionally save the result now or close without saving.",
      "tournament.edit_scores_btn": "Edit",
      "tournament.close_without_save": "Close without saving",
      "tournament.close_without_save_title": "Close without saving?",
      "tournament.close_without_save_desc": "The result will not be stored in the database and the local draft will be removed.",
      "tournament.save_result_btn": "Save result",
      "tournament.saved_badge": "Saved",
      "tournament.saved_toast": "Tournament result saved.",
      "tournament.save_failed": "Could not save tournament.",
      "tournament.open_archive_btn": "Open tournament archive",
      "tournament.col_rank": "#",
      "tournament.col_player": "Player",
      "tournament.col_points": "Pts",
      "tournament.col_diff": "+/-",
      "tournament.col_wdl": "W-D-L",
      "tournament.col_played": "MP",
      "tournament.col_avg": "Avg",
      "tournament.col_tournaments": "Tourneys",
      "tournament.col_wins": "Wins",
      "tournament.result_title": "Tournament Result",
      "tournament.saved_by": "Saved by {name}",
      "tournament.delete_title": "Delete tournament?",
      "tournament.delete_desc": "This saved tournament result will be permanently deleted.",
      "tournament.deleted_toast": "Tournament deleted.",
      "tournament.archive_title": "Tournaments",
      "tournament.archive_subtitle": "Saved Americano tournaments and overall leaderboard.",
      "tournament.archive_tab_results": "Results",
      "tournament.archive_tab_overall": "Leaderboard",
      "tournament.archive_empty_title": "No saved tournaments yet",
      "tournament.archive_empty_desc": "Start an Americano tournament directly from the current session and save the result when done.",
      "tournament.go_to_sessions": "Go to sessions",
      "tournament.active_draft_title": "Tournament in progress on this device",
      "tournament.details_btn": "Details",
      "tournament.meta_summary": "{points} pts · {rounds} rounds · {players} players",
      "tournament.tournament_number": "Tournament #{n}",
```

**`es` (Español):**
```javascript
      // ── Americano Tournament
      "tournament.start_btn": "Iniciar torneo",
      "tournament.resume_btn": "Reanudar torneo ({done}/{total})",
      "tournament.view_result_btn": "Resultado del torneo",
      "tournament.result_short": "Resultado",
      "tournament.modal_title": "Torneo Americano",
      "tournament.setup_subtitle": "Todos juegan con parejas rotativas. Elige puntos, rondas y jugadores.",
      "tournament.points_label": "Puntos por ronda",
      "tournament.points_hint": "Suma total por partido (predeterminado: 24).",
      "tournament.rounds_label": "Número de rondas",
      "tournament.courts_label": "Número de pistas",
      "tournament.players_label": "Jugadores",
      "tournament.players_selected": "{count} seleccionados",
      "tournament.min_players_err": "Selecciona al menos 4 jugadores.",
      "tournament.perfect_whist_hint": "Plan perfecto: Cada jugador juega 1× con todos y 2× contra todos.",
      "tournament.balanced_hint": "Plan equilibrado: Sin parejas repetidas y tiempo de juego justo.",
      "tournament.multi_cycle_hint": "Varios ciclos: Las parejas rotan sin repeticiones inmediatas.",
      "tournament.start_action": "Iniciar torneo",
      "tournament.tab_rounds": "Rondas",
      "tournament.tab_standings": "Clasificación",
      "tournament.round_label": "Ronda {n}",
      "tournament.round_short": "R{n}",
      "tournament.scored_progress": "{done}/{total} partidos",
      "tournament.open_badge": "Pendiente",
      "tournament.sum_hint": "Total: {points}",
      "tournament.reset_score": "Reiniciar marcador",
      "tournament.prev_round": "Atrás",
      "tournament.next_round": "Siguiente ronda",
      "tournament.finish_btn": "Finalizar torneo",
      "tournament.discard_btn": "Descartar",
      "tournament.discard_title": "¿Descartar torneo?",
      "tournament.discard_desc": "El progreso local actual se eliminará y no se guardará.",
      "tournament.finish_early_title": "Partidos sin resultado",
      "tournament.finish_early_desc": "Hay {open} partido(s) sin marcador. ¿Mostrar la clasificación final igualmente?",
      "tournament.finish_anyway": "Finalizar igualmente",
      "tournament.summary_title": "Clasificación Final",
      "tournament.local_notice": "Aún no guardado — puedes guardar el resultado ahora o salir sin guardar.",
      "tournament.edit_scores_btn": "Editar",
      "tournament.close_without_save": "Salir sin guardar",
      "tournament.close_without_save_title": "¿Salir sin guardar?",
      "tournament.close_without_save_desc": "El resultado no se guardará en la base de datos y se eliminará el borrador local.",
      "tournament.save_result_btn": "Guardar resultado",
      "tournament.saved_badge": "Guardado",
      "tournament.saved_toast": "Resultado del torneo guardado.",
      "tournament.save_failed": "No se pudo guardar el torneo.",
      "tournament.open_archive_btn": "Abrir archivo de torneos",
      "tournament.col_rank": "#",
      "tournament.col_player": "Jugador",
      "tournament.col_points": "Pts",
      "tournament.col_diff": "+/-",
      "tournament.col_wdl": "G-E-P",
      "tournament.col_played": "PJ",
      "tournament.col_avg": "Prom",
      "tournament.col_tournaments": "Torneos",
      "tournament.col_wins": "Victorias",
      "tournament.result_title": "Resultado del torneo",
      "tournament.saved_by": "Guardado por {name}",
      "tournament.delete_title": "¿Eliminar torneo?",
      "tournament.delete_desc": "Este resultado guardado se eliminará permanentemente.",
      "tournament.deleted_toast": "Torneo eliminado.",
      "tournament.archive_title": "Torneos",
      "tournament.archive_subtitle": "Torneos Americano guardados y clasificación general.",
      "tournament.archive_tab_results": "Resultados",
      "tournament.archive_tab_overall": "Clasificación general",
      "tournament.archive_empty_title": "Aún no hay torneos guardados",
      "tournament.archive_empty_desc": "Inicia un torneo Americano desde la sesión actual y guarda el resultado al finalizar.",
      "tournament.go_to_sessions": "Ir a las sesiones",
      "tournament.active_draft_title": "Torneo en curso en este dispositivo",
      "tournament.details_btn": "Detalles",
      "tournament.meta_summary": "{points} pts · {rounds} rondas · {players} jugadores",
      "tournament.tournament_number": "Torneo #{n}",
```

**`it` (Italiano):**
```javascript
      // ── Americano Tournament
      "tournament.start_btn": "Avvia torneo",
      "tournament.resume_btn": "Riprendi torneo ({done}/{total})",
      "tournament.view_result_btn": "Risultato torneo",
      "tournament.result_short": "Risultato",
      "tournament.modal_title": "Torneo Americano",
      "tournament.setup_subtitle": "Tutti giocano con compagni diversi. Scegli punti, turni e giocatori.",
      "tournament.points_label": "Punti per turno",
      "tournament.points_hint": "Somma totale per partita (predefinito: 24).",
      "tournament.rounds_label": "Numero di turni",
      "tournament.courts_label": "Numero di campi",
      "tournament.players_label": "Giocatori",
      "tournament.players_selected": "{count} selezionati",
      "tournament.min_players_err": "Seleziona almeno 4 giocatori.",
      "tournament.perfect_whist_hint": "Calendario perfetto: Ognuno gioca 1× con tutti e 2× contro tutti.",
      "tournament.balanced_hint": "Calendario equo: Nessuna coppia duplicata e tempo di gioco bilanciato.",
      "tournament.multi_cycle_hint": "Più cicli: Le coppie ruotano senza ripetizioni immediate.",
      "tournament.start_action": "Avvia torneo",
      "tournament.tab_rounds": "Turni",
      "tournament.tab_standings": "Classifica",
      "tournament.round_label": "Turno {n}",
      "tournament.round_short": "T{n}",
      "tournament.scored_progress": "{done}/{total} partite",
      "tournament.open_badge": "Aperta",
      "tournament.sum_hint": "Totale: {points}",
      "tournament.reset_score": "Azzera punteggio",
      "tournament.prev_round": "Indietro",
      "tournament.next_round": "Turno successivo",
      "tournament.finish_btn": "Concludi torneo",
      "tournament.discard_btn": "Elimina",
      "tournament.discard_title": "Eliminare il torneo?",
      "tournament.discard_desc": "I progressi locali attuali verranno eliminati senza essere salvati.",
      "tournament.finish_early_title": "Partite senza punteggio",
      "tournament.finish_early_desc": "{open} partita/e senza risultato. Mostrare comunque la classifica finale?",
      "tournament.finish_anyway": "Concludi comunque",
      "tournament.summary_title": "Classifica Finale",
      "tournament.local_notice": "Non ancora salvato — puoi salvare il risultato ora o uscire senza salvare.",
      "tournament.edit_scores_btn": "Modifica",
      "tournament.close_without_save": "Esci senza salvare",
      "tournament.close_without_save_title": "Uscire senza salvare?",
      "tournament.close_without_save_desc": "Il risultato non sarà salvato nel database e la bozza locale verrà rimossa.",
      "tournament.save_result_btn": "Salva risultato",
      "tournament.saved_badge": "Salvato",
      "tournament.saved_toast": "Risultato del torneo salvato.",
      "tournament.save_failed": "Impossibile salvare il torneo.",
      "tournament.open_archive_btn": "Apri archivio tornei",
      "tournament.col_rank": "#",
      "tournament.col_player": "Giocatore",
      "tournament.col_points": "Pt",
      "tournament.col_diff": "+/-",
      "tournament.col_wdl": "V-P-S",
      "tournament.col_played": "PG",
      "tournament.col_avg": "Media",
      "tournament.col_tournaments": "Tornei",
      "tournament.col_wins": "Vittorie",
      "tournament.result_title": "Risultato del torneo",
      "tournament.saved_by": "Salvato da {name}",
      "tournament.delete_title": "Eliminare il torneo?",
      "tournament.delete_desc": "Questo risultato salvato verrà eliminato definitivamente.",
      "tournament.deleted_toast": "Torneo eliminato.",
      "tournament.archive_title": "Tornei",
      "tournament.archive_subtitle": "Tornei Americano salvati e classifica generale.",
      "tournament.archive_tab_results": "Risultati",
      "tournament.archive_tab_overall": "Classifica generale",
      "tournament.archive_empty_title": "Nessun torneo salvato",
      "tournament.archive_empty_desc": "Avvia un torneo Americano dalla sessione corrente e salva il risultato al termine.",
      "tournament.go_to_sessions": "Vai alle sessioni",
      "tournament.active_draft_title": "Torneo in corso su questo dispositivo",
      "tournament.details_btn": "Dettagli",
      "tournament.meta_summary": "{points} pt · {rounds} turni · {players} giocatori",
      "tournament.tournament_number": "Torneo #{n}",
```

**`fr` (Français):**
```javascript
      // ── Americano Tournament
      "tournament.start_btn": "Lancer le tournoi",
      "tournament.resume_btn": "Reprendre ({done}/{total})",
      "tournament.view_result_btn": "Résultat du tournoi",
      "tournament.result_short": "Résultat",
      "tournament.modal_title": "Tournoi Americano",
      "tournament.setup_subtitle": "Chacun joue avec différents partenaires. Choisissez les points, tours et joueurs.",
      "tournament.points_label": "Points par tour",
      "tournament.points_hint": "Somme des deux équipes par match (défaut : 24).",
      "tournament.rounds_label": "Nombre de tours",
      "tournament.courts_label": "Nombre de courts",
      "tournament.players_label": "Joueurs",
      "tournament.players_selected": "{count} sélectionnés",
      "tournament.min_players_err": "Sélectionnez au moins 4 joueurs.",
      "tournament.perfect_whist_hint": "Plan parfait : chacun joue 1× avec tous et 2× contre tous.",
      "tournament.balanced_hint": "Plan équilibré : aucune paire répétée et temps de jeu équitable.",
      "tournament.multi_cycle_hint": "Plusieurs cycles : rotation équitable sans répétition immédiate.",
      "tournament.start_action": "Lancer le tournoi",
      "tournament.tab_rounds": "Tours",
      "tournament.tab_standings": "Classement",
      "tournament.round_label": "Tour {n}",
      "tournament.round_short": "T{n}",
      "tournament.scored_progress": "{done}/{total} matchs",
      "tournament.open_badge": "En attente",
      "tournament.sum_hint": "Total : {points}",
      "tournament.reset_score": "Réinitialiser le score",
      "tournament.prev_round": "Retour",
      "tournament.next_round": "Tour suivant",
      "tournament.finish_btn": "Terminer le tournoi",
      "tournament.discard_btn": "Abandonner",
      "tournament.discard_title": "Abandonner le tournoi ?",
      "tournament.discard_desc": "La progression locale actuelle sera supprimée sans être enregistrée.",
      "tournament.finish_early_title": "Matchs non saisis",
      "tournament.finish_early_desc": "{open} match(s) n’ont pas encore de score. Afficher le classement final quand même ?",
      "tournament.finish_anyway": "Terminer quand même",
      "tournament.summary_title": "Classement Final",
      "tournament.local_notice": "Pas encore enregistré — vous pouvez sauvegarder le résultat ou quitter sans enregistrer.",
      "tournament.edit_scores_btn": "Modifier",
      "tournament.close_without_save": "Quitter sans enregistrer",
      "tournament.close_without_save_title": "Quitter sans enregistrer ?",
      "tournament.close_without_save_desc": "Le résultat ne sera pas enregistré et le brouillon local sera supprimé.",
      "tournament.save_result_btn": "Enregistrer",
      "tournament.saved_badge": "Enregistré",
      "tournament.saved_toast": "Résultat du tournoi enregistré.",
      "tournament.save_failed": "Impossible d’enregistrer le tournoi.",
      "tournament.open_archive_btn": "Ouvrir les archives",
      "tournament.col_rank": "#",
      "tournament.col_player": "Joueur",
      "tournament.col_points": "Pts",
      "tournament.col_diff": "+/-",
      "tournament.col_wdl": "V-N-D",
      "tournament.col_played": "MJ",
      "tournament.col_avg": "Moy",
      "tournament.col_tournaments": "Tournois",
      "tournament.col_wins": "Victoires",
      "tournament.result_title": "Résultat du tournoi",
      "tournament.saved_by": "Enregistré par {name}",
      "tournament.delete_title": "Supprimer le tournoi ?",
      "tournament.delete_desc": "Ce résultat enregistré sera définitivement supprimé.",
      "tournament.deleted_toast": "Tournoi supprimé.",
      "tournament.archive_title": "Tournois",
      "tournament.archive_subtitle": "Tournois Americano enregistrés et classement général.",
      "tournament.archive_tab_results": "Résultats",
      "tournament.archive_tab_overall": "Classement général",
      "tournament.archive_empty_title": "Aucun tournoi enregistré",
      "tournament.archive_empty_desc": "Lancez un tournoi Americano depuis la session en cours et enregistrez le résultat à la fin.",
      "tournament.go_to_sessions": "Voir les sessions",
      "tournament.active_draft_title": "Tournoi en cours sur cet appareil",
      "tournament.details_btn": "Détails",
      "tournament.meta_summary": "{points} pts · {rounds} tours · {players} joueurs",
      "tournament.tournament_number": "Tournoi #{n}",
```

**`pt` (Português):**
```javascript
      // ── Americano Tournament
      "tournament.start_btn": "Iniciar torneio",
      "tournament.resume_btn": "Continuar ({done}/{total})",
      "tournament.view_result_btn": "Resultado do torneio",
      "tournament.result_short": "Resultado",
      "tournament.modal_title": "Torneio Americano",
      "tournament.setup_subtitle": "Todos jogam com parceiros rotativos. Escolha pontos, rodadas e jogadores.",
      "tournament.points_label": "Pontos por rodada",
      "tournament.points_hint": "Soma das duas duplas por partida (padrão: 24).",
      "tournament.rounds_label": "Número de rodadas",
      "tournament.courts_label": "Número de quadras",
      "tournament.players_label": "Jogadores",
      "tournament.players_selected": "{count} selecionados",
      "tournament.min_players_err": "Selecione pelo menos 4 jogadores.",
      "tournament.perfect_whist_hint": "Plano perfeito: cada jogador atua 1× com todos e 2× contra todos.",
      "tournament.balanced_hint": "Plano justo: sem duplas repetidas e tempo de jogo equilibrado.",
      "tournament.multi_cycle_hint": "Vários ciclos: duplas rotacionam sem repetições imediatas.",
      "tournament.start_action": "Iniciar torneio",
      "tournament.tab_rounds": "Rodadas",
      "tournament.tab_standings": "Classificação",
      "tournament.round_label": "Rodada {n}",
      "tournament.round_short": "R{n}",
      "tournament.scored_progress": "{done}/{total} partidas",
      "tournament.open_badge": "Pendente",
      "tournament.sum_hint": "Total: {points}",
      "tournament.reset_score": "Limpar placar",
      "tournament.prev_round": "Voltar",
      "tournament.next_round": "Próxima rodada",
      "tournament.finish_btn": "Finalizar torneio",
      "tournament.discard_btn": "Descartar",
      "tournament.discard_title": "Descartar torneio?",
      "tournament.discard_desc": "O progresso local atual será excluído e não será salvo.",
      "tournament.finish_early_title": "Partidas sem placar",
      "tournament.finish_early_desc": "{open} partida(s) ainda sem placar. Mostrar a classificação final mesmo assim?",
      "tournament.finish_anyway": "Finalizar mesmo assim",
      "tournament.summary_title": "Classificação Final",
      "tournament.local_notice": "Ainda não salvo — você pode salvar o resultado agora ou sair sem salvar.",
      "tournament.edit_scores_btn": "Editar",
      "tournament.close_without_save": "Sair sem salvar",
      "tournament.close_without_save_title": "Sair sem salvar?",
      "tournament.close_without_save_desc": "O resultado não será salvo no banco de dados e o rascunho local será removido.",
      "tournament.save_result_btn": "Salvar resultado",
      "tournament.saved_badge": "Salvo",
      "tournament.saved_toast": "Resultado do torneio salvo.",
      "tournament.save_failed": "Não foi possível salvar o torneio.",
      "tournament.open_archive_btn": "Abrir arquivo de torneios",
      "tournament.col_rank": "#",
      "tournament.col_player": "Jogador",
      "tournament.col_points": "Pts",
      "tournament.col_diff": "+/-",
      "tournament.col_wdl": "V-E-D",
      "tournament.col_played": "PJ",
      "tournament.col_avg": "Méd",
      "tournament.col_tournaments": "Torneios",
      "tournament.col_wins": "Vitórias",
      "tournament.result_title": "Resultado do torneio",
      "tournament.saved_by": "Salvo por {name}",
      "tournament.delete_title": "Excluir torneio?",
      "tournament.delete_desc": "Este resultado salvo será excluído permanentemente.",
      "tournament.deleted_toast": "Torneio excluído.",
      "tournament.archive_title": "Torneios",
      "tournament.archive_subtitle": "Torneios Americano salvos e ranking geral.",
      "tournament.archive_tab_results": "Resultados",
      "tournament.archive_tab_overall": "Ranking geral",
      "tournament.archive_empty_title": "Nenhum torneio salvo ainda",
      "tournament.archive_empty_desc": "Inicie um torneio Americano pela sessão atual e salve o resultado ao final.",
      "tournament.go_to_sessions": "Ir para sessões",
      "tournament.active_draft_title": "Torneio em andamento neste dispositivo",
      "tournament.details_btn": "Detalhes",
      "tournament.meta_summary": "{points} pts · {rounds} rodadas · {players} jogadores",
      "tournament.tournament_number": "Torneio #{n}",
```

---

### 3.3 HTML & Styles (`index.html`, `style.css`)

#### 1. Desktop-Nav in `index.html` (ca. Zeile 88, direkt nach `#nav-my-transactions`)
```html
    <button class="nav-btn" id="nav-tournaments" onclick="showView('tournaments')" style="display:none">
      <i data-lucide="trophy"></i><span data-i18n="nav.tournaments">Turniere</span>
    </button>
```

#### 2. Eigenständige Turnier-Archiv-View in `index.html` (ca. Zeile 229, direkt nach `<!-- EXPENSES -->`, **außerhalb** von `#swipe-wrap`)
```html
  <!-- TOURNAMENTS (logged in guest) -->
  <section class="view" id="view-tournaments">
    <div class="mb4">
      <h1 class="page-title" style="margin-bottom:var(--sp1)" data-i18n="tournament.archive_title">Turniere</h1>
      <p class="txsm txm" data-i18n="tournament.archive_subtitle">Gespeicherte Americano-Turniere und Gesamtrangliste.</p>
    </div>
    <div id="tournaments-draft-banner" class="mb4"></div>
    <div class="seg-tabs seg-tabs-full mb4" id="tournaments-tabs" role="tablist">
      <button class="seg-tab active" id="tournaments-tab-results" role="tab" aria-selected="true" onclick="setTournamentsTab('results')"><i data-lucide="trophy"></i> <span data-i18n="tournament.archive_tab_results">Ergebnisse</span></button>
      <button class="seg-tab" id="tournaments-tab-overall" role="tab" aria-selected="false" onclick="setTournamentsTab('overall')"><i data-lucide="bar-chart-3"></i> <span data-i18n="tournament.archive_tab_overall">Gesamtrangliste</span></button>
    </div>
    <div id="tournaments-content"></div>
  </section>
```

#### 3. Mobile Bottom-Nav in `index.html` (ca. Zeile 848, direkt nach `#bnav-my-transactions`)
```html
  <button class="bnav-btn hidden" id="bnav-tournaments" onclick="showView('tournaments')">
    <i data-lucide="trophy"></i><span data-i18n="nav.tournaments">Turniere</span>
  </button>
```

#### 4. Modals in `index.html` (ca. Zeile 1396, direkt nach `#mo-teams`, vor `#mo-leave-confirm`)
```html
<!-- ── Americano Tournament Modal (Setup / Live / Summary) ── -->
<div class="mo" id="mo-tournament" role="dialog" aria-modal="true" aria-labelledby="mo-tournament-title">
  <div class="mo-box" style="max-width:580px;width:96%">
    <div class="mo-head">
      <h2 class="mo-title" id="mo-tournament-title" data-i18n="tournament.modal_title">Americano-Turnier</h2>
      <button class="mo-close btn-icon" type="button" onclick="closeMo('mo-tournament')" aria-label="Close"><i data-lucide="x"></i></button>
    </div>
    <p class="txsm txm mb2" id="mo-tournament-subtitle" style="font-size:var(--text-xs)"></p>
    <div id="mo-tournament-body" class="tr-modal-body mb2"></div>
    <div id="mo-tournament-foot" class="mo-foot"></div>
  </div>
</div>

<!-- ── Tournament Result Viewer Modal (Read-Only) ── -->
<div class="mo" id="mo-tournament-result" role="dialog" aria-modal="true" aria-labelledby="mo-tr-res-title">
  <div class="mo-box" style="max-width:580px;width:96%">
    <div class="mo-head">
      <h2 class="mo-title" id="mo-tr-res-title" data-i18n="tournament.result_title">Turnier-Ergebnis</h2>
      <button class="mo-close btn-icon" type="button" onclick="closeMo('mo-tournament-result')" aria-label="Close"><i data-lucide="x"></i></button>
    </div>
    <div id="mo-tr-res-body" class="tr-modal-body mb2"></div>
    <div id="mo-tr-res-foot" class="mo-foot"></div>
  </div>
</div>
```

#### 5. CSS-Regeln in `style.css`
1. `.bnav-btn` (Zeile 225) anpassen, damit 6 Items auf 375px iPhone passen:
```css
.bnav-btn{display:flex;flex-direction:column;align-items:center;gap:1px;padding:4px 2px;border-radius:var(--r-md);font-size:9.5px;line-height:1.2;color:var(--txm);font-weight:500;cursor:pointer;background:none;border:none;min-width:44px;flex:1;max-width:76px}
```
2. Direkt nach `#mo-emoji{z-index:1050}` (Zeile 1460) ergänzen, damit Bestätigungs-Modals immer über `#mo-tournament` und `#mo-tournament-result` liegen:
```css
#mo-confirm{z-index:260}
```
3. Am Ende von `style.css` (nach Zeile 4717) ergänzen:
```css
/* ── Americano Tournament & Archive ── */
.sc-tools-row {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: var(--sp2);
  margin-top: var(--sp3);
}

.tr-modal-body {
  display: flex;
  flex-direction: column;
  gap: var(--sp3);
  max-height: calc(78dvh - 120px);
  min-height: 0;
  overflow-y: auto;
  overflow-x: hidden;
  overscroll-behavior: contain;
  padding: 2px;
}

.tr-setup-section {
  background: var(--sur2);
  border: 1px solid oklch(from var(--tx) l c h / .08);
  border-radius: var(--r-lg);
  padding: var(--sp3);
  display: flex;
  flex-direction: column;
  gap: var(--sp2);
}

.tr-setup-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--sp3);
  flex-wrap: wrap;
}

.tr-setup-label {
  font-size: var(--text-sm);
  font-weight: 700;
  color: var(--tx);
}

.tr-preset-pills {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.tr-preset-pill {
  min-height: 36px;
  min-width: 48px;
  padding: 4px 12px;
  border-radius: var(--r-full);
  border: 1px solid var(--bor);
  background: var(--sur);
  color: var(--txm);
  font-size: var(--text-sm);
  font-weight: 700;
  cursor: pointer;
  transition: background var(--tr), border-color var(--tr), color var(--tr);
}

.tr-preset-pill.active {
  background: var(--prhl);
  border-color: var(--pri);
  color: var(--pri);
}

.tr-player-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(140px, 1fr));
  gap: 6px;
}

.tr-player-toggle {
  min-height: 44px;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 10px;
  border-radius: var(--r-md);
  border: 1px solid var(--bor);
  background: var(--sur);
  color: var(--txm);
  font-size: var(--text-sm);
  font-weight: 600;
  cursor: pointer;
  text-align: left;
  transition: background var(--tr), border-color var(--tr), color var(--tr);
}

.tr-player-toggle.checked {
  background: color-mix(in srgb, var(--pri) 10%, var(--sur));
  border-color: var(--pri);
  color: var(--tx);
}

.tr-player-toggle .tr-check {
  width: 18px;
  height: 18px;
  border-radius: 50%;
  border: 1.5px solid var(--bor);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  color: #fff;
}

.tr-player-toggle.checked .tr-check {
  background: var(--pri);
  border-color: var(--pri);
}

.tr-player-toggle .tr-pname {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  flex: 1;
  min-width: 0;
}

.tr-info-hint {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 9px 12px;
  border-radius: var(--r-md);
  background: oklch(from var(--pri) l c h / .08);
  border: 1px solid oklch(from var(--pri) l c h / .2);
  color: var(--tx);
  font-size: var(--text-xs);
  line-height: 1.4;
}

.tr-info-hint i,
.tr-info-hint svg {
  width: 15px;
  height: 15px;
  color: var(--pri);
  flex-shrink: 0;
  margin-top: 1px;
}

.tr-notice-box {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 10px 12px;
  border-radius: var(--r-md);
  background: oklch(from var(--gld) l c h / .10);
  border: 1px solid oklch(from var(--gld) l c h / .28);
  color: var(--tx);
  font-size: var(--text-xs);
  line-height: 1.4;
}

.tr-round-strip {
  display: flex;
  gap: 6px;
  overflow-x: auto;
  padding-bottom: 4px;
  -webkit-overflow-scrolling: touch;
}

.tr-round-pill {
  flex: 0 0 auto;
  min-height: 36px;
  padding: 4px 12px;
  border-radius: var(--r-full);
  border: 1px solid var(--bor);
  background: var(--sur);
  color: var(--txm);
  font-size: var(--text-xs);
  font-weight: 700;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  transition: background var(--tr), border-color var(--tr), color var(--tr);
}

.tr-round-pill.done {
  border-color: oklch(from var(--suc) l c h / .35);
  color: var(--suc);
  background: oklch(from var(--suc) l c h / .08);
}

.tr-round-pill.active {
  background: var(--sur);
  border-color: var(--pri);
  color: var(--pri);
  box-shadow: var(--sh-sm);
}

.tr-round-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--sp2);
}

.tr-match-card {
  background: var(--sur2);
  border: 1px solid oklch(from var(--tx) l c h / .08);
  border-radius: var(--r-xl);
  padding: var(--sp3);
  display: flex;
  flex-direction: column;
  gap: var(--sp2);
}

.tr-match-card.scored {
  border-color: oklch(from var(--suc) l c h / .3);
}

.tr-match-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--sp2);
}

.tr-score-row {
  display: grid;
  grid-template-columns: 1fr auto 1fr;
  align-items: center;
  gap: var(--sp2);
  margin-top: 2px;
}

.tr-score-ctrl {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
}

.tr-score-step {
  width: 44px;
  height: 44px;
  min-width: 44px;
  min-height: 44px;
  padding: 0;
  border-radius: var(--r-md);
  border: 1px solid var(--bor);
  background: var(--sur);
  color: var(--tx);
  font-size: 18px;
  font-weight: 700;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
}

.tr-score-step:active {
  transform: scale(.94);
}

.tr-score-input {
  width: 56px;
  min-height: 44px;
  padding: 4px 6px;
  border-radius: var(--r-md);
  border: 1.5px solid var(--bor);
  background: var(--sur);
  color: var(--tx);
  font: inherit;
  font-size: max(1rem, 18px);
  font-weight: 800;
  font-variant-numeric: tabular-nums;
  text-align: center;
}

.tr-score-input:focus {
  outline: none;
  border-color: var(--pri);
  box-shadow: 0 0 0 3px oklch(from var(--pri) l c h / .15);
}

.tr-score-sum {
  font-size: 11px;
  font-weight: 700;
  color: var(--txm);
  text-align: center;
  white-space: nowrap;
}

.tr-score-readonly {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: var(--text-base);
  font-weight: 800;
  font-variant-numeric: tabular-nums;
  padding: 2px 10px;
  border-radius: var(--r-full);
  background: var(--sur);
  border: 1px solid var(--bor);
}

.tr-round-nav {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--sp2);
}

.tr-podium {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
}

.tr-podium-slot {
  background: var(--sur2);
  border: 1px solid var(--bor);
  border-radius: var(--r-lg);
  padding: 10px 8px;
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  gap: 4px;
  min-width: 0;
}

.tr-podium-slot.rank-1 {
  border-color: oklch(from var(--gld) l c h / .5);
  background: oklch(from var(--gld) l c h / .10);
}

.tr-podium-slot.rank-2 {
  border-color: oklch(from var(--tx) l c h / .25);
  background: oklch(from var(--tx) l c h / .05);
}

.tr-podium-slot.rank-3 {
  border-color: oklch(0.65 0.12 55 / .4);
  background: oklch(0.65 0.12 55 / .08);
}

.tr-podium-medal {
  font-size: 20px;
  line-height: 1;
}

.tr-podium-name {
  font-size: var(--text-xs);
  font-weight: 700;
  color: var(--tx);
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.tr-podium-pts {
  font-size: var(--text-sm);
  font-weight: 800;
  font-variant-numeric: tabular-nums;
  color: var(--pri);
}

.tr-table-wrap {
  container-type: inline-size;
  overflow-x: auto;
  max-inline-size: 100%;
  border: 1px solid var(--bor);
  border-radius: var(--r-lg);
  background: var(--sur);
}

.tr-table {
  width: 100%;
  border-collapse: separate;
  border-spacing: 0;
  font-size: var(--text-xs);
  font-variant-numeric: tabular-nums;
}

.tr-table th,
.tr-table td {
  padding: 9px 8px;
  border-bottom: 1px solid oklch(from var(--tx) l c h / .06);
  text-align: center;
  white-space: nowrap;
}

.tr-table thead th {
  position: sticky;
  inset-block-start: 0;
  z-index: 1;
  background: var(--suroff);
  color: var(--txm);
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: .04em;
  font-size: 10px;
}

.tr-table th.tr-col-name,
.tr-table td.tr-col-name {
  text-align: left;
  max-width: 160px;
  overflow: hidden;
  text-overflow: ellipsis;
}

.tr-table tbody tr:last-child td {
  border-bottom: none;
}

.tr-table tbody tr.tr-row-me td {
  background: color-mix(in srgb, var(--pri) 9%, var(--sur));
  font-weight: 700;
}

.tr-pts-strong {
  font-weight: 800;
  color: var(--tx);
}

@container (max-width: 420px) {
  .tr-table th,
  .tr-table td {
    padding: 8px 5px;
    font-size: 11px;
  }
  .tr-table th.tr-col-name,
  .tr-table td.tr-col-name {
    max-width: 115px;
  }
}

.tr-visually-hidden {
  position: absolute;
  clip-path: inset(50%);
  overflow: hidden;
  width: 1px;
  height: 1px;
  margin: -1px;
  padding: 0;
  border: 0;
  white-space: nowrap;
}

.tr-saved-selector {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.tr-draft-banner {
  background: oklch(from var(--pri) l c h / .08);
  border: 1px solid oklch(from var(--pri) l c h / .28);
  border-radius: var(--r-xl);
  padding: var(--sp3) var(--sp4);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--sp3);
  flex-wrap: wrap;
}

.tr-archive-list {
  display: flex;
  flex-direction: column;
  gap: var(--sp3);
}

.tr-archive-card {
  background: var(--sur);
  border: 1px solid oklch(from var(--tx) l c h / .08);
  border-radius: var(--r-xl);
  padding: var(--sp4);
  box-shadow: var(--sh-sm);
  display: flex;
  flex-direction: column;
  gap: var(--sp3);
}

.tr-archive-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--sp2);
}

.tr-archive-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 4px;
}

.tr-podium-mini {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.tr-podium-chip {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 5px 10px;
  border-radius: var(--r-full);
  background: var(--sur2);
  border: 1px solid var(--bor);
  font-size: var(--text-xs);
  font-weight: 600;
}

.tr-podium-chip.rank-1 {
  border-color: oklch(from var(--gld) l c h / .45);
  background: oklch(from var(--gld) l c h / .10);
}

.tr-archive-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--sp2);
  padding-top: var(--sp2);
  border-top: 1px solid var(--bor);
}

.tr-summary-rounds {
  display: flex;
  flex-direction: column;
  gap: var(--sp2);
}

.tr-mo-foot-split {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--sp2);
  flex-wrap: wrap;
  width: 100%;
}

.tr-mo-foot-right {
  display: flex;
  align-items: center;
  gap: var(--sp2);
  flex-wrap: wrap;
  margin-inline-start: auto;
}
```

---

### 3.4 Frontend-Logik (`app.js`)

#### 1. State `S` erweitern (ca. Zeile 10)
```javascript
let S = {
  players: [],
  transactions: [],
  sessions: [],
  expenses: [],
  tournaments: [],
  cfg: {
    ...
```

#### 2. `syncGuestIdentity()` (Zeilen 1118–1225)
- Oben abgreifen:
  ```javascript
  const navTour = document.getElementById('nav-tournaments');
  const bnavTour = document.getElementById('bnav-tournaments');
  ```
- Im Block `if (guestId)` → `if (p)` bei `// Menüpunkte EINBLENDEN`:
  ```javascript
      if (navTour) navTour.style.display = '';
      if (bnavTour) bnavTour.classList.remove('hidden');
  ```
- Im Logout-Fallback bei `// NEU: Menüpunkte beim Logout explizit AUSBLENDEN`:
  ```javascript
  if (navTour) navTour.style.display = 'none';
  if (bnavTour) bnavTour.classList.add('hidden');
  ```

#### 3. `renderSessions()` (ca. Zeile 1277)
Den `hash` in `renderSessions()` erweitern, damit gespeicherte Turniere und lokale Drafts sofort aktualisiert werden:
```javascript
  const tournamentHash = (S.tournaments || []).map(tr => [tr.id, tr.sessionId, tr.createdAt]);
  const draftHash = upcomingSessions.map(s => {
    const d = getLocalTournamentDraft(s.id || s.date);
    return d ? [d.sessionId, d.updatedAt, d.rounds?.length || 0] : null;
  });
  const hash = JSON.stringify([guestId, S.cfg.total_privacy_mode, playerHash, tournamentHash, draftHash, upcomingSessions.map(s => {
    return [s.id || s.date, s.date, s.timeStart, s.timeEnd, s.name, s.price, s.cancelHours, s.billingDeferred, s.courts, s.waitlist, s.note, s.location, s.charged, s.noBilling, s.disabledCourts, s.cancelled, s.courtNames];
  })]);
```

#### 4. `buildSessionCard()` (ca. Zeilen 1423–1426 & 1471)
Ersetze `const teamBtn = ...` und den zugehörigen Footer-Block:
```javascript
  const teamBtn = isNextSession && filled >= 2
    ? `<button class="btn btn-sec btn-sm" onclick="openTeamRandomizer('${sessId}')" data-i18n-title="teams.title"><i data-lucide="shuffle"></i> ${t('session.shuffle_teams')}</button>`
    : '';

  const localDraft = guestId ? getLocalTournamentDraft(sessId) : null;
  let tournamentStartBtn = '';
  if (guestId && isNextSession && filled >= 4) {
    if (localDraft && localDraft.step !== 'setup') {
      const prog = getTournamentDraftProgress(localDraft);
      tournamentStartBtn = `<button class="btn btn-ok btn-sm" onclick="openTournamentModal('${sessId}')"><i data-lucide="trophy"></i> ${t('tournament.resume_btn').replace('{done}', prog.done).replace('{total}', prog.total)}</button>`;
    } else {
      tournamentStartBtn = `<button class="btn btn-sec btn-sm" onclick="openTournamentModal('${sessId}')"><i data-lucide="trophy"></i> ${t('tournament.start_btn')}</button>`;
    }
  }
  const savedForSess = getTournamentsForSession(sessId);
  const tournamentResultBtn = savedForSess.length > 0 && (!privacy)
    ? `<button class="btn btn-gld btn-sm" onclick="openSessionTournaments('${sessId}')"><i data-lucide="trophy"></i> ${t('tournament.view_result_btn')}${savedForSess.length > 1 ? ` (${savedForSess.length})` : ''}</button>`
    : '';
  const toolsHtml = [teamBtn, tournamentStartBtn, tournamentResultBtn].filter(Boolean).join('');
```
Und im Template (Zeile 1471) statt `${teamBtn ? ... : ''}`:
```javascript
      ${toolsHtml ? `<div class="sc-tools-row">${toolsHtml}</div>` : ''}
```

#### 5. `renderAll()` (ca. Zeile 1730)
Nach `renderSeries();` ergänzen:
```javascript
  renderTournaments();
```

#### 6. `renderAdminPlan()` (ca. Zeile 3045–3054)
In `.plan-actions-left` (direkt nach den bestehenden Defer-Buttons) ergänzen:
```javascript
          ${!isCancelled && filled >= 4 ? (() => {
            const trDraft = getLocalTournamentDraft(sessId);
            if (trDraft && trDraft.step !== 'setup') {
              const prog = getTournamentDraftProgress(trDraft);
              return `<button class="btn btn-ok btn-sm" onclick="openTournamentModal('${sessId}')" type="button"><i data-lucide="trophy"></i> <span>${esc(t('tournament.resume_btn').replace('{done}', prog.done).replace('{total}', prog.total))}</span></button>`;
            }
            return `<button class="btn btn-sec btn-sm" onclick="openTournamentModal('${sessId}')" type="button"><i data-lucide="trophy"></i> <span>${esc(t('tournament.start_btn'))}</span></button>`;
          })() : ''}
          ${getTournamentsForSession(sessId).length > 0 ? `<button class="btn btn-gld btn-sm" onclick="openSessionTournaments('${sessId}')" type="button"><i data-lucide="trophy"></i> <span>${esc(t('tournament.result_short'))}</span></button>` : ''}
```

#### 7. `renderMyHistory()` (ca. Zeile 5318–5325)
In `sessionCard(entry)` innerhalb von `.bk-head-actions` (direkt vor dem `add_to_calendar`-Button) ergänzen:
```javascript
          ${getTournamentsForSession(sessId).length > 0 ? `<button class="btn btn-gld btn-sm" onclick="openSessionTournaments('${sessId}')"><i data-lucide="trophy"></i> ${t('tournament.result_short')}</button>` : ''}
```

#### 8. `showView(name)` (ca. Zeile 6838–6845)
Nach `if (name === 'my-transactions') renderMyTransactions();` ergänzen:
```javascript
  if (name === 'tournaments')     renderTournaments();
```
*(Hinweis: `SWIPE_VIEWS` bleibt unverändert `['sessions', 'my-history', 'my-transactions']`, da `#view-tournaments` außerhalb von `#swipe-wrap` liegt!)*

#### 9. `loadState()` (ca. Zeile 6998–7037)
In `keys` / `requests` `'tournaments'` aufnehmen:
```javascript
    const keys = ['players', 'sessions', 'config', 'series', 'tournaments'];
    const requests = [
      apiFetch('GET', '/players'),
      apiFetch('GET', '/sessions'),
      apiFetch('GET', '/config'),
      apiFetch('GET', '/series'),
      apiFetch('GET', '/tournaments')
    ];
```
Beim Destructuring `tournaments` auslesen und zuweisen:
```javascript
    const { players, sessions, config, transactions, series, expenses, tournaments } = data;
    ...
    S.tournaments = Array.isArray(tournaments) ? tournaments : [];
```

#### 10. `pollLiveRefresh()` (ca. Zeile 7555–7610)
Parallel `/tournaments` mit abrufen und Änderungen erkennen:
```javascript
async function pollLiveRefresh() {
  try {
    const [sessions, players, tournaments] = await Promise.all([
      apiFetch('GET', '/sessions'),
      apiFetch('GET', '/players'),
      apiFetch('GET', '/tournaments')
    ]);
    const raw = JSON.stringify(sessions.map(s => [
      s.id, s.date, s.timeStart, s.timeEnd, s.courts, s.waitlist,
      s.disabledCourts, s.cancelled, s.charged, s.billingDeferred, s.noBilling,
      s.note, s.location, s.price, s.cancelHours, s.name, s.courtNames
    ]));
    const trRaw = JSON.stringify((tournaments || []).map(tr => [tr.id, tr.sessionId, tr.createdAt]));
    const pRaw = JSON.stringify(players);
    if (raw === window._lastPollRaw && pRaw === window._lastPollPlayers && trRaw === window._lastPollTournaments) return;
    window._lastPollRaw = raw;
    window._lastPollPlayers = pRaw;
    window._lastPollTournaments = trRaw;
    S.tournaments = Array.isArray(tournaments) ? tournaments : [];
    ...
    renderSessions();
    if (document.getElementById('view-tournaments')?.classList.contains('active')) {
      renderTournaments();
    }
    if (isAdmin) { ... }
```

#### 11. Komplettes Americano-Turnier-Modul (einfügen nach `shuffleTeams()`, ca. Zeile 7720)
```javascript
// ════════════════════════════════════════
// AMERICANO TOURNAMENT
// ════════════════════════════════════════
const TR_DRAFT_PREFIX = 'courtle_americano_draft_';
const TR_DRAFT_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

let _trState = null;       // Active modal state (setup | play | summary)
let _trResultCtx = { list: [], index: 0, tab: 'standings' };
let _tournamentsTab = 'results';

function shuffleArray(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function getRecommendedAmericanoRounds(n, numCourts) {
  const c = Math.max(1, Math.min(numCourts, Math.floor(n / 4)));
  if (n === 4 && c === 1) return 3;
  if (n === 5 && c === 1) return 5;
  if (n === 8 && c === 2) return 7;
  if (n === 9 && c === 2) return 9;
  if (n === 12 && c === 3) return 11;
  if (n === 13 && c === 3) return 13;
  if (n === 16 && c === 4) return 15;
  return Math.max(1, n % 2 === 0 ? n - 1 : n);
}

function getExactWhistCycleLen(n, numCourts) {
  const c = Math.max(1, Math.min(numCourts, Math.floor(n / 4)));
  const map = { '4_1': 3, '5_1': 5, '8_2': 7, '9_2': 9, '12_3': 11, '13_3': 13, '16_4': 15 };
  return map[`${n}_${c}`] || 0;
}

function getCourtPermutations(c) {
  if (c <= 1) return [[0]];
  if (c === 2) return [[0, 1], [1, 0]];
  const res = [];
  const used = Array(c).fill(false);
  const cur = [];
  function bt() {
    if (cur.length === c) { res.push([...cur]); return; }
    for (let i = 0; i < c; i++) {
      if (used[i]) continue;
      used[i] = true; cur.push(i); bt(); cur.pop(); used[i] = false;
    }
  }
  if (c <= 4) bt();
  else res.push(Array.from({ length: c }, (_, i) => i));
  return res;
}

function balanceTournamentCourts(n, rawRounds) {
  if (!rawRounds.length) return rawRounds;
  const c = rawRounds[0].length;
  if (c <= 1) return rawRounds;
  const perms = getCourtPermutations(c);
  const courtCnt = Array.from({ length: n }, () => Array(c).fill(0));
  return rawRounds.map((rd, rIdx) => {
    let bestPerm = perms[0];
    let bestScore = Infinity;
    const off = rIdx % perms.length;
    for (let k = 0; k < perms.length; k++) {
      const perm = perms[(k + off) % perms.length];
      let score = 0;
      for (let ci = 0; ci < c; ci++) {
        const m = rd[perm[ci]];
        for (const p of [...m[0], ...m[1]]) {
          const v = courtCnt[p][ci];
          score += v * v + v;
        }
      }
      if (score < bestScore) { bestScore = score; bestPerm = perm; }
    }
    const ordered = bestPerm.map(mi => rd[mi]);
    ordered.forEach((m, ci) => {
      for (const p of [...m[0], ...m[1]]) courtCnt[p][ci]++;
    });
    return ordered;
  });
}

function generateWhistCycle(n, c) {
  const shiftInf = (base, m, inf) => Array.from({ length: m }, (_, r) =>
    base.map(([tA, tB]) => [
      tA.map(x => x === inf ? inf : (x + r) % m),
      tB.map(x => x === inf ? inf : (x + r) % m)
    ])
  );
  if (n === 4 && c === 1) {
    return [
      [[[0, 1], [2, 3]]],
      [[[0, 2], [1, 3]]],
      [[[0, 3], [1, 2]]]
    ];
  }
  if (n === 5 && c === 1) {
    return Array.from({ length: 5 }, (_, r) => [
      [[(1 + r) % 5, (4 + r) % 5], [(2 + r) % 5, (3 + r) % 5]]
    ]);
  }
  if (n === 8 && c === 2) {
    return shiftInf([[[7, 0], [1, 3]], [[2, 6], [4, 5]]], 7, 7);
  }
  if (n === 9 && c === 2) {
    const add9 = (x, y) => ((Math.floor(x / 3) + Math.floor(y / 3)) % 3) * 3 + ((x % 3 + y % 3) % 3);
    const base9 = [[[3, 6], [1, 2]], [[5, 7], [8, 4]]];
    return Array.from({ length: 9 }, (_, r) =>
      base9.map(([tA, tB]) => [tA.map(x => add9(x, r)), tB.map(x => add9(x, r))])
    );
  }
  if (n === 12 && c === 3) {
    return shiftInf([[[11, 0], [1, 3]], [[2, 9], [6, 7]], [[4, 10], [5, 8]]], 11, 11);
  }
  if (n === 13 && c === 3) {
    const base13 = [[[1, 12], [8, 5]], [[2, 11], [3, 10]], [[4, 9], [6, 7]]];
    return Array.from({ length: 13 }, (_, r) =>
      base13.map(([tA, tB]) => [tA.map(x => (x + r) % 13), tB.map(x => (x + r) % 13)])
    );
  }
  if (n === 16 && c === 4) {
    return shiftInf([[[15, 0], [1, 2]], [[3, 6], [9, 11]], [[4, 13], [8, 12]], [[5, 10], [7, 14]]], 15, 15);
  }
  return null;
}

function generateAmericanoSchedule(playerIds, numCourts, numRounds, courtNames = []) {
  const n = playerIds.length;
  const c = Math.max(1, Math.min(numCourts, Math.floor(n / 4)));
  const shuffledIds = shuffleArray(playerIds);

  const whistCycle = generateWhistCycle(n, c);
  let rawRounds = [];
  if (whistCycle) {
    while (rawRounds.length < numRounds) {
      const mapping = rawRounds.length === 0
        ? Array.from({ length: n }, (_, i) => i)
        : shuffleArray(Array.from({ length: n }, (_, i) => i));
      for (const rd of whistCycle) {
        if (rawRounds.length >= numRounds) break;
        rawRounds.push(rd.map(([tA, tB]) => [tA.map(i => mapping[i]), tB.map(i => mapping[i])]));
      }
    }
    rawRounds = balanceTournamentCourts(n, rawRounds);
  } else {
    const partner = Array.from({ length: n }, () => Array(n).fill(0));
    const opp = Array.from({ length: n }, () => Array(n).fill(0));
    const played = Array(n).fill(0);
    const lastSat = Array(n).fill(-10);
    const seenMatches = new Set();
    const matchKey = (a, b, u, v) => {
      const p1 = a < b ? `${a}-${b}` : `${b}-${a}`;
      const p2 = u < v ? `${u}-${v}` : `${v}-${u}`;
      return p1 < p2 ? `${p1}|${p2}` : `${p2}|${p1}`;
    };
    const matchCost = (a, b, u, v) => {
      const p1 = partner[a][b], p2 = partner[u][v];
      let cost = (p1 * p1 + p2 * p2) * 10000 + (p1 + p2) * 1000;
      for (const x of [a, b]) for (const y of [u, v]) {
        const o = opp[x][y];
        cost += (o * o + o) * 10;
      }
      if (seenMatches.has(matchKey(a, b, u, v))) cost += 50000;
      return cost;
    };
    const combos = (arr, k, limit = 35) => {
      const out = [];
      const cur = [];
      function rec(start) {
        if (out.length >= limit) return;
        if (cur.length === k) { out.push([...cur]); return; }
        for (let i = start; i <= arr.length - (k - cur.length); i++) {
          cur.push(arr[i]); rec(i + 1); cur.pop();
          if (out.length >= limit) return;
        }
      }
      rec(0);
      return out;
    };
    const solveForActive = (active) => {
      let bestMatches = null, bestCost = Infinity;
      function build(pool, acc, accCost) {
        if (!pool.length) {
          if (accCost < bestCost) { bestCost = accCost; bestMatches = acc.slice(); }
          return;
        }
        const p0 = pool[0];
        const rest = pool.slice(1);
        const oppSum = (x) => rest.reduce((s, z) => s + opp[x][z], 0);
        const candP = [...rest].sort((x, y) => {
          const d = partner[p0][x] - partner[p0][y];
          return d !== 0 ? d : oppSum(x) - oppSum(y);
        });
        const maxP = c <= 2 ? candP.length : Math.min(4, candP.length);
        for (let pi = 0; pi < maxP; pi++) {
          const p1 = candP[pi];
          const rem = rest.filter(x => x !== p1);
          const pairs = [];
          for (let i = 0; i < rem.length; i++) {
            for (let j = i + 1; j < rem.length; j++) {
              pairs.push([matchCost(p0, p1, rem[i], rem[j]), rem[i], rem[j]]);
            }
          }
          pairs.sort((a, b) => a[0] - b[0]);
          const maxO = Math.min(c <= 2 ? 6 : 3, pairs.length);
          for (let oi = 0; oi < maxO; oi++) {
            const [mc, u, v] = pairs[oi];
            if (accCost + mc >= bestCost) continue;
            const rem2 = rem.filter(x => x !== u && x !== v);
            acc.push([[p0, p1], [u, v]]);
            build(rem2, acc, accCost + mc);
            acc.pop();
          }
        }
      }
      build(active, [], 0);
      return { matches: bestMatches, cost: bestCost };
    };

    for (let r = 0; r < numRounds; r++) {
      const need = 4 * c;
      const minP = Math.min(...played);
      const must = [];
      for (let i = 0; i < n; i++) if (played[i] === minP) must.push(i);
      let candActives;
      if (must.length >= need) {
        must.sort((a, b) => (lastSat[b] - lastSat[a]) || (((a + r) % n) - ((b + r) % n)));
        candActives = must.length === need ? [must] : combos(must, need, 35);
      } else {
        const nextTier = [];
        for (let i = 0; i < n; i++) if (played[i] > minP) nextTier.push(i);
        nextTier.sort((a, b) => (played[a] - played[b]) || (lastSat[b] - lastSat[a]) || (((a + r) % n) - ((b + r) % n)));
        const remNeed = need - must.length;
        const pool = nextTier.slice(0, Math.min(nextTier.length, remNeed + 4));
        candActives = combos(pool, remNeed, 35).map(sub => [...must, ...sub]);
      }
      let bestRound = null, bestTotal = Infinity, bestActive = null;
      candActives.forEach((act, idx) => {
        const { matches, cost } = solveForActive(act);
        if (!matches) return;
        const actSet = new Set(act);
        let sitPen = 0;
        for (let i = 0; i < n; i++) if (!actSet.has(i) && lastSat[i] === r - 1) sitPen += 5;
        const total = cost + sitPen + idx * 0.01;
        if (total < bestTotal) { bestTotal = total; bestRound = matches; bestActive = act; }
      });
      const actSet = new Set(bestActive);
      for (let i = 0; i < n; i++) if (!actSet.has(i)) lastSat[i] = r;
      rawRounds.push(bestRound);
      for (const [[a, b], [u, v]] of bestRound) {
        partner[a][b]++; partner[b][a]++;
        partner[u][v]++; partner[v][u]++;
        for (const x of [a, b]) for (const y of [u, v]) { opp[x][y]++; opp[y][x]++; }
        for (const p of [a, b, u, v]) played[p]++;
        seenMatches.add(matchKey(a, b, u, v));
      }
    }
    rawRounds = balanceTournamentCourts(n, rawRounds);
  }

  return rawRounds.map((rd, rIdx) => {
    const playing = new Set();
    const matches = rd.map(([tA, tB], ci) => {
      const teamA = tA.map(i => { playing.add(i); return shuffledIds[i]; });
      const teamB = tB.map(i => { playing.add(i); return shuffledIds[i]; });
      return {
        courtIndex: ci,
        courtName: courtNames[ci] || `Court ${ci + 1}`,
        teamA,
        teamB,
        scoreA: null,
        scoreB: null
      };
    });
    const bench = [];
    for (let i = 0; i < n; i++) if (!playing.has(i)) bench.push(shuffledIds[i]);
    return { round: rIdx + 1, matches, bench };
  });
}

function computeAmericanoStandings(players, rounds) {
  const map = new Map();
  (players || []).forEach(p => {
    map.set(p.id, {
      playerId: p.id,
      name: p.name,
      isGuest: !!p.isGuest,
      points: 0,
      pointsAgainst: 0,
      diff: 0,
      played: 0,
      wins: 0,
      draws: 0,
      losses: 0,
      avg: 0
    });
  });

  (rounds || []).forEach(rd => {
    (rd.matches || []).forEach(m => {
      if (m.scoreA === null || m.scoreA === undefined || m.scoreB === null || m.scoreB === undefined) return;
      const sA = Number(m.scoreA);
      const sB = Number(m.scoreB);
      (m.teamA || []).forEach(pid => {
        const st = map.get(pid);
        if (!st) return;
        st.points += sA;
        st.pointsAgainst += sB;
        st.played += 1;
        if (sA > sB) st.wins += 1;
        else if (sA < sB) st.losses += 1;
        else st.draws += 1;
      });
      (m.teamB || []).forEach(pid => {
        const st = map.get(pid);
        if (!st) return;
        st.points += sB;
        st.pointsAgainst += sA;
        st.played += 1;
        if (sB > sA) st.wins += 1;
        else if (sB < sA) st.losses += 1;
        else st.draws += 1;
      });
    });
  });

  const list = [...map.values()].map(r => ({
    ...r,
    diff: r.points - r.pointsAgainst,
    avg: r.played > 0 ? Math.round((r.points / r.played) * 100) / 100 : 0
  }));

  list.sort((a, b) => {
    if (b.points !== a.points) return b.points - a.points;
    if (b.diff !== a.diff) return b.diff - a.diff;
    if (b.wins !== a.wins) return b.wins - a.wins;
    return a.name.localeCompare(b.name);
  });

  let rank = 0;
  let prev = '';
  return list.map((row, idx) => {
    const sig = `${row.points}|${row.diff}|${row.wins}`;
    if (sig !== prev) { rank = idx + 1; prev = sig; }
    return { ...row, rank };
  });
}

function tournamentPlayerDisplayName(pid, allPids) {
  const bid = baseId(pid);
  const p = S.players.find(x => x.id === bid);
  const bName = p ? p.name : '?';
  if (!pid.includes('|')) return bName;
  const siblings = (allPids || []).filter(id => id.includes('|') && baseId(id) === bid).sort();
  if (siblings.length > 1) {
    const idx = siblings.indexOf(pid) + 1;
    return `${t('session.guest')} ${idx} (${bName})`;
  }
  return `${t('session.guest')} (${bName})`;
}

function getTournamentsForSession(sessId) {
  if (!sessId || !Array.isArray(S.tournaments)) return [];
  return S.tournaments.filter(tr => tr.sessionId === sessId);
}

function getLocalTournamentDraft(sessId) {
  if (!sessId) return null;
  try {
    const raw = localStorage.getItem(TR_DRAFT_PREFIX + sessId);
    if (!raw) return null;
    const d = JSON.parse(raw);
    if (!d || !d.updatedAt || (Date.now() - d.updatedAt) > TR_DRAFT_MAX_AGE_MS) {
      localStorage.removeItem(TR_DRAFT_PREFIX + sessId);
      return null;
    }
    return d;
  } catch (e) {
    return null;
  }
}

function saveLocalTournamentDraft(draft) {
  if (!draft || !draft.sessionId) return;
  draft.updatedAt = Date.now();
  try {
    localStorage.setItem(TR_DRAFT_PREFIX + draft.sessionId, JSON.stringify(draft));
  } catch (e) { /* storage full */ }
}

function clearLocalTournamentDraft(sessId) {
  if (!sessId) return;
  try {
    localStorage.removeItem(TR_DRAFT_PREFIX + sessId);
  } catch (e) {}
}

function getAllLocalTournamentDrafts() {
  const drafts = [];
  try {
    const keysToRemove = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (!k || !k.startsWith(TR_DRAFT_PREFIX)) continue;
      const raw = localStorage.getItem(k);
      const d = raw ? JSON.parse(raw) : null;
      if (!d || !d.updatedAt || (Date.now() - d.updatedAt) > TR_DRAFT_MAX_AGE_MS) {
        keysToRemove.push(k);
      } else if (d.step !== 'setup') {
        drafts.push(d);
      }
    }
    keysToRemove.forEach(k => localStorage.removeItem(k));
  } catch (e) {}
  return drafts.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
}

function getTournamentDraftProgress(draft) {
  let done = 0;
  let total = 0;
  (draft?.rounds || []).forEach(rd => {
    (rd.matches || []).forEach(m => {
      total++;
      if (m.scoreA !== null && m.scoreA !== undefined && m.scoreB !== null && m.scoreB !== undefined) done++;
    });
  });
  return { done, total };
}

function openTournamentModal(sessId) {
  if (!guestId) {
    openWelcomeModal();
    return;
  }
  const sess = getOrSess(sessId);
  const existing = getLocalTournamentDraft(sessId);
  if (existing && existing.step !== 'setup') {
    _trState = existing;
    renderTournamentModal();
    openMo('mo-tournament');
    return;
  }
  if (!sess) return;

  const activeCourtIndices = (sess.courts || [])
    .map((_, i) => i)
    .filter(i => !(sess.disabledCourts || []).includes(i));
  const bookedIds = activeCourtIndices
    .flatMap(ci => (sess.courts[ci] || []).filter(Boolean));
  const uniqueIds = [...new Set(bookedIds)];
  const maxCourts = Math.max(1, activeCourtIndices.length);
  const courtsCount = Math.max(1, Math.min(maxCourts, Math.floor(uniqueIds.length / 4)));
  const courtNames = activeCourtIndices.map(ci => getCourtLabel(sess, ci));

  _trState = {
    sessionId: sess.id || sess.date,
    sessionDate: sess.date,
    sessionName: getSessionName(sess),
    step: 'setup',
    playTab: 'rounds',
    currentRound: 0,
    pointsPerRound: 24,
    roundsCount: getRecommendedAmericanoRounds(uniqueIds.length, courtsCount),
    roundsCustomized: false,
    courtsCount,
    maxCourts,
    availableCourtNames: courtNames,
    availablePlayerIds: uniqueIds,
    selectedPlayerIds: [...uniqueIds],
    players: [],
    rounds: [],
    saving: false,
    savedId: null,
  };
  renderTournamentModal();
  openMo('mo-tournament');
}

function trSetPoints(val) {
  if (!_trState || _trState.step !== 'setup') return;
  const n = Math.max(4, Math.min(99, parseInt(val, 10) || 24));
  _trState.pointsPerRound = n;
  renderTournamentModal();
}

function trStepPoints(delta) {
  if (!_trState || _trState.step !== 'setup') return;
  trSetPoints(_trState.pointsPerRound + delta);
}

function trStepRounds(delta) {
  if (!_trState || _trState.step !== 'setup') return;
  _trState.roundsCount = Math.max(1, Math.min(30, _trState.roundsCount + delta));
  _trState.roundsCustomized = true;
  renderTournamentModal();
}

function trStepCourts(delta) {
  if (!_trState || _trState.step !== 'setup') return;
  const maxAllowed = Math.max(1, Math.min(_trState.maxCourts, Math.floor(_trState.selectedPlayerIds.length / 4) || 1));
  _trState.courtsCount = Math.max(1, Math.min(maxAllowed, _trState.courtsCount + delta));
  if (!_trState.roundsCustomized) {
    _trState.roundsCount = getRecommendedAmericanoRounds(_trState.selectedPlayerIds.length, _trState.courtsCount);
  }
  renderTournamentModal();
}

function trTogglePlayer(pid) {
  if (!_trState || _trState.step !== 'setup') return;
  const set = new Set(_trState.selectedPlayerIds);
  if (set.has(pid)) set.delete(pid);
  else set.add(pid);
  _trState.selectedPlayerIds = _trState.availablePlayerIds.filter(id => set.has(id));
  const maxAllowed = Math.max(1, Math.min(_trState.maxCourts, Math.floor(_trState.selectedPlayerIds.length / 4) || 1));
  _trState.courtsCount = Math.max(1, Math.min(maxAllowed, Math.floor(_trState.selectedPlayerIds.length / 4) || 1));
  if (!_trState.roundsCustomized && _trState.selectedPlayerIds.length >= 4) {
    _trState.roundsCount = getRecommendedAmericanoRounds(_trState.selectedPlayerIds.length, _trState.courtsCount);
  }
  renderTournamentModal();
}

function trStartTournament() {
  if (!_trState) return;
  if (_trState.selectedPlayerIds.length < 4) {
    showToast(t('tournament.min_players_err'));
    return;
  }
  const players = _trState.selectedPlayerIds.map(pid => ({
    id: pid,
    name: tournamentPlayerDisplayName(pid, _trState.selectedPlayerIds),
    isGuest: pid.includes('|'),
  }));
  const courtNames = (_trState.availableCourtNames || []).slice(0, _trState.courtsCount);
  const rounds = generateAmericanoSchedule(_trState.selectedPlayerIds, _trState.courtsCount, _trState.roundsCount, courtNames);

  _trState.players = players;
  _trState.rounds = rounds;
  _trState.step = 'play';
  _trState.playTab = 'rounds';
  _trState.currentRound = 0;
  _trState.saving = false;
  _trState.savedId = null;

  saveLocalTournamentDraft(_trState);
  renderTournamentModal();
  renderSessions();
  if (isAdmin && document.getElementById('view-admin-plan')?.classList.contains('active')) renderAdminPlan();
}

function trSetPlayTab(tab) {
  if (!_trState) return;
  _trState.playTab = tab;
  saveLocalTournamentDraft(_trState);
  renderTournamentModal();
}

function trGoRound(idx) {
  if (!_trState) return;
  _trState.currentRound = Math.max(0, Math.min((_trState.rounds.length || 1) - 1, idx));
  saveLocalTournamentDraft(_trState);
  renderTournamentModal();
}

function trApplyMatchScore(roundIdx, matchIdx, side, rawVal) {
  if (!_trState || !_trState.rounds[roundIdx]) return;
  const m = _trState.rounds[roundIdx].matches[matchIdx];
  if (!m) return;
  const maxPts = _trState.pointsPerRound;
  if (rawVal === '' || rawVal === null || rawVal === undefined) {
    m.scoreA = null;
    m.scoreB = null;
  } else {
    let v = parseInt(rawVal, 10);
    if (Number.isNaN(v)) return;
    v = Math.max(0, Math.min(maxPts, v));
    if (side === 'A') {
      m.scoreA = v;
      m.scoreB = maxPts - v;
    } else {
      m.scoreB = v;
      m.scoreA = maxPts - v;
    }
  }
  saveLocalTournamentDraft(_trState);
  renderTournamentModal();
}

function trStepScore(roundIdx, matchIdx, side, delta) {
  if (!_trState || !_trState.rounds[roundIdx]) return;
  const m = _trState.rounds[roundIdx].matches[matchIdx];
  if (!m) return;
  const maxPts = _trState.pointsPerRound;
  const cur = side === 'A' ? m.scoreA : m.scoreB;
  const base = (cur === null || cur === undefined) ? Math.floor(maxPts / 2) : cur;
  trApplyMatchScore(roundIdx, matchIdx, side, Math.max(0, Math.min(maxPts, base + delta)));
}

function trResetMatchScore(roundIdx, matchIdx) {
  trApplyMatchScore(roundIdx, matchIdx, 'A', null);
}

function trRequestFinish() {
  if (!_trState) return;
  const prog = getTournamentDraftProgress(_trState);
  const openCount = prog.total - prog.done;
  const goSummary = () => {
    _trState.step = 'summary';
    saveLocalTournamentDraft(_trState);
    renderTournamentModal();
  };
  if (openCount > 0) {
    showConfirmModal(
      t('tournament.finish_early_title'),
      t('tournament.finish_early_desc').replace('{open}', openCount),
      `<i data-lucide="trophy"></i> ${t('tournament.finish_anyway')}`,
      'btn-pri',
      goSummary
    );
  } else {
    goSummary();
  }
}

function trRequestDiscard() {
  if (!_trState) return;
  showConfirmModal(
    t('tournament.discard_title'),
    t('tournament.discard_desc'),
    `<i data-lucide="trash-2"></i> ${t('tournament.discard_btn')}`,
    'btn-dan',
    () => {
      clearLocalTournamentDraft(_trState.sessionId);
      _trState = null;
      closeMo('mo-tournament');
      renderSessions();
      if (isAdmin && document.getElementById('view-admin-plan')?.classList.contains('active')) renderAdminPlan();
      if (document.getElementById('view-tournaments')?.classList.contains('active')) renderTournaments();
    }
  );
}

function trBackToEdit() {
  if (!_trState) return;
  _trState.step = 'play';
  saveLocalTournamentDraft(_trState);
  renderTournamentModal();
}

function trCloseWithoutSave() {
  if (!_trState) return;
  showConfirmModal(
    t('tournament.close_without_save_title'),
    t('tournament.close_without_save_desc'),
    `<i data-lucide="x"></i> ${t('tournament.close_without_save')}`,
    'btn-dan',
    () => {
      clearLocalTournamentDraft(_trState.sessionId);
      _trState = null;
      closeMo('mo-tournament');
      renderSessions();
      if (isAdmin && document.getElementById('view-admin-plan')?.classList.contains('active')) renderAdminPlan();
      if (document.getElementById('view-tournaments')?.classList.contains('active')) renderTournaments();
    }
  );
}

async function trSaveResult() {
  if (!_trState || _trState.saving) return;
  const prog = getTournamentDraftProgress(_trState);
  if (prog.done < 1) {
    showToast(t('tournament.finish_early_title'));
    return;
  }
  _trState.saving = true;
  renderTournamentModal();
  try {
    const payload = {
      sessionId: _trState.sessionId && !String(_trState.sessionId).startsWith('series_') ? _trState.sessionId : null,
      sessionDate: _trState.sessionDate,
      sessionName: _trState.sessionName,
      mode: 'americano',
      pointsPerRound: _trState.pointsPerRound,
      roundsCount: _trState.rounds.length,
      courtsCount: _trState.courtsCount,
      players: _trState.players,
      rounds: _trState.rounds,
    };
    const saved = await apiFetch('POST', '/tournaments', payload);
    const sid = _trState.sessionId;
    clearLocalTournamentDraft(sid);
    await loadState();
    _trState = null;
    closeMo('mo-tournament');
    renderSessions();
    if (document.getElementById('view-my-history')?.classList.contains('active')) renderMyHistory();
    if (isAdmin && document.getElementById('view-admin-plan')?.classList.contains('active')) renderAdminPlan();
    if (document.getElementById('view-tournaments')?.classList.contains('active')) renderTournaments();
    showToast(t('tournament.saved_toast'));
    if (saved && saved.id) {
      openTournamentResult(saved.id);
    }
  } catch (e) {
    if (_trState) {
      _trState.saving = false;
      renderTournamentModal();
    }
    showToast('⚠️ ' + (e.message || t('tournament.save_failed')));
  }
}

function renderTournamentPodiumHtml(standings) {
  const top3 = (standings || []).slice(0, 3);
  if (!top3.length) return '';
  const medalFor = (rank) => rank === 1 ? '🥇' : (rank === 2 ? '🥈' : (rank === 3 ? '🥉' : `#${rank}`));
  return `<div class="tr-podium">
    ${top3.map(row => `
      <div class="tr-podium-slot rank-${Math.min(3, row.rank)}">
        <span class="tr-podium-medal" aria-hidden="true">${medalFor(row.rank)}</span>
        <span class="tr-podium-name" title="${esc(row.name)}">${esc(row.name)}</span>
        <span class="tr-podium-pts">${row.points} ${esc(t('tournament.col_points'))}</span>
      </div>
    `).join('')}
  </div>`;
}

function renderTournamentStandingsTableHtml(standings, captionText) {
  const list = standings || [];
  const hasUnevenGames = list.length > 1 && new Set(list.map(r => r.played)).size > 1;
  const rows = list.map(r => {
    const isMe = guestId && baseId(r.playerId) === guestId && !r.isGuest;
    const diffStr = r.diff > 0 ? `+${r.diff}` : `${r.diff}`;
    return `<tr class="${isMe ? 'tr-row-me' : ''}">
      <td>${r.rank}</td>
      <td class="tr-col-name" title="${esc(r.name)}">${esc(r.name)}</td>
      <td class="tr-pts-strong">${r.points}</td>
      <td>${diffStr}</td>
      <td>${r.wins}-${r.draws}-${r.losses}</td>
      <td>${r.played}</td>
      ${hasUnevenGames ? `<td>${Number(r.avg || 0).toFixed(1)}</td>` : ''}
    </tr>`;
  }).join('');

  return `<div class="tr-table-wrap" tabindex="0" role="region" aria-label="${esc(captionText)}">
    <table class="tr-table">
      <caption class="tr-visually-hidden">${esc(captionText)}</caption>
      <thead>
        <tr>
          <th scope="col">${esc(t('tournament.col_rank'))}</th>
          <th scope="col" class="tr-col-name">${esc(t('tournament.col_player'))}</th>
          <th scope="col">${esc(t('tournament.col_points'))}</th>
          <th scope="col">${esc(t('tournament.col_diff'))}</th>
          <th scope="col">${esc(t('tournament.col_wdl'))}</th>
          <th scope="col">${esc(t('tournament.col_played'))}</th>
          ${hasUnevenGames ? `<th scope="col">${esc(t('tournament.col_avg'))}</th>` : ''}
        </tr>
      </thead>
      <tbody>${rows}</tbody>
    </table>
  </div>`;
}

function renderTournamentReadOnlyRoundsHtml(rounds, players) {
  const nameMap = new Map((players || []).map(p => [p.id, p.name]));
  return `<div class="tr-summary-rounds">${(rounds || []).map(rd => `
    <div class="tr-match-card">
      <div class="tr-match-head">
        <span class="court-mixer-title">${esc(t('tournament.round_label').replace('{n}', rd.round))}</span>
      </div>
      ${(rd.matches || []).map(m => {
        const scored = m.scoreA !== null && m.scoreA !== undefined && m.scoreB !== null && m.scoreB !== undefined;
        const aNames = (m.teamA || []).map(id => esc(nameMap.get(id) || '?')).join(' & ');
        const bNames = (m.teamB || []).map(id => esc(nameMap.get(id) || '?')).join(' & ');
        return `<div class="tr-match-head" style="padding:4px 0;border-top:1px solid oklch(from var(--tx) l c h / .06)">
          <div style="min-width:0;flex:1">
            <div class="txxs txm">${esc(m.courtName || `Court ${(m.courtIndex || 0) + 1}`)}</div>
            <div class="txsm" style="font-weight:600">${aNames} <span class="txm">${esc(t('teams.vs'))}</span> ${bNames}</div>
          </div>
          <span class="tr-score-readonly">${scored ? `${m.scoreA} : ${m.scoreB}` : esc(t('tournament.open_badge'))}</span>
        </div>`;
      }).join('')}
      ${(rd.bench || []).length > 0 ? `<div class="txxs txm">${esc(t('teams.bench'))}: ${(rd.bench || []).map(id => esc(nameMap.get(id) || '?')).join(', ')}</div>` : ''}
    </div>
  `).join('')}</div>`;
}

function renderTournamentModal() {
  const titleEl = document.getElementById('mo-tournament-title');
  const subEl = document.getElementById('mo-tournament-subtitle');
  const bodyEl = document.getElementById('mo-tournament-body');
  const footEl = document.getElementById('mo-tournament-foot');
  if (!_trState || !bodyEl || !footEl) return;

  if (_trState.step === 'setup') {
    if (titleEl) titleEl.textContent = t('tournament.modal_title');
    if (subEl) subEl.textContent = t('tournament.setup_subtitle');
    const selCount = _trState.selectedPlayerIds.length;
    const cycleLen = getExactWhistCycleLen(selCount, _trState.courtsCount);
    let hintText = t('tournament.balanced_hint');
    if (cycleLen > 0 && _trState.roundsCount <= cycleLen) hintText = t('tournament.perfect_whist_hint');
    else if (cycleLen > 0 && _trState.roundsCount > cycleLen) hintText = t('tournament.multi_cycle_hint');

    const presets = [16, 21, 24, 32];
    const maxCourtsAllowed = Math.max(1, Math.min(_trState.maxCourts, Math.floor(selCount / 4) || 1));

    bodyEl.innerHTML = `
      <div class="tr-setup-section">
        <div class="tr-setup-row">
          <div>
            <div class="tr-setup-label">${esc(t('tournament.points_label'))}</div>
            <div class="txxs txm">${esc(t('tournament.points_hint'))}</div>
          </div>
          <div class="ios-stepper">
            <button type="button" class="ios-stepper-btn" onclick="trStepPoints(-1)" aria-label="-1"><i data-lucide="minus"></i></button>
            <input type="number" id="tr-points-input" class="ios-stepper-val" min="4" max="99" value="${_trState.pointsPerRound}" onchange="trSetPoints(this.value)">
            <button type="button" class="ios-stepper-btn" onclick="trStepPoints(1)" aria-label="+1"><i data-lucide="plus"></i></button>
          </div>
        </div>
        <div class="tr-preset-pills">
          ${presets.map(p => `<button type="button" class="tr-preset-pill${_trState.pointsPerRound === p ? ' active' : ''}" onclick="trSetPoints(${p})">${p}</button>`).join('')}
        </div>
      </div>

      <div class="tr-setup-section">
        <div class="tr-setup-row">
          <div class="tr-setup-label">${esc(t('tournament.rounds_label'))}</div>
          <div class="ios-stepper">
            <button type="button" class="ios-stepper-btn" onclick="trStepRounds(-1)" aria-label="-1"><i data-lucide="minus"></i></button>
            <input type="number" id="tr-rounds-input" class="ios-stepper-val" min="1" max="30" value="${_trState.roundsCount}" readonly>
            <button type="button" class="ios-stepper-btn" onclick="trStepRounds(1)" aria-label="+1"><i data-lucide="plus"></i></button>
          </div>
        </div>
        <div class="tr-setup-row">
          <div class="tr-setup-label">${esc(t('tournament.courts_label'))}</div>
          <div class="ios-stepper">
            <button type="button" class="ios-stepper-btn" onclick="trStepCourts(-1)" aria-label="-1" ${_trState.courtsCount <= 1 ? 'disabled' : ''}><i data-lucide="minus"></i></button>
            <input type="number" id="tr-courts-input" class="ios-stepper-val" min="1" max="${maxCourtsAllowed}" value="${_trState.courtsCount}" readonly>
            <button type="button" class="ios-stepper-btn" onclick="trStepCourts(1)" aria-label="+1" ${_trState.courtsCount >= maxCourtsAllowed ? 'disabled' : ''}><i data-lucide="plus"></i></button>
          </div>
        </div>
      </div>

      <div class="tr-setup-section">
        <div class="tr-setup-row">
          <div class="tr-setup-label">${esc(t('tournament.players_label'))}</div>
          <span class="badge bg-neu">${esc(t('tournament.players_selected').replace('{count}', selCount))}</span>
        </div>
        <div class="tr-player-grid">
          ${_trState.availablePlayerIds.map(pid => {
            const checked = _trState.selectedPlayerIds.includes(pid);
            const label = tournamentPlayerDisplayName(pid, _trState.availablePlayerIds);
            return `<button type="button" class="tr-player-toggle${checked ? ' checked' : ''}" onclick="trTogglePlayer('${pid}')" aria-pressed="${checked ? 'true' : 'false'}">
              <span class="tr-check">${checked ? '<i data-lucide="check" style="width:12px;height:12px"></i>' : ''}</span>
              <span class="tr-pname">${esc(label)}</span>
            </button>`;
          }).join('')}
        </div>
      </div>

      <div class="tr-info-hint">
        <i data-lucide="sparkles"></i>
        <span>${selCount < 4 ? esc(t('tournament.min_players_err')) : esc(hintText)}</span>
      </div>
    `;

    footEl.innerHTML = `
      <button type="button" class="btn btn-sec" onclick="closeMo('mo-tournament')">${esc(t('modal.cancel'))}</button>
      <button type="button" class="btn btn-pri" id="tr-start-confirm-btn" onclick="trStartTournament()" ${selCount < 4 ? 'disabled' : ''}>
        <i data-lucide="play"></i> ${esc(t('tournament.start_action'))}
      </button>
    `;
    lucide.createIcons();
    return;
  }

  if (_trState.step === 'play') {
    const prog = getTournamentDraftProgress(_trState);
    if (titleEl) titleEl.textContent = `${t('tournament.modal_title')} · ${_trState.pointsPerRound} ${t('tournament.col_points')}`;
    if (subEl) subEl.textContent = `${_trState.sessionName || fmtD(_trState.sessionDate)} · ${t('tournament.scored_progress').replace('{done}', prog.done).replace('{total}', prog.total)}`;

    const tabsHtml = `
      <div class="seg-tabs seg-tabs-full" role="tablist">
        <button type="button" class="seg-tab${_trState.playTab === 'rounds' ? ' active' : ''}" role="tab" aria-selected="${_trState.playTab === 'rounds' ? 'true' : 'false'}" onclick="trSetPlayTab('rounds')">
          <i data-lucide="list-ordered"></i> <span>${esc(t('tournament.tab_rounds'))}</span>
        </button>
        <button type="button" class="seg-tab${_trState.playTab === 'standings' ? ' active' : ''}" role="tab" aria-selected="${_trState.playTab === 'standings' ? 'true' : 'false'}" onclick="trSetPlayTab('standings')">
          <i data-lucide="trophy"></i> <span>${esc(t('tournament.tab_standings'))}</span>
        </button>
      </div>
    `;

    if (_trState.playTab === 'standings') {
      const standings = computeAmericanoStandings(_trState.players, _trState.rounds);
      bodyEl.innerHTML = tabsHtml + renderTournamentPodiumHtml(standings) + renderTournamentStandingsTableHtml(standings, t('tournament.tab_standings'));
    } else {
      const rd = _trState.rounds[_trState.currentRound];
      const nameMap = new Map(_trState.players.map(p => [p.id, p.name]));
      const pillsHtml = `<div class="tr-round-strip" role="tablist">
        ${_trState.rounds.map((r, i) => {
          const allDone = (r.matches || []).length > 0 && r.matches.every(m => m.scoreA !== null && m.scoreB !== null);
          return `<button type="button" class="tr-round-pill${i === _trState.currentRound ? ' active' : ''}${allDone ? ' done' : ''}" onclick="trGoRound(${i})">
            ${esc(t('tournament.round_short').replace('{n}', r.round))}
            ${allDone ? '<i data-lucide="check" style="width:12px;height:12px"></i>' : ''}
          </button>`;
        }).join('')}
      </div>`;

      const playerChip = (pid) => {
        const isMe = guestId && baseId(pid) === guestId && !pid.includes('|');
        const p = S.players.find(x => x.id === baseId(pid));
        const iconName = p ? playerIcon(p, pid.includes('|')) : 'user';
        return `<div class="court-mixer-player${isMe ? ' me' : ''}">
          <div class="av" style="width:22px;height:22px;font-size:10px;flex-shrink:0"><i data-lucide="${iconName}" style="width:12px;height:12px"></i></div>
          <span class="court-mixer-player-name">${esc(nameMap.get(pid) || '?')}</span>
        </div>`;
      };

      const matchesHtml = (rd?.matches || []).map((m, mi) => {
        const scored = m.scoreA !== null && m.scoreB !== null;
        return `<div class="tr-match-card${scored ? ' scored' : ''}">
          <div class="tr-match-head">
            <span class="court-mixer-title"><i data-lucide="map-pin" style="width:12px;height:12px"></i> ${esc(m.courtName)}</span>
            <div class="flex items-c g2">
              <span class="txxs txm">${esc(t('tournament.sum_hint').replace('{points}', _trState.pointsPerRound))}</span>
              ${scored ? `<button type="button" class="btn-icon-sm btn-sec" onclick="trResetMatchScore(${_trState.currentRound},${mi})" title="${esc(t('tournament.reset_score'))}" aria-label="${esc(t('tournament.reset_score'))}"><i data-lucide="rotate-ccw" style="width:14px;height:14px"></i></button>` : ''}
            </div>
          </div>
          <div class="court-mixer-pair">${(m.teamA || []).map(playerChip).join('')}</div>
          <div class="court-mixer-divider"><span class="court-mixer-vs-pill">${esc(t('teams.vs'))}</span></div>
          <div class="court-mixer-pair">${(m.teamB || []).map(playerChip).join('')}</div>
          <div class="tr-score-row">
            <div class="tr-score-ctrl">
              <button type="button" class="tr-score-step" onclick="trStepScore(${_trState.currentRound},${mi},'A',-1)" aria-label="Team A -1">−</button>
              <input type="text" inputmode="numeric" pattern="[0-9]*" class="tr-score-input" id="tr-score-${_trState.currentRound}-${mi}-a" value="${scored ? m.scoreA : ''}" placeholder="–" onchange="trApplyMatchScore(${_trState.currentRound},${mi},'A',this.value)" aria-label="Team A">
              <button type="button" class="tr-score-step" onclick="trStepScore(${_trState.currentRound},${mi},'A',1)" aria-label="Team A +1">+</button>
            </div>
            <div class="tr-score-sum">:</div>
            <div class="tr-score-ctrl">
              <button type="button" class="tr-score-step" onclick="trStepScore(${_trState.currentRound},${mi},'B',-1)" aria-label="Team B -1">−</button>
              <input type="text" inputmode="numeric" pattern="[0-9]*" class="tr-score-input" id="tr-score-${_trState.currentRound}-${mi}-b" value="${scored ? m.scoreB : ''}" placeholder="–" onchange="trApplyMatchScore(${_trState.currentRound},${mi},'B',this.value)" aria-label="Team B">
              <button type="button" class="tr-score-step" onclick="trStepScore(${_trState.currentRound},${mi},'B',1)" aria-label="Team B +1">+</button>
            </div>
          </div>
        </div>`;
      }).join('');

      const benchHtml = (rd?.bench || []).length > 0 ? `<div class="court-mixer-bench">
        <div class="court-mixer-bench-title"><i data-lucide="clock" style="width:12px;height:12px"></i> ${esc(t('teams.bench'))} (${rd.bench.length})</div>
        <div class="court-mixer-bench-list">${rd.bench.map(playerChip).join('')}</div>
      </div>` : '';

      const navHtml = `<div class="tr-round-nav">
        <button type="button" class="btn btn-sec btn-sm" onclick="trGoRound(${_trState.currentRound - 1})" ${_trState.currentRound <= 0 ? 'disabled' : ''}>
          <i data-lucide="chevron-left"></i> ${esc(t('tournament.prev_round'))}
        </button>
        <span class="txsm" style="font-weight:700">${esc(t('tournament.round_label').replace('{n}', rd?.round || 1))}</span>
        <button type="button" class="btn btn-sec btn-sm" onclick="trGoRound(${_trState.currentRound + 1})" ${_trState.currentRound >= _trState.rounds.length - 1 ? 'disabled' : ''}>
          ${esc(t('tournament.next_round'))} <i data-lucide="chevron-right"></i>
        </button>
      </div>`;

      bodyEl.innerHTML = tabsHtml + pillsHtml + navHtml + matchesHtml + benchHtml;
    }

    footEl.innerHTML = `<div class="tr-mo-foot-split">
      <button type="button" class="btn btn-dan btn-sm" onclick="trRequestDiscard()"><i data-lucide="trash-2"></i> ${esc(t('tournament.discard_btn'))}</button>
      <div class="tr-mo-foot-right">
        <button type="button" class="btn btn-pri btn-sm" id="tr-finish-btn" onclick="trRequestFinish()"><i data-lucide="flag"></i> ${esc(t('tournament.finish_btn'))}</button>
      </div>
    </div>`;
    lucide.createIcons();
    return;
  }

  // Summary step
  if (titleEl) titleEl.textContent = t('tournament.summary_title');
  if (subEl) subEl.textContent = `${_trState.sessionName || fmtD(_trState.sessionDate)} · ${t('tournament.meta_summary').replace('{points}', _trState.pointsPerRound).replace('{rounds}', _trState.rounds.length).replace('{players}', _trState.players.length)}`;
  const standings = computeAmericanoStandings(_trState.players, _trState.rounds);
  const prog = getTournamentDraftProgress(_trState);

  bodyEl.innerHTML = `
    <div class="tr-notice-box">
      <i data-lucide="info" style="width:16px;height:16px;color:var(--gld);flex-shrink:0;margin-top:1px"></i>
      <span>${esc(t('tournament.local_notice'))}</span>
    </div>
    ${renderTournamentPodiumHtml(standings)}
    ${renderTournamentStandingsTableHtml(standings, t('tournament.summary_title'))}
    ${renderTournamentReadOnlyRoundsHtml(_trState.rounds, _trState.players)}
  `;

  footEl.innerHTML = `<div class="tr-mo-foot-split">
    <button type="button" class="btn btn-sec btn-sm" onclick="trBackToEdit()" ${_trState.saving ? 'disabled' : ''}>
      <i data-lucide="pencil"></i> ${esc(t('tournament.edit_scores_btn'))}
    </button>
    <div class="tr-mo-foot-right">
      <button type="button" class="btn btn-sec btn-sm" id="tr-close-nosave-btn" onclick="trCloseWithoutSave()" ${_trState.saving ? 'disabled' : ''}>
        ${esc(t('tournament.close_without_save'))}
      </button>
      <button type="button" class="btn btn-pri btn-sm" id="tr-save-result-btn" onclick="trSaveResult()" ${(_trState.saving || prog.done < 1) ? 'disabled' : ''}>
        <i data-lucide="save"></i> ${esc(t('tournament.save_result_btn'))}
      </button>
    </div>
  </div>`;
  lucide.createIcons();
}

function openSessionTournaments(sessId) {
  const list = getTournamentsForSession(sessId);
  if (!list.length) return;
  _trResultCtx = { list, index: 0, tab: 'standings' };
  renderTournamentResultModal();
  openMo('mo-tournament-result');
}

function openTournamentResult(tournamentId) {
  const tr = (S.tournaments || []).find(x => x.id === tournamentId);
  if (!tr) return;
  const list = tr.sessionId ? getTournamentsForSession(tr.sessionId) : [tr];
  const idx = Math.max(0, list.findIndex(x => x.id === tournamentId));
  _trResultCtx = { list: list.length ? list : [tr], index: idx, tab: 'standings' };
  renderTournamentResultModal();
  openMo('mo-tournament-result');
}

function trResSelectIndex(idx) {
  _trResultCtx.index = Math.max(0, Math.min(_trResultCtx.list.length - 1, idx));
  renderTournamentResultModal();
}

function trResSetTab(tab) {
  _trResultCtx.tab = tab;
  renderTournamentResultModal();
}

function renderTournamentResultModal() {
  const bodyEl = document.getElementById('mo-tr-res-body');
  const footEl = document.getElementById('mo-tr-res-foot');
  const titleEl = document.getElementById('mo-tr-res-title');
  const tr = _trResultCtx.list[_trResultCtx.index];
  if (!tr || !bodyEl || !footEl) return;

  if (titleEl) titleEl.textContent = tr.sessionName || t('tournament.result_title');

  const switcherHtml = _trResultCtx.list.length > 1 ? `<div class="tr-saved-selector">
    ${_trResultCtx.list.map((item, i) => `<button type="button" class="tr-preset-pill${i === _trResultCtx.index ? ' active' : ''}" onclick="trResSelectIndex(${i})">
      ${esc(t('tournament.tournament_number').replace('{n}', i + 1))}
    </button>`).join('')}
  </div>` : '';

  const metaHtml = `<div class="tr-archive-meta">
    <span class="badge bg-neu"><i data-lucide="calendar" style="width:11px;height:11px"></i> ${esc(fmtD(tr.sessionDate))}</span>
    <span class="badge bg-neu">${esc(t('tournament.meta_summary').replace('{points}', tr.pointsPerRound).replace('{rounds}', tr.roundsCount).replace('{players}', (tr.players || []).length))}</span>
    ${tr.createdByName ? `<span class="badge bg-sec">${esc(t('tournament.saved_by').replace('{name}', tr.createdByName))}</span>` : ''}
  </div>`;

  const tabsHtml = `<div class="seg-tabs seg-tabs-full" role="tablist">
    <button type="button" class="seg-tab${_trResultCtx.tab === 'standings' ? ' active' : ''}" role="tab" aria-selected="${_trResultCtx.tab === 'standings' ? 'true' : 'false'}" onclick="trResSetTab('standings')">
      <i data-lucide="trophy"></i> <span>${esc(t('tournament.tab_standings'))}</span>
    </button>
    <button type="button" class="seg-tab${_trResultCtx.tab === 'rounds' ? ' active' : ''}" role="tab" aria-selected="${_trResultCtx.tab === 'rounds' ? 'true' : 'false'}" onclick="trResSetTab('rounds')">
      <i data-lucide="list-ordered"></i> <span>${esc(t('tournament.tab_rounds'))}</span>
    </button>
  </div>`;

  const contentHtml = _trResultCtx.tab === 'rounds'
    ? renderTournamentReadOnlyRoundsHtml(tr.rounds, tr.players)
    : (renderTournamentPodiumHtml(tr.standings) + renderTournamentStandingsTableHtml(tr.standings, t('tournament.result_title')));

  bodyEl.innerHTML = switcherHtml + metaHtml + tabsHtml + contentHtml;

  footEl.innerHTML = `<div class="tr-mo-foot-split">
    ${isAdmin ? `<button type="button" class="btn btn-dan btn-sm" id="tr-res-delete-btn" onclick="confirmDeleteTournament('${tr.id}')"><i data-lucide="trash-2"></i> ${esc(t('misc.delete'))}</button>` : '<span></span>'}
    <div class="tr-mo-foot-right">
      <button type="button" class="btn-nav" onclick="closeMo('mo-tournament-result');showView('tournaments')"><i data-lucide="arrow-up-right"></i> ${esc(t('tournament.open_archive_btn'))}</button>
      <button type="button" class="btn btn-sec btn-sm" onclick="closeMo('mo-tournament-result')">${esc(t('modal.close'))}</button>
    </div>
  </div>`;
  lucide.createIcons();
}

function confirmDeleteTournament(tournamentId) {
  if (!isAdmin) return;
  showConfirmModal(
    t('tournament.delete_title'),
    t('tournament.delete_desc'),
    `<i data-lucide="trash-2"></i> ${t('misc.delete')}`,
    'btn-dan',
    async () => {
      try {
        await apiFetch('DELETE', '/tournaments/' + tournamentId);
        closeMo('mo-tournament-result');
        await loadState();
        renderSessions();
        if (document.getElementById('view-my-history')?.classList.contains('active')) renderMyHistory();
        if (document.getElementById('view-admin-plan')?.classList.contains('active')) renderAdminPlan();
        renderTournaments();
        showToast(t('tournament.deleted_toast'));
      } catch (e) {
        showToast('⚠️ ' + (e.message || t('misc.save_failed')));
      }
    }
  );
}

function setTournamentsTab(tab) {
  _tournamentsTab = tab === 'overall' ? 'overall' : 'results';
  ['results', 'overall'].forEach(key => {
    const btn = document.getElementById('tournaments-tab-' + key);
    if (btn) {
      btn.classList.toggle('active', key === _tournamentsTab);
      btn.setAttribute('aria-selected', key === _tournamentsTab ? 'true' : 'false');
    }
  });
  renderTournaments();
}

function computeOverallTournamentLeaderboard() {
  const map = new Map();
  const playerMap = new Map((S.players || []).map(p => [p.id, p]));
  (S.tournaments || []).forEach(tr => {
    (tr.standings || []).forEach(row => {
      if (row.isGuest || String(row.playerId).includes('|')) return;
      const pid = row.playerId;
      if (!map.has(pid)) {
        const liveP = playerMap.get(pid);
        map.set(pid, {
          playerId: pid,
          name: liveP ? liveP.name : row.name,
          tournaments: 0,
          wins: 0,
          points: 0,
          played: 0,
          diff: 0,
        });
      }
      const agg = map.get(pid);
      agg.tournaments += 1;
      if (row.rank === 1) agg.wins += 1;
      agg.points += Number(row.points || 0);
      agg.played += Number(row.played || 0);
      agg.diff += Number(row.diff || 0);
    });
  });

  const list = [...map.values()].map(r => ({
    ...r,
    avg: r.played > 0 ? Math.round((r.points / r.played) * 100) / 100 : 0,
  }));
  list.sort((a, b) => {
    if (b.points !== a.points) return b.points - a.points;
    if (b.wins !== a.wins) return b.wins - a.wins;
    if (b.diff !== a.diff) return b.diff - a.diff;
    return a.name.localeCompare(b.name);
  });

  let rank = 0;
  let prev = '';
  return list.map((row, idx) => {
    const sig = `${row.points}|${row.wins}|${row.diff}`;
    if (sig !== prev) { rank = idx + 1; prev = sig; }
    return { ...row, rank };
  });
}

function renderTournaments() {
  const bannerEl = document.getElementById('tournaments-draft-banner');
  const contentEl = document.getElementById('tournaments-content');
  if (!contentEl) return;

  if (bannerEl) {
    const drafts = getAllLocalTournamentDrafts();
    bannerEl.innerHTML = drafts.map(d => {
      const prog = getTournamentDraftProgress(d);
      return `<div class="tr-draft-banner mb2">
        <div>
          <div style="font-weight:700;font-size:var(--text-sm)">${esc(t('tournament.active_draft_title'))}</div>
          <div class="txxs txm">${esc(d.sessionName || fmtD(d.sessionDate))} · ${esc(t('tournament.scored_progress').replace('{done}', prog.done).replace('{total}', prog.total))}</div>
        </div>
        <button type="button" class="btn btn-ok btn-sm" onclick="openTournamentModal('${d.sessionId}')">
          <i data-lucide="play"></i> ${esc(t('tournament.resume_btn').replace('{done}', prog.done).replace('{total}', prog.total))}
        </button>
      </div>`;
    }).join('');
  }

  const list = Array.isArray(S.tournaments) ? S.tournaments : [];
  if (!list.length) {
    contentEl.innerHTML = `<div class="card p8 txcenter">
      <div style="margin-bottom:var(--sp3)"><i data-lucide="trophy" style="width:42px;height:42px;color:var(--txm)"></i></div>
      <h2 class="sec-title mb2">${esc(t('tournament.archive_empty_title'))}</h2>
      <p class="txsm txm mb4">${esc(t('tournament.archive_empty_desc'))}</p>
      <button type="button" class="btn-nav" onclick="showView('sessions')"><i data-lucide="arrow-right"></i> ${esc(t('tournament.go_to_sessions'))}</button>
    </div>`;
    lucide.createIcons();
    return;
  }

  if (_tournamentsTab === 'overall') {
    const overall = computeOverallTournamentLeaderboard();
    const rows = overall.map(r => {
      const isMe = guestId && r.playerId === guestId;
      const diffStr = r.diff > 0 ? `+${r.diff}` : `${r.diff}`;
      return `<tr class="${isMe ? 'tr-row-me' : ''}">
        <td>${r.rank}</td>
        <td class="tr-col-name" title="${esc(r.name)}">${esc(r.name)}</td>
        <td>${r.tournaments}</td>
        <td>${r.wins}</td>
        <td class="tr-pts-strong">${r.points}</td>
        <td>${Number(r.avg || 0).toFixed(1)}</td>
        <td>${diffStr}</td>
      </tr>`;
    }).join('');

    contentEl.innerHTML = `<div class="tr-table-wrap" tabindex="0" role="region" aria-label="${esc(t('tournament.archive_tab_overall'))}">
      <table class="tr-table">
        <caption class="tr-visually-hidden">${esc(t('tournament.archive_tab_overall'))}</caption>
        <thead>
          <tr>
            <th scope="col">${esc(t('tournament.col_rank'))}</th>
            <th scope="col" class="tr-col-name">${esc(t('tournament.col_player'))}</th>
            <th scope="col">${esc(t('tournament.col_tournaments'))}</th>
            <th scope="col">${esc(t('tournament.col_wins'))}</th>
            <th scope="col">${esc(t('tournament.col_points'))}</th>
            <th scope="col">${esc(t('tournament.col_avg'))}</th>
            <th scope="col">${esc(t('tournament.col_diff'))}</th>
          </tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>
    </div>`;
    lucide.createIcons();
    return;
  }

  contentEl.innerHTML = `<div class="tr-archive-list">${list.map(tr => {
    const top3 = (tr.standings || []).slice(0, 3);
    const medalFor = (rank) => rank === 1 ? '🥇' : (rank === 2 ? '🥈' : (rank === 3 ? '🥉' : `#${rank}`));
    return `<div class="tr-archive-card">
      <div class="tr-archive-head">
        <div style="min-width:0">
          <div style="font-weight:700;font-size:var(--text-base)">${esc(tr.sessionName || fmtD(tr.sessionDate))}</div>
          <div class="tr-archive-meta">
            <span class="badge bg-neu">${esc(fmtD(tr.sessionDate))}</span>
            <span class="badge bg-neu">${esc(t('tournament.meta_summary').replace('{points}', tr.pointsPerRound).replace('{rounds}', tr.roundsCount).replace('{players}', (tr.players || []).length))}</span>
          </div>
        </div>
        ${isAdmin ? `<button type="button" class="fin-act-btn btn-dan" onclick="confirmDeleteTournament('${tr.id}')" title="${esc(t('misc.delete'))}" aria-label="${esc(t('misc.delete'))}"><i data-lucide="trash-2"></i></button>` : ''}
      </div>
      <div class="tr-podium-mini">
        ${top3.map(row => `<span class="tr-podium-chip rank-${Math.min(3, row.rank)}">
          <span aria-hidden="true">${medalFor(row.rank)}</span>
          <span>${esc(row.name)}</span>
          <strong>${row.points}</strong>
        </span>`).join('')}
      </div>
      <div class="tr-archive-foot">
        <span class="txxs txm">${tr.createdByName ? esc(t('tournament.saved_by').replace('{name}', tr.createdByName)) : ''}</span>
        <button type="button" class="btn btn-sec btn-sm" onclick="openTournamentResult('${tr.id}')"><i data-lucide="eye"></i> ${esc(t('tournament.details_btn'))}</button>
      </div>
    </div>`;
  }).join('')}</div>`;
  lucide.createIcons();
}
```

---

## 4. Test- & Verifikationsplan

### 4.1 Schnelle Syntax- & Build-Checks
```bash
php -l api.php && ./scripts/sync-build.sh --check
```

### 4.2 Gezielte Playwright-Tests (auszuführen in `tests/`)
```bash
cd tests && npx playwright test americano-tournament.spec.js --project=chromium
cd tests && npx playwright test ios-pwa.spec.js --project=ios
cd tests && npx playwright test basic-flows.spec.js --project=chromium
```

### 4.3 Neuer E2E-Test: `tests/americano-tournament.spec.js`
Erstelle `tests/americano-tournament.spec.js` mit folgenden 3 Testfällen (ohne `waitForTimeout`, mit `page.on('pageerror', ...)` Assertion):
1. **8 Spieler / 2 Courts — exakter Whist-Spielplan, Auto-Komplement, Reload-Auto-Save & Beenden ohne Speichern**:
   - Reset DB, Admin + 7 Spieler anlegen, Session für morgen mit 2 voll besetzten Courts (8 Spieler) erstellen.
   - Als Admin auf `#view-sessions` den Button `Turnier starten` klicken.
   - Prüfen: `#tr-points-input` hat Wert `24`, `#tr-rounds-input` hat Wert `7`, `#tr-courts-input` hat Wert `2`, 8 Spieler sind ausgewählt.
   - `Turnier starten` (`#tr-start-confirm-btn`) klicken.
   - Im Browser-Kontext den Draft aus `localStorage` auslesen und **mathematisch prüfen**:
     - Exakt 7 Runden × 2 Matches = 14 Matches.
     - Alle `8 * 7 / 2 = 28` Spieler-Paare spielen **exakt 1× als Partner** zusammen und **exakt 2× als Gegner** gegeneinander.
     - Keine doppelte Ansetzung desselben Spielers in derselben Runde.
   - Im Match 0 der Runde 1 `15` in `#tr-score-0-0-a` eintragen → prüfen, dass `#tr-score-0-0-b` automatisch `9` zeigt.
   - `page.reload()` → prüfen, dass der Button auf der Session-Karte `Turnier fortsetzen (1/14)` zeigt und nach Klick das Ergebnis `15`/`9` weiterhin vorhanden ist.
   - `#tr-finish-btn` klicken → Bestätigungsmodal für offene Matches bestätigen → `#tr-close-nosave-btn` klicken und bestätigen → prüfen, dass `GET /api.php/tournaments` `[]` liefert und der lokale Draft entfernt ist.
2. **4 Spieler / 1 Court als normaler Spieler (kein Admin) — Speichern, Server-Neuberechnung & Abruf an allen Orten**:
   - Reset DB, Admin + 3 Spieler anlegen, Session für morgen mit 1 vollem Court (4 Spieler) anlegen, als normaler Spieler einloggen.
   - Turnier mit `16` Punkten (Preset-Pill `16`) und `3` Runden starten, alle 3 Matches ausfüllen, abschließen und `Ergebnis speichern` (`#tr-save-result-btn`) klicken (`POST /api.php/tournaments` → Status `201`).
   - Prüfen: `#mo-tournament-result` öffnet sich; die serverseitig berechneten `standings` stimmen exakt mit den eingetragenen Punkten überein.
   - Modal schließen und Abrufbarkeit prüfen:
     - Dashboard Session-Karte (`#view-sessions`): goldener Button `Turnier-Ergebnis` sichtbar und öffnet Modal.
     - Buchungen (`#view-my-history`): Button `Ergebnis` sichtbar.
     - Archiv (`#nav-tournaments` → `#view-tournaments`): Karte im Tab `Ergebnisse` sichtbar + Spieler im Tab `Gesamtrangliste` sichtbar.
   - Als Admin einloggen → im Sessionplaner (`#view-admin-plan`) den goldenen Button `Ergebnis` sehen und öffnen.
3. **Berechtigungen (Löschen nur Admin) & saubere Konsole**:
   - Als normaler Spieler `DELETE /api.php/tournaments/:id` aufrufen → erwartet HTTP `401`.
   - Im `#mo-tournament-result` prüfen, dass `#tr-res-delete-btn` für normale Spieler **nicht** sichtbar ist.
   - Als Admin `#mo-tournament-result` öffnen → `#tr-res-delete-btn` klicken → Confirm-Modal bestätigen → prüfen, dass `GET /api.php/tournaments` wieder `[]` liefert.
   - Keine `pageerror`s in allen 3 Tests.

### 4.4 Abschluss-Checkliste für den Builder
- [x] Alle Akzeptanzkriterien (AC 1–AC 9) erfüllt?
- [x] Keine `console.log` oder `var_dump` Debug-Reste im Code?
- [x] Alle neuen UI-Texte über `t('key')` bzw. `data-i18n` in allen 6 Sprachen vorhanden?
- [x] `php -l api.php` und `./scripts/sync-build.sh --check` grün?
- [x] Alle 3 gezielten Playwright-Befehle laufen grün ohne Console-Errors?
- [x] Spec-Status oben auf `done` gesetzt und Datei von `specs/backlog/` nach `specs/done/` verschoben?
