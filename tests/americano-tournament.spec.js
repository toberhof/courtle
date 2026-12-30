import { test, expect } from '@playwright/test';

const ADMIN_PIN = '1234';
const PLAYER_PIN = '2222';

function tomorrowDateStr() {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  return d.toISOString().split('T')[0];
}

async function createPlayersAndSession(request, count) {
  await request.post('/api.php/test-reset');

  const adminRes = await request.post('/api.php/players', {
    data: { name: 'Admin Max', pin: ADMIN_PIN },
  });
  expect(adminRes.status()).toBe(201);
  const admin = await adminRes.json();

  const authRes = await request.post('/api.php/auth', {
    data: { player_id: admin.id, pin: ADMIN_PIN },
  });
  expect(authRes.ok()).toBeTruthy();
  const adminAuth = await authRes.json();
  const H = { 'Content-Type': 'application/json', 'X-Token': adminAuth.token };

  await request.put('/api.php/config', {
    headers: H,
    data: { cost: '12', courts: '2', team_name: 'Americano Club' },
  });

  const players = [admin];
  for (let i = 2; i <= count; i++) {
    const res = await request.post('/api.php/players', {
      headers: H,
      data: { name: `Spieler ${i}`, pin: PLAYER_PIN },
    });
    expect(res.status()).toBe(201);
    players.push(await res.json());
  }

  const numCourts = Math.floor(count / 4);
  const courts = [];
  for (let c = 0; c < numCourts; c++) {
    courts.push(players.slice(c * 4, c * 4 + 4).map(p => p.id));
  }

  const date = tomorrowDateStr();
  const sessRes = await request.put(`/api.php/sessions/${date}`, {
    headers: H,
    data: {
      name: 'Americano Abend',
      courts,
      courtNames: numCourts === 2 ? ['Center Court', 'Court Ost'] : ['Center Court'],
    },
  });
  expect(sessRes.ok()).toBeTruthy();
  const sess = await sessRes.json();

  return { admin, adminToken: adminAuth.token, players, sess, date };
}

async function loginInBrowser(page, token, playerId) {
  await page.goto('/');
  await page.waitForLoadState('networkidle');
  await page.evaluate(({ tok, pid }) => {
    localStorage.setItem('_tok', tok);
    localStorage.setItem('_guestId', pid);
  }, { tok: token, pid: playerId });
  await page.reload();
  await page.waitForLoadState('networkidle');
  await expect(page.locator('#view-sessions')).toBeVisible();
  await expect(page.locator('#welcome-overlay')).not.toHaveClass(/open/);
  await expect(page.locator('#setup-overlay')).not.toHaveClass(/open/);
}

test.describe('Americano Tournament Mode', () => {
  test('1. 8 players / 2 courts — exact Whist schedule, auto-complement, reload auto-save & close without saving', async ({ page, request }) => {
    const pageErrors = [];
    page.on('pageerror', err => pageErrors.push(err.message));

    const { admin, adminToken, players, sess } = await createPlayersAndSession(request, 8);
    await loginInBrowser(page, adminToken, admin.id);

    // Start button appears on next session card
    const startBtn = page.locator('#view-sessions .sc.next-up button:has-text("Turnier starten")');
    await expect(startBtn).toBeVisible();
    await startBtn.click();

    const modal = page.locator('#mo-tournament');
    await expect(modal).toHaveClass(/open/);

    // Verify simplified default setup configuration for 8 players / 2 courts
    await expect(page.locator('#tr-points-input')).toHaveValue('24');
    await expect(page.locator('#tr-rounds-input')).toHaveValue('7');
    await expect(page.locator('#tr-setup-roster')).toContainText('8 Spieler');
    await expect(page.locator('#tr-setup-roster')).toContainText('2 Courts');
    await expect(page.locator('#tr-courts-input')).toHaveCount(0);
    await expect(modal.locator('.tr-player-toggle')).toHaveCount(0);

    // Start tournament
    await page.click('#tr-start-confirm-btn');
    await expect(modal.locator('.tr-round-pill')).toHaveCount(7);

    // Reshuffle pairings button is visible before first score is entered
    const reshuffleBtn = page.locator('#tr-reshuffle-btn');
    await expect(reshuffleBtn).toBeVisible();
    const sessId = sess.id || sess.date;
    const round1Sig = async () => page.evaluate((sid) => {
      const d = JSON.parse(localStorage.getItem('courtle_americano_draft_' + sid));
      return d.rounds[0].matches.map(m => [m.teamA.slice().sort().join('+'), m.teamB.slice().sort().join('+')].sort().join('v')).sort().join('|');
    }, sessId);
    const sigBefore = await round1Sig();
    await reshuffleBtn.click();
    const sigAfter1 = await round1Sig();
    expect(sigAfter1).not.toBe(sigBefore);
    await reshuffleBtn.click();

    // Verify exact Whist schedule in localStorage draft after reshuffling
    const draft = await page.evaluate((sid) => {
      const raw = localStorage.getItem('courtle_americano_draft_' + sid);
      return raw ? JSON.parse(raw) : null;
    }, sessId);

    expect(draft).not.toBeNull();
    expect(draft.rounds).toHaveLength(7);
    const totalMatches = draft.rounds.reduce((sum, r) => sum + r.matches.length, 0);
    expect(totalMatches).toBe(14);

    // Mathematically verify: all 28 pairs partner exactly 1x and oppose exactly 2x
    const partnerCount = new Map();
    const opponentCount = new Map();
    const pairKey = (a, b) => (a < b ? `${a}|${b}` : `${b}|${a}`);

    for (const rd of draft.rounds) {
      expect(rd.matches).toHaveLength(2);
      const roundPlayers = new Set();
      for (const m of rd.matches) {
        expect(m.teamA).toHaveLength(2);
        expect(m.teamB).toHaveLength(2);
        for (const p of [...m.teamA, ...m.teamB]) {
          expect(roundPlayers.has(p)).toBe(false);
          roundPlayers.add(p);
        }
        const pkA = pairKey(m.teamA[0], m.teamA[1]);
        const pkB = pairKey(m.teamB[0], m.teamB[1]);
        partnerCount.set(pkA, (partnerCount.get(pkA) || 0) + 1);
        partnerCount.set(pkB, (partnerCount.get(pkB) || 0) + 1);

        for (const a of m.teamA) {
          for (const b of m.teamB) {
            const ok = pairKey(a, b);
            opponentCount.set(ok, (opponentCount.get(ok) || 0) + 1);
          }
        }
      }
      expect(roundPlayers.size).toBe(8);
    }

    const ids = players.map(p => p.id);
    let pairChecks = 0;
    for (let i = 0; i < ids.length; i++) {
      for (let j = i + 1; j < ids.length; j++) {
        pairChecks++;
        const k = pairKey(ids[i], ids[j]);
        expect(partnerCount.get(k)).toBe(1);
        expect(opponentCount.get(k)).toBe(2);
      }
    }
    expect(pairChecks).toBe(28);

    // Tap score tile for Team A in round 1 match 0 -> pick 15 -> auto-complement sets Team B to 9
    await page.click('#tr-score-0-0-a');
    const scorePicker = page.locator('#mo-tr-score-picker');
    await expect(scorePicker).toHaveClass(/open/);
    await scorePicker.locator('.tr-score-opt[data-points="15"]').click();
    await expect(scorePicker).not.toHaveClass(/open/);
    await expect(page.locator('#tr-score-0-0-a')).toHaveText('15');
    await expect(page.locator('#tr-score-0-0-b')).toHaveText('9');
    // Reshuffle button disappears once a score has been recorded
    await expect(page.locator('#tr-reshuffle-btn')).toHaveCount(0);

    // Reload and verify auto-save persistence with round-based resume label
    await page.reload();
    const resumeBtn = page.locator('#view-sessions .sc.next-up button:has-text("Turnier fortsetzen (Runde 1/7)")');
    await expect(resumeBtn).toBeVisible();
    await resumeBtn.click();
    await expect(page.locator('#mo-tournament')).toHaveClass(/open/);
    await expect(page.locator('#tr-score-0-0-a')).toHaveText('15');
    await expect(page.locator('#tr-score-0-0-b')).toHaveText('9');

    // On Round 1 (not last, not all scored), footer shows Next Round CTA instead of Finish
    await expect(page.locator('#tr-footer-next-btn')).toBeVisible();
    await expect(page.locator('#tr-finish-btn')).toHaveCount(0);
    await page.click('#tr-footer-next-btn');
    await expect(page.locator('#mo-tournament-title')).toContainText('Runde 2 / 7');

    // Switch to Standings tab -> Finish button appears for early finish & full table shown (no podium)
    await page.click('#mo-tournament button[role="tab"]:has-text("Tabelle")');
    await expect(page.locator('#mo-tournament .tr-podium')).toHaveCount(0);
    await expect(page.locator('#mo-tournament .tr-table tbody tr')).toHaveCount(8);
    await expect(page.locator('#tr-finish-btn')).toBeVisible();

    // Finish early -> confirm open matches -> verify full 8-row summary table immediately -> close without saving
    await page.click('#tr-finish-btn');
    await expect(page.locator('#mo-confirm')).toHaveClass(/open/);
    await page.click('#mo-confirm-btn');

    await expect(page.locator('#mo-tournament .tr-podium')).toHaveCount(0);
    await expect(page.locator('#mo-tournament .tr-table tbody tr')).toHaveCount(8);
    await expect(page.locator('#tr-close-nosave-btn')).toBeVisible();
    await page.click('#tr-close-nosave-btn');
    await expect(page.locator('#mo-confirm')).toHaveClass(/open/);
    await page.click('#mo-confirm-btn');

    await expect(page.locator('#mo-tournament')).not.toHaveClass(/open/);
    const draftAfter = await page.evaluate((sid) => localStorage.getItem('courtle_americano_draft_' + sid), sessId);
    expect(draftAfter).toBeNull();

    const apiTournaments = await (await request.get('/api.php/tournaments')).json();
    expect(apiTournaments).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('2. 4 players / 1 court as regular player — save, server recompute & view everywhere', async ({ page, request }) => {
    const pageErrors = [];
    page.on('pageerror', err => pageErrors.push(err.message));

    const { adminToken, players } = await createPlayersAndSession(request, 4);
    const regularPlayer = players[1];

    // Login as regular non-admin player
    const pAuth = await (await request.post('/api.php/auth', {
      data: { player_id: regularPlayer.id, pin: PLAYER_PIN },
    })).json();
    await loginInBrowser(page, pAuth.token, regularPlayer.id);

    // Start tournament
    await page.click('#view-sessions .sc.next-up button:has-text("Turnier starten")');
    await expect(page.locator('#mo-tournament')).toHaveClass(/open/);

    // Select 16 points preset & verify 3 recommended rounds
    await page.click('#mo-tournament .tr-preset-pill:has-text("16")');
    await expect(page.locator('#tr-points-input')).toHaveValue('16');
    await expect(page.locator('#tr-rounds-input')).toHaveValue('3');

    await page.click('#tr-start-confirm-btn');

    // Fill all 3 rounds (1 match each) using tap score picker
    const scoresA = [10, 12, 8];
    const scorePicker = page.locator('#mo-tr-score-picker');
    for (let r = 0; r < 3; r++) {
      await page.click(`#tr-score-${r}-0-a`);
      await expect(scorePicker).toHaveClass(/open/);
      await scorePicker.locator(`.tr-score-opt[data-points="${scoresA[r]}"]`).click();
      await expect(scorePicker).not.toHaveClass(/open/);
      await expect(page.locator(`#tr-score-${r}-0-a`)).toHaveText(String(scoresA[r]));
      await expect(page.locator(`#tr-score-${r}-0-b`)).toHaveText(String(16 - scoresA[r]));
      if (r < 2) {
        await expect(page.locator('#tr-footer-next-btn')).toBeVisible();
        await expect(page.locator('#tr-finish-btn')).toHaveCount(0);
        await page.click('#tr-footer-next-btn');
      }
    }

    // Finish tournament on final round (no confirm modal since all 3 matches are scored)
    await expect(page.locator('#tr-finish-btn')).toBeVisible();
    await page.click('#tr-finish-btn');
    await expect(page.locator('#tr-save-result-btn')).toBeVisible();

    const [saveRes] = await Promise.all([
      page.waitForResponse(resp => resp.url().includes('/tournaments') && resp.request().method() === 'POST'),
      page.click('#tr-save-result-btn'),
    ]);
    expect(saveRes.status()).toBe(201);
    const savedTournament = await saveRes.json();

    // Verify server recomputed standings sum matches 3 * 16 * 2 = 96 total player-points
    const totalPlayerPoints = savedTournament.standings.reduce((acc, s) => acc + s.points, 0);
    expect(totalPlayerPoints).toBe(96);
    expect(savedTournament.standings).toHaveLength(4);

    // Result viewer modal opens automatically
    const resModal = page.locator('#mo-tournament-result');
    await expect(resModal).toHaveClass(/open/);
    await expect(resModal.locator('.tr-table tbody tr')).toHaveCount(4);

    // Close modal & check dashboard session card gold button
    await page.click('#mo-tournament-result .mo-close');
    await expect(resModal).not.toHaveClass(/open/);
    const dashResultBtn = page.locator('#view-sessions .sc.next-up button:has-text("Turnier-Ergebnis")');
    await expect(dashResultBtn).toBeVisible();
    await dashResultBtn.click();
    await expect(resModal).toHaveClass(/open/);
    await page.click('#mo-tournament-result .mo-close');

    // Tournaments menu item is hidden (feature rolled out gradually via Bookings)
    await expect(page.locator('#nav-tournaments')).toHaveCount(0);
    await expect(page.locator('#bnav-tournaments')).toHaveCount(0);

    // Check My Bookings (#view-my-history) — participating player sees Turnier-Ergebnis button
    const isMobile = await page.locator('#bottom-nav').isVisible();
    await page.click(isMobile ? '#bnav-my-history' : '#nav-my-history');
    await expect(page.locator('#view-my-history')).toHaveClass(/active/);
    const bookingResultBtn = page.locator('#view-my-history button:has-text("Turnier-Ergebnis")');
    await expect(bookingResultBtn).toBeVisible();
    await bookingResultBtn.click();
    await expect(resModal).toHaveClass(/open/);
    await expect(resModal.locator('.tr-table tbody tr')).toHaveCount(4);
    await expect(resModal.locator('button:has-text("Im Turnier-Archiv öffnen")')).toHaveCount(0);

    // Switch to Rounds tab and verify tabs are never squished and 2-row scoreboard cards render cleanly
    await resModal.locator('button[role="tab"]:has-text("Runden")').click();
    const tabsBox = await resModal.locator('.seg-tabs').boundingBox();
    expect(tabsBox).not.toBeNull();
    expect(tabsBox.height).toBeGreaterThanOrEqual(32);
    await expect(resModal.locator('.tr-ro-round')).toHaveCount(3);
    await expect(resModal.locator('.tr-ro-match')).toHaveCount(3);
    await expect(resModal.locator('.tr-ro-team.win')).toHaveCount(2);
    await expect(resModal.locator('.tr-ro-team.lose')).toHaveCount(2);
    const roOverflows = await page.evaluate(() =>
      [...document.querySelectorAll('#mo-tournament-result .tr-ro-team')].some(el => el.scrollWidth > el.clientWidth + 1)
    );
    expect(roOverflows).toBe(false);
    await page.click('#mo-tournament-result .mo-close');

    // Non-participating player (Spieler 5) must NOT see the result button
    const p5Res = await request.post('/api.php/players', {
      headers: { 'Content-Type': 'application/json', 'X-Token': adminToken },
      data: { name: 'Spieler 5', pin: PLAYER_PIN },
    });
    expect(p5Res.status()).toBe(201);
    const p5 = await p5Res.json();
    const p5Auth = await (await request.post('/api.php/auth', {
      data: { player_id: p5.id, pin: PLAYER_PIN },
    })).json();
    await loginInBrowser(page, p5Auth.token, p5.id);
    await expect(page.locator('#view-sessions button:has-text("Turnier-Ergebnis")')).toHaveCount(0);
    await page.click(isMobile ? '#bnav-my-history' : '#nav-my-history');
    await expect(page.locator('#view-my-history')).toHaveClass(/active/);
    await expect(page.locator('#view-my-history button:has-text("Turnier-Ergebnis")')).toHaveCount(0);

    // Login as Admin and check Admin Session Planner (#view-admin-plan)
    await loginInBrowser(page, adminToken, players[0].id);
    await page.evaluate(() => { showView('admin-plan'); });
    await expect(page.locator('#view-admin-plan')).toHaveClass(/active/);
    const planResultBtn = page.locator('#view-admin-plan .plan-actions-left button:has-text("Ergebnis")');
    await expect(planResultBtn).toBeVisible();
    await planResultBtn.click();
    await expect(resModal).toHaveClass(/open/);

    expect(pageErrors).toEqual([]);
  });

  test('3. Permissions: only admins may delete saved tournaments', async ({ page, request }) => {
    const pageErrors = [];
    page.on('pageerror', err => pageErrors.push(err.message));

    const { admin, adminToken, players, sess, date } = await createPlayersAndSession(request, 4);
    const regularPlayer = players[1];
    const pAuth = await (await request.post('/api.php/auth', {
      data: { player_id: regularPlayer.id, pin: PLAYER_PIN },
    })).json();

    // Create tournament via API as regular player
    const createRes = await request.post('/api.php/tournaments', {
      headers: { 'Content-Type': 'application/json', 'X-Token': pAuth.token },
      data: {
        sessionId: sess.id,
        sessionDate: date,
        sessionName: 'Americano Abend',
        mode: 'americano',
        pointsPerRound: 24,
        courtsCount: 1,
        players: players.map(p => ({ id: p.id, name: p.name, isGuest: false })),
        rounds: [
          {
            round: 1,
            matches: [{
              courtIndex: 0,
              courtName: 'Center Court',
              teamA: [players[0].id, players[1].id],
              teamB: [players[2].id, players[3].id],
              scoreA: 14,
              scoreB: 10,
            }],
            bench: [],
          },
        ],
      },
    });
    expect(createRes.status()).toBe(201);
    const created = await createRes.json();

    // Regular player cannot delete via API (401)
    const delPlayerRes = await request.delete(`/api.php/tournaments/${created.id}`, {
      headers: { 'X-Token': pAuth.token },
    });
    expect(delPlayerRes.status()).toBe(401);

    // Regular player does not see delete button in modal
    await loginInBrowser(page, pAuth.token, regularPlayer.id);
    await page.click('#view-sessions .sc.next-up button:has-text("Turnier-Ergebnis")');
    await expect(page.locator('#mo-tournament-result')).toHaveClass(/open/);
    await expect(page.locator('#tr-res-delete-btn')).toHaveCount(0);

    // Admin sees delete button and can delete tournament
    await loginInBrowser(page, adminToken, admin.id);
    await page.click('#view-sessions .sc.next-up button:has-text("Turnier-Ergebnis")');
    await expect(page.locator('#mo-tournament-result')).toHaveClass(/open/);
    await expect(page.locator('#tr-res-delete-btn')).toBeVisible();
    await page.click('#tr-res-delete-btn');
    await expect(page.locator('#mo-confirm')).toHaveClass(/open/);

    await Promise.all([
      page.waitForResponse(resp => resp.url().includes(`/tournaments/${created.id}`) && resp.request().method() === 'DELETE'),
      page.click('#mo-confirm-btn'),
    ]);

    await expect(page.locator('#mo-tournament-result')).not.toHaveClass(/open/);
    const afterList = await (await request.get('/api.php/tournaments')).json();
    expect(afterList).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('4. Mobile one-screen layout & score picker grid (390×664)', async ({ page, request }) => {
    const pageErrors = [];
    page.on('pageerror', err => pageErrors.push(err.message));

    await page.setViewportSize({ width: 390, height: 664 });
    const { admin, adminToken } = await createPlayersAndSession(request, 8);
    await loginInBrowser(page, adminToken, admin.id);

    await page.click('#view-sessions .sc.next-up button:has-text("Turnier starten")');
    await expect(page.locator('#mo-tournament')).toHaveClass(/open/);
    await page.click('#tr-start-confirm-btn');

    const modal = page.locator('#mo-tournament');
    await expect(modal).toHaveClass(/tr-play-mode/);
    await expect(modal.locator('.tr-court-card')).toHaveCount(2);
    await expect(page.locator('#tr-reshuffle-btn')).toBeVisible();

    // Zero horizontal overflow & both courts + footer fit inside 664px without scrolling
    const metrics = await page.evaluate(() => {
      const body = document.getElementById('mo-tournament-body');
      const foot = document.getElementById('mo-tournament-foot');
      const cards = [...document.querySelectorAll('#mo-tournament .tr-court-card')];
      const footRect = foot.getBoundingClientRect();
      return {
        bodyHorizOverflow: body.scrollWidth > body.clientWidth + 1,
        bodyVertOverflow: body.scrollHeight > body.clientHeight + 2,
        cardOverflows: cards.map(c => c.scrollWidth > c.clientWidth + 1),
        footBottom: footRect.bottom,
        vpHeight: window.innerHeight,
      };
    });
    expect(metrics.bodyHorizOverflow).toBe(false);
    expect(metrics.cardOverflows).toEqual([false, false]);
    expect(metrics.bodyVertOverflow).toBe(false);
    expect(metrics.footBottom).toBeLessThanOrEqual(metrics.vpHeight);

    // Tap Team A score -> 25 options (0..24) -> pick 17 -> auto-complement sets Team B to 7
    await page.click('#tr-score-0-0-a');
    const scorePicker = page.locator('#mo-tr-score-picker');
    await expect(scorePicker).toHaveClass(/open/);
    await expect(scorePicker.locator('.tr-score-opt')).toHaveCount(25);
    await scorePicker.locator('.tr-score-opt[data-points="17"]').click();
    await expect(scorePicker).not.toHaveClass(/open/);
    await expect(page.locator('#tr-score-0-0-a')).toHaveText('17');
    await expect(page.locator('#tr-score-0-0-b')).toHaveText('7');

    // Reopen via Team B -> tap Reset -> both return to '–'
    await page.click('#tr-score-0-0-b');
    await expect(scorePicker).toHaveClass(/open/);
    await expect(page.locator('#tr-sp-reset-btn')).toBeVisible();
    await page.click('#tr-sp-reset-btn');
    await expect(scorePicker).not.toHaveClass(/open/);
    await expect(page.locator('#tr-score-0-0-a')).toHaveText('–');
    await expect(page.locator('#tr-score-0-0-b')).toHaveText('–');

    expect(pageErrors).toEqual([]);
  });

  test('5. Top 4 / Low 4 Finalrunde (single + mini3 Wh(4)) & Gruppen-Schutz', async ({ page, request }) => {
    const pageErrors = [];
    page.on('pageerror', err => pageErrors.push(err.message));

    const { admin, adminToken, sess } = await createPlayersAndSession(request, 8);
    const sessId = sess.id || sess.date;
    await loginInBrowser(page, adminToken, admin.id);

    await page.click('#view-sessions .sc.next-up button:has-text("Turnier starten")');
    await expect(page.locator('#mo-tournament')).toHaveClass(/open/);
    await expect(page.locator('#tr-points-input')).toHaveValue('24');
    await expect(page.locator('#tr-rounds-input')).toHaveValue('7');

    // Step rounds down from 7 to 2 for fast deterministic prelims
    const roundsMinusBtn = page.locator('#tr-rounds-input').locator('..').locator('button[onclick="trStepRounds(-1)"]');
    for (let i = 0; i < 5; i++) {
      await roundsMinusBtn.click();
    }
    await expect(page.locator('#tr-rounds-input')).toHaveValue('2');
    await page.click('#tr-start-confirm-btn');

    // Score both prelim rounds strictly within [6, 18] so max prelim gap <= 24 < 48
    const scorePicker = page.locator('#mo-tr-score-picker');
    const prelimScoresA = [[18, 16], [18, 14]];
    for (let r = 0; r < 2; r++) {
      for (let m = 0; m < 2; m++) {
        await page.click(`#tr-score-${r}-${m}-a`);
        await expect(scorePicker).toHaveClass(/open/);
        await scorePicker.locator(`.tr-score-opt[data-points="${prelimScoresA[r][m]}"]`).click();
        await expect(scorePicker).not.toHaveClass(/open/);
      }
      if (r === 0) await page.click('#tr-footer-next-btn');
    }

    // Finish prelims -> verify Finalrunde promo button on Summary
    await page.click('#tr-finish-btn');
    await expect(page.locator('#tr-add-finals-btn')).toBeVisible();

    // Open finals-setup -> verify mini3 default (16 pts) and 2 groups of 4
    await page.click('#tr-add-finals-btn');
    await expect(page.locator('#tr-finals-fmt-mini3')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#tr-finals-points-input')).toHaveValue('16');
    await expect(page.locator('.tr-finals-group-card')).toHaveCount(2);
    await expect(page.locator('.tr-finals-group-card').nth(0).locator('.tr-finals-group-player')).toHaveCount(4);
    await expect(page.locator('.tr-finals-group-card').nth(1).locator('.tr-finals-group-player')).toHaveCount(4);

    // Compute exact prelim standings inside browser to match groups deterministically
    const prelimGroups = await page.evaluate((sid) => {
      const d = JSON.parse(localStorage.getItem('courtle_americano_draft_' + sid));
      const st = computeAmericanoStandings(d.players, d.rounds);
      return {
        top4: st.slice(0, 4).map(r => r.playerId),
        low4: st.slice(4, 8).map(r => r.playerId),
      };
    }, sessId);

    // Test 1-match Final format (24 pts): 1.+4. vs 2.+3. & 5.+8. vs 6.+7.
    await page.click('#tr-finals-fmt-single');
    await expect(page.locator('#tr-finals-points-input')).toHaveValue('24');
    await page.click('#tr-start-finals-btn');
    await expect(page.locator('#mo-tournament .tr-round-pill')).toHaveCount(3);
    await expect(page.locator('#mo-tournament .tr-round-pill.final')).toHaveCount(1);
    await expect(page.locator('#mo-tournament .tr-round-pill.final')).toHaveText('F');

    const singleDraft = await page.evaluate((sid) => JSON.parse(localStorage.getItem('courtle_americano_draft_' + sid)), sessId);
    const singleRound = singleDraft.rounds[2];
    expect(singleRound.stage).toBe('final');
    expect(singleRound.pointsPerRound).toBe(24);
    const sortPair = (arr) => [...arr].sort();
    expect(sortPair(singleRound.matches[0].teamA)).toEqual(sortPair([prelimGroups.top4[0], prelimGroups.top4[3]]));
    expect(sortPair(singleRound.matches[0].teamB)).toEqual(sortPair([prelimGroups.top4[1], prelimGroups.top4[2]]));
    expect(sortPair(singleRound.matches[1].teamA)).toEqual(sortPair([prelimGroups.low4[0], prelimGroups.low4[3]]));
    expect(sortPair(singleRound.matches[1].teamB)).toEqual(sortPair([prelimGroups.low4[1], prelimGroups.low4[2]]));

    // Remove final round before scoring -> returns to Summary with 2 prelim rounds
    await expect(page.locator('#tr-remove-finals-btn')).toBeVisible();
    await page.click('#tr-remove-finals-btn');
    await expect(page.locator('#tr-add-finals-btn')).toBeVisible();
    const afterRemove = await page.evaluate((sid) => JSON.parse(localStorage.getItem('courtle_americano_draft_' + sid)), sessId);
    expect(afterRemove.rounds).toHaveLength(2);

    // Re-add using default mini3 (16 pts) -> exact Wh(4) inside each group
    await page.click('#tr-add-finals-btn');
    await expect(page.locator('#tr-finals-fmt-mini3')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#tr-finals-points-input')).toHaveValue('16');
    await page.click('#tr-start-finals-btn');
    await expect(page.locator('#mo-tournament .tr-round-pill')).toHaveCount(5);
    await expect(page.locator('#mo-tournament .tr-round-pill.final')).toHaveCount(3);
    await expect(page.locator('#mo-tournament .tr-court-pill.final-top')).toHaveCount(1);
    await expect(page.locator('#mo-tournament .tr-court-pill.final-low')).toHaveCount(1);

    const miniDraft = await page.evaluate((sid) => JSON.parse(localStorage.getItem('courtle_americano_draft_' + sid)), sessId);
    const pairKey = (a, b) => (a < b ? `${a}|${b}` : `${b}|${a}`);
    for (let g = 0; g < 2; g++) {
      const grpIds = g === 0 ? prelimGroups.top4 : prelimGroups.low4;
      const partnerCounts = new Map();
      for (let f = 0; f < 3; f++) {
        const m = miniDraft.rounds[2 + f].matches[g];
        expect(m.group).toBe(g + 1);
        for (const team of [m.teamA, m.teamB]) {
          const k = pairKey(team[0], team[1]);
          partnerCounts.set(k, (partnerCounts.get(k) || 0) + 1);
        }
      }
      expect(partnerCounts.size).toBe(6);
      for (const count of partnerCounts.values()) expect(count).toBe(1);
      for (let i = 0; i < 4; i++) {
        for (let j = i + 1; j < 4; j++) {
          expect(partnerCounts.get(pairKey(grpIds[i], grpIds[j]))).toBe(1);
        }
      }
    }

    // Score all 3 final rounds (0..16 picker): top4[3] gets 0 in all 3, low4[0] gets 16 in all 3
    for (let f = 0; f < 3; f++) {
      const rIdx = 2 + f;
      const rd = miniDraft.rounds[rIdx];
      // Court 1 (Top 4): top4[3] gets 0 pts
      const top4InA = rd.matches[0].teamA.includes(prelimGroups.top4[3]);
      await page.click(`#tr-score-${rIdx}-0-${top4InA ? 'a' : 'b'}`);
      await expect(scorePicker).toHaveClass(/open/);
      if (f === 0) {
        await expect(scorePicker.locator('.tr-score-opt')).toHaveCount(17);
      }
      await scorePicker.locator('.tr-score-opt[data-points="0"]').click();
      await expect(scorePicker).not.toHaveClass(/open/);

      // Court 2 (Low 4): low4[0] gets 16 pts
      const low4InA = rd.matches[1].teamA.includes(prelimGroups.low4[0]);
      await page.click(`#tr-score-${rIdx}-1-${low4InA ? 'a' : 'b'}`);
      await expect(scorePicker).toHaveClass(/open/);
      await scorePicker.locator('.tr-score-opt[data-points="16"]').click();
      await expect(scorePicker).not.toHaveClass(/open/);

      if (f < 2) await page.click('#tr-footer-next-btn');
    }

    // Finish -> Summary displays Gruppen-Schutz dividers & save sends mixed 24/16 rounds
    await page.click('#tr-finish-btn');
    await expect(page.locator('#mo-tournament .tr-group-divider')).toHaveCount(2);
    await expect(page.locator('#mo-tournament .tr-standing-row')).toHaveCount(8);

    const [saveRes] = await Promise.all([
      page.waitForResponse(resp => resp.url().includes('/tournaments') && resp.request().method() === 'POST'),
      page.click('#tr-save-result-btn'),
    ]);
    expect(saveRes.status()).toBe(201);
    const saved = await saveRes.json();

    // Verify server recomputed Gruppen-Schutz
    const top4Standing = saved.standings.slice(0, 4);
    const low4Standing = saved.standings.slice(4, 8);
    expect(top4Standing.every(r => r.finalGroup === 1)).toBe(true);
    expect(low4Standing.every(r => r.finalGroup === 2)).toBe(true);
    expect(top4Standing.map(r => r.playerId).sort()).toEqual([...prelimGroups.top4].sort());
    expect(low4Standing.map(r => r.playerId).sort()).toEqual([...prelimGroups.low4].sort());
    expect(top4Standing.every(r => r.rank >= 1 && r.rank <= 4)).toBe(true);
    expect(low4Standing.every(r => r.rank >= 5 && r.rank <= 8)).toBe(true);

    const top4Victim = saved.standings.find(r => r.playerId === prelimGroups.top4[3]);
    const low4Scorer = saved.standings.find(r => r.playerId === prelimGroups.low4[0]);
    expect(low4Scorer.points).toBeGreaterThan(top4Victim.points);
    expect(top4Victim.rank).toBeLessThanOrEqual(4);
    expect(low4Scorer.rank).toBeGreaterThanOrEqual(5);

    // Result modal displays 2 group dividers + 8 rows, and 5 round cards (3 final) without overflow
    const resModal = page.locator('#mo-tournament-result');
    await expect(resModal).toHaveClass(/open/);
    await expect(resModal.locator('.tr-group-divider')).toHaveCount(2);
    await expect(resModal.locator('.tr-standing-row')).toHaveCount(8);

    await resModal.locator('button[role="tab"]:has-text("Runden")').click();
    await expect(resModal.locator('.tr-ro-round')).toHaveCount(5);
    await expect(resModal.locator('.tr-ro-round.final')).toHaveCount(3);
    const roOverflows = await page.evaluate(() =>
      [...document.querySelectorAll('#mo-tournament-result .tr-ro-team')].some(el => el.scrollWidth > el.clientWidth + 1)
    );
    expect(roOverflows).toBe(false);

    expect(pageErrors).toEqual([]);
  });
});
