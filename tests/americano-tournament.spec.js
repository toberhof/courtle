import { test, expect } from '@playwright/test';

const ADMIN_PIN = '1234';
const PLAYER_PIN = '2222';

function tomorrowDateStr() {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  return d.toISOString().split('T')[0];
}

async function createPlayersAndSession(request, count, { enableTournaments = true } = {}) {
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

  const cfgData = { cost: '12', courts: '2', team_name: 'Americano Club' };
  if (enableTournaments) cfgData.tournaments_enabled = '1';
  await request.put('/api.php/config', {
    headers: H,
    data: cfgData,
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

    // Verify simplified default setup configuration (roster banner removed)
    await expect(page.locator('#tr-points-input')).toHaveValue('24');
    await expect(page.locator('#tr-rounds-input')).toHaveValue('7');
    await expect(page.locator('#tr-setup-roster')).toHaveCount(0);
    await expect(page.locator('#tr-courts-input')).toHaveCount(0);
    await expect(modal.locator('.tr-player-toggle')).toHaveCount(0);

    // Verify Round 1 preview & shuffle button on Page 1 (with animation)
    const setupPreview = page.locator('#tr-setup-preview');
    const setupShuffleBtn = page.locator('#tr-setup-shuffle-btn');
    await expect(setupPreview).toBeVisible();
    await expect(setupShuffleBtn).toBeVisible();
    await expect(setupPreview.locator('.tr-preview-court')).toHaveCount(2);
    await expect(setupPreview.locator('.tr-preview-player')).toHaveCount(8);

    const readPreviewSig = () => page.evaluate(() =>
      [...document.querySelectorAll('#tr-setup-preview-courts .tr-preview-court')].map(card =>
        [...card.querySelectorAll('.tr-preview-team')].map(team =>
          [...team.querySelectorAll('.tr-preview-player span')].map(el => el.textContent.trim()).sort().join('+')
        ).sort().join('v')
      ).sort().join('|')
    );
    const previewSigBefore = await readPreviewSig();
    await setupShuffleBtn.click();
    await page.waitForTimeout(260);
    const previewSigAfter = await readPreviewSig();
    expect(previewSigAfter).not.toBe(previewSigBefore);
    await expect(setupPreview).not.toHaveClass(/shuffling/);

    // Start tournament -> Round 1 matches exact shuffled preview & no reshuffle button in Play mode
    await page.click('#tr-start-confirm-btn');
    await expect(modal.locator('.tr-round-pill')).toHaveCount(7);
    await expect(page.locator('#tr-reshuffle-btn')).toHaveCount(0);

    const sessId = sess.id || sess.date;
    const draft = await page.evaluate((sid) => {
      const raw = localStorage.getItem('courtle_americano_draft_' + sid);
      return raw ? JSON.parse(raw) : null;
    }, sessId);
    const startedR1Sig = await page.evaluate((sid) => {
      const d = JSON.parse(localStorage.getItem('courtle_americano_draft_' + sid));
      const nm = new Map(d.players.map(p => [p.id, p.name]));
      return d.rounds[0].matches.map(m =>
        [m.teamA.map(id => nm.get(id)).sort().join('+'), m.teamB.map(id => nm.get(id)).sort().join('+')].sort().join('v')
      ).sort().join('|');
    }, sessId);
    expect(startedR1Sig).toBe(previewSigAfter);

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

    // Non-participating player (Spieler 5) must NOT see result, tournament start, or Court Mixer buttons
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
    await expect(page.locator('#view-sessions button:has-text("Turnier starten")')).toHaveCount(0);
    await expect(page.locator('#view-sessions button:has-text("Court Mixer")')).toHaveCount(0);
    await page.click(isMobile ? '#bnav-my-history' : '#nav-my-history');
    await expect(page.locator('#view-my-history')).toHaveClass(/active/);
    await expect(page.locator('#view-my-history button:has-text("Turnier-Ergebnis")')).toHaveCount(0);

    // Non-participating Admin MUST still see Court Mixer and Turnier starten on session card
    const admin2Res = await request.post('/api.php/players', {
      headers: { 'Content-Type': 'application/json', 'X-Token': adminToken },
      data: { name: 'Admin Observer', pin: PLAYER_PIN, admin: true },
    });
    expect(admin2Res.status()).toBe(201);
    const admin2 = await admin2Res.json();
    const admin2Auth = await (await request.post('/api.php/auth', {
      data: { player_id: admin2.id, pin: PLAYER_PIN },
    })).json();
    await loginInBrowser(page, admin2Auth.token, admin2.id);
    await expect(page.locator('#view-sessions .sc.next-up button:has-text("Court Mixer")')).toBeVisible();
    await expect(page.locator('#view-sessions .sc.next-up button:has-text("Turnier starten")')).toBeVisible();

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
    await expect(page.locator('#tr-setup-preview')).toBeVisible();
    await expect(page.locator('#tr-setup-shuffle-btn')).toBeVisible();
    const setupOverflow = await page.evaluate(() => {
      const body = document.getElementById('mo-tournament-body');
      const prev = document.getElementById('tr-setup-preview');
      return {
        bodyHoriz: body.scrollWidth > body.clientWidth + 1,
        prevHoriz: prev.scrollWidth > prev.clientWidth + 1,
      };
    });
    expect(setupOverflow.bodyHoriz).toBe(false);
    expect(setupOverflow.prevHoriz).toBe(false);

    await page.click('#tr-start-confirm-btn');

    const modal = page.locator('#mo-tournament');
    await expect(modal).toHaveClass(/tr-play-mode/);
    await expect(modal.locator('.tr-court-card')).toHaveCount(2);
    await expect(page.locator('#tr-reshuffle-btn')).toHaveCount(0);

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

  test('5. Top 4 / Low 4 Final-Match (Satz-Wertung) lässt Americano-Tabelle unverändert', async ({ page, request }) => {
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

    // Record exact prelim standings before adding final set match
    const prelimData = await page.evaluate((sid) => {
      const d = JSON.parse(localStorage.getItem('courtle_americano_draft_' + sid));
      const st = computeAmericanoStandings(d.players, d.rounds);
      return {
        standings: st,
        top4: st.slice(0, 4).map(r => ({ id: r.playerId, name: r.name })),
        low4: st.slice(4, 8).map(r => ({ id: r.playerId, name: r.name })),
      };
    }, sessId);

    // Finish prelims -> verify Final-Match (Satz) promo button on Summary
    await page.click('#tr-finish-btn');
    await expect(page.locator('#tr-add-finals-btn')).toBeVisible();

    // Open finals-setup -> NO format or points picker, 2 matchup cards with swap buttons
    await page.click('#tr-add-finals-btn');
    await expect(page.locator('#tr-finals-fmt-mini3')).toHaveCount(0);
    await expect(page.locator('#tr-finals-points-input')).toHaveCount(0);
    await expect(page.locator('.tr-finals-group-card')).toHaveCount(2);

    const readTop4Matchup = () => page.evaluate(() => {
      const teams = [...document.querySelectorAll('.tr-finals-group-card')][0].querySelectorAll('.tr-fm-team');
      return [...teams].map(tm => [...tm.querySelectorAll('.tr-fg-name')].map(el => el.textContent.trim()).sort());
    });
    const expectedVar0 = [
      [prelimData.top4[0].name, prelimData.top4[3].name].sort(),
      [prelimData.top4[1].name, prelimData.top4[2].name].sort(),
    ];
    const expectedVar1 = [
      [prelimData.top4[0].name, prelimData.top4[2].name].sort(),
      [prelimData.top4[1].name, prelimData.top4[3].name].sort(),
    ];
    expect(await readTop4Matchup()).toEqual(expectedVar0);
    await page.click('#tr-finals-swap-0');
    expect(await readTop4Matchup()).toEqual(expectedVar1);
    await page.click('#tr-finals-swap-0');
    await page.click('#tr-finals-swap-0');
    expect(await readTop4Matchup()).toEqual(expectedVar0);

    // Start Final-Match -> verify F pill, remove button works before scoring, then re-add
    await page.click('#tr-start-finals-btn');
    await expect(page.locator('#mo-tournament .tr-round-pill')).toHaveCount(3);
    await expect(page.locator('#mo-tournament .tr-round-pill.final')).toHaveText('F');
    await expect(page.locator('#tr-remove-finals-btn')).toBeVisible();
    await page.click('#tr-remove-finals-btn');
    await expect(page.locator('#tr-add-finals-btn')).toBeVisible();
    const afterRemove = await page.evaluate((sid) => JSON.parse(localStorage.getItem('courtle_americano_draft_' + sid)), sessId);
    expect(afterRemove.rounds).toHaveLength(2);

    await page.click('#tr-add-finals-btn');
    await page.click('#tr-start-finals-btn');
    await expect(page.locator('#mo-tournament .tr-court-pill.final-top')).toHaveCount(1);
    await expect(page.locator('#mo-tournament .tr-court-pill.final-low')).toHaveCount(1);

    // Verify 2-tap set score picker (0..9, auto-advances from Team A to Team B)
    await page.click('#tr-score-2-0-a');
    await expect(scorePicker).toHaveClass(/open/);
    await expect(scorePicker.locator('.tr-score-opt')).toHaveCount(10);
    await scorePicker.locator('.tr-score-opt[data-points="6"]').click();
    await expect(scorePicker).toHaveClass(/open/); // auto-advanced to Team B
    await scorePicker.locator('.tr-score-opt[data-points="4"]').click();
    await expect(scorePicker).not.toHaveClass(/open/);
    await expect(page.locator('#tr-score-2-0-a')).toHaveText('6');
    await expect(page.locator('#tr-score-2-0-b')).toHaveText('4');

    await page.click('#tr-score-2-1-a');
    await expect(scorePicker).toHaveClass(/open/);
    await scorePicker.locator('.tr-score-opt[data-points="7"]').click();
    await expect(scorePicker).toHaveClass(/open/); // auto-advanced to Team B
    await scorePicker.locator('.tr-score-opt[data-points="5"]').click();
    await expect(scorePicker).not.toHaveClass(/open/);
    await expect(page.locator('#tr-score-2-1-a')).toHaveText('7');
    await expect(page.locator('#tr-score-2-1-b')).toHaveText('5');

    // Finish -> save to backend -> server accepts set scores & leaves Americano standings identical
    await page.click('#tr-finish-btn');
    await expect(page.locator('#mo-tournament .tr-group-divider')).toHaveCount(0);
    await expect(page.locator('#mo-tournament .tr-standing-row')).toHaveCount(8);
    await expect(page.locator('#mo-tournament .tr-final-set-box')).toBeVisible();

    const [saveRes] = await Promise.all([
      page.waitForResponse(resp => resp.url().includes('/tournaments') && resp.request().method() === 'POST'),
      page.click('#tr-save-result-btn'),
    ]);
    expect(saveRes.status()).toBe(201);
    const saved = await saveRes.json();

    expect(saved.rounds[2].stage).toBe('final');
    expect(saved.rounds[2].scoring).toBe('set');
    expect(saved.standings).toHaveLength(8);
    for (let i = 0; i < 8; i++) {
      expect(saved.standings[i].playerId).toBe(prelimData.standings[i].playerId);
      expect(saved.standings[i].points).toBe(prelimData.standings[i].points);
      expect(saved.standings[i].diff).toBe(prelimData.standings[i].diff);
      expect(saved.standings[i].wins).toBe(prelimData.standings[i].wins);
      expect(saved.standings[i].played).toBe(prelimData.standings[i].played);
      expect(saved.standings[i].rank).toBe(prelimData.standings[i].rank);
      expect(saved.standings[i].finalGroup).toBeUndefined();
    }

    // Result modal displays 8 rows + Final-Match set box beneath table, and Runden tab shows Satz badge without overflow
    const resModal = page.locator('#mo-tournament-result');
    await expect(resModal).toHaveClass(/open/);
    await expect(resModal.locator('.tr-group-divider')).toHaveCount(0);
    await expect(resModal.locator('.tr-standing-row')).toHaveCount(8);
    const setBox = resModal.locator('.tr-final-set-box');
    await expect(setBox).toBeVisible();
    await expect(setBox).toContainText('6');
    await expect(setBox).toContainText('4');
    await expect(setBox).toContainText('7');
    await expect(setBox).toContainText('5');

    await resModal.locator('button[role="tab"]:has-text("Runden")').click();
    await expect(resModal.locator('.tr-ro-round')).toHaveCount(3);
    await expect(resModal.locator('.tr-ro-round.final')).toHaveCount(1);
    await expect(resModal.locator('.tr-ro-round.final .tr-ro-pts-pill')).toHaveText('Satz');
    const roOverflows = await page.evaluate(() =>
      [...document.querySelectorAll('#mo-tournament-result .tr-ro-team')].some(el => el.scrollWidth > el.clientWidth + 1)
    );
    expect(roOverflows).toBe(false);

    expect(pageErrors).toEqual([]);
  });

  test('6. Satz-Spieltag (mode=sets): Gewinner vs. Gewinner, Partner mischen, Speichern & Buchungen', async ({ page, request }) => {
    const pageErrors = [];
    page.on('pageerror', err => pageErrors.push(err.message));

    const { players, sess } = await createPlayersAndSession(request, 8);
    const regularPlayer = players[1];
    const pAuth = await (await request.post('/api.php/auth', {
      data: { player_id: regularPlayer.id, pin: PLAYER_PIN },
    })).json();
    const sessId = sess.id || sess.date;
    await loginInBrowser(page, pAuth.token, regularPlayer.id);

    await page.click('#view-sessions .sc.next-up button:has-text("Turnier starten")');
    await expect(page.locator('#mo-tournament')).toHaveClass(/open/);

    // Switch mode tab to Satz-Spieltag
    await page.click('#tr-mode-sets');
    await expect(page.locator('#tr-mode-sets')).toHaveAttribute('aria-selected', 'true');
    await expect(page.locator('#tr-points-input')).toHaveCount(0);
    await expect(page.locator('#tr-rounds-input')).toHaveCount(0);
    await expect(page.locator('#tr-setup-preview .tr-preview-court')).toHaveCount(2);
    await expect(page.locator('#tr-setup-preview .tr-preview-player')).toHaveCount(8);

    const readPreviewSig = () => page.evaluate(() =>
      [...document.querySelectorAll('#tr-setup-preview-courts .tr-preview-court')].map(card =>
        [...card.querySelectorAll('.tr-preview-team')].map(team =>
          [...team.querySelectorAll('.tr-preview-player span')].map(el => el.textContent.trim()).sort().join('+')
        ).sort().join('v')
      ).sort().join('|')
    );
    const sigBefore = await readPreviewSig();
    await page.click('#tr-setup-shuffle-btn');
    await page.waitForTimeout(260);
    const sigAfter = await readPreviewSig();
    expect(sigAfter).not.toBe(sigBefore);

    // Start Satz-Spieltag
    await page.click('#tr-start-confirm-btn');
    await expect(page.locator('#mo-tournament .tr-round-pill')).toHaveCount(1);
    await expect(page.locator('#tr-sets-mix-partners-btn')).toBeVisible();

    const set1Draft = await page.evaluate((sid) => JSON.parse(localStorage.getItem('courtle_americano_draft_' + sid)), sessId);
    expect(set1Draft.mode).toBe('sets');
    const c0Win = [...set1Draft.rounds[0].matches[0].teamA].sort();
    const c0Lose = [...set1Draft.rounds[0].matches[0].teamB].sort();
    const c1Lose = [...set1Draft.rounds[0].matches[1].teamA].sort();
    const c1Win = [...set1Draft.rounds[0].matches[1].teamB].sort();

    // Score Set 1 via 2-tap 0..9 picker: C1 -> 6:3 (teamA wins), C2 -> 4:6 (teamB wins)
    const scorePicker = page.locator('#mo-tr-score-picker');
    await page.click('#tr-score-0-0-a');
    await expect(scorePicker.locator('.tr-score-opt')).toHaveCount(10);
    await scorePicker.locator('.tr-score-opt[data-points="6"]').click();
    await expect(scorePicker).toHaveClass(/open/);
    await scorePicker.locator('.tr-score-opt[data-points="3"]').click();
    await expect(scorePicker).not.toHaveClass(/open/);
    await expect(page.locator('#tr-sets-mix-partners-btn')).toHaveCount(0);

    await page.click('#tr-score-0-1-a');
    await scorePicker.locator('.tr-score-opt[data-points="4"]').click();
    await expect(scorePicker).toHaveClass(/open/);
    await scorePicker.locator('.tr-score-opt[data-points="6"]').click();
    await expect(scorePicker).not.toHaveClass(/open/);

    // Add next set -> Winners vs Winners on Court 1, Losers vs Losers on Court 2
    const addNextBtn = page.locator('#tr-sets-add-next-btn');
    await expect(addNextBtn).toBeVisible();
    await addNextBtn.click();
    await expect(page.locator('#mo-tournament .tr-round-pill')).toHaveCount(2);
    await expect(page.locator('#mo-tournament .tr-court-pill.final-top')).toHaveCount(1);

    const set2Draft = await page.evaluate((sid) => JSON.parse(localStorage.getItem('courtle_americano_draft_' + sid)), sessId);
    const s2m0 = set2Draft.rounds[1].matches[0];
    const s2m1 = set2Draft.rounds[1].matches[1];
    expect([...s2m0.teamA].sort()).toEqual(c0Win);
    expect([...s2m0.teamB].sort()).toEqual(c1Win);
    expect([...s2m1.teamA].sort()).toEqual(c0Lose);
    expect([...s2m1.teamB].sort()).toEqual(c1Lose);

    // Test Partner Mix button: keeps same 4 winners on Court 1 while mixing partners, then cycles back
    await page.click('#tr-sets-mix-partners-btn');
    const mixedDraft = await page.evaluate((sid) => JSON.parse(localStorage.getItem('courtle_americano_draft_' + sid)), sessId);
    const mm0 = mixedDraft.rounds[1].matches[0];
    expect([...mm0.teamA, ...mm0.teamB].sort()).toEqual([...c0Win, ...c1Win].sort());
    expect([...mm0.teamA].sort()).not.toEqual(c0Win);
    await page.click('#tr-sets-mix-partners-btn');
    await page.click('#tr-sets-mix-partners-btn');
    const restoredDraft = await page.evaluate((sid) => JSON.parse(localStorage.getItem('courtle_americano_draft_' + sid)), sessId);
    expect([...restoredDraft.rounds[1].matches[0].teamA].sort()).toEqual(c0Win);
    expect([...restoredDraft.rounds[1].matches[0].teamB].sort()).toEqual(c1Win);

    // Test removing unscored Set 2, then re-adding cleanly
    await expect(page.locator('#tr-sets-remove-last-btn')).toBeVisible();
    await page.click('#tr-sets-remove-last-btn');
    await expect(page.locator('#mo-tournament .tr-round-pill')).toHaveCount(1);
    await page.click('#tr-sets-add-next-btn');
    await expect(page.locator('#mo-tournament .tr-round-pill')).toHaveCount(2);

    // Score Set 2: C1 -> 7:5 (c0Win wins: 2W, +5, 13G; c1Win loses: 1W, 0, 11G)
    //              C2 -> 6:0 (c0Lose wins: 1W, +3, 9G; c1Lose loses: 0W, -8, 4G)
    await page.click('#tr-score-1-0-a');
    await scorePicker.locator('.tr-score-opt[data-points="7"]').click();
    await scorePicker.locator('.tr-score-opt[data-points="5"]').click();

    await page.click('#tr-score-1-1-a');
    await scorePicker.locator('.tr-score-opt[data-points="6"]').click();
    await scorePicker.locator('.tr-score-opt[data-points="0"]').click();

    // After Set 2 (c0Win & c0Lose win), Ladder would repeat Set 1 -> modal asks for 3rd unplayed pairing vs Ladder
    await expect(page.locator('#tr-sets-add-next-btn')).toBeVisible();
    await page.click('#tr-sets-add-next-btn');
    await expect(page.locator('#tr-sets-pick-third')).toBeVisible();
    await expect(page.locator('#tr-sets-pick-ladder')).toBeVisible();
    await page.click('#tr-sets-pick-third');

    await expect(page.locator('#mo-tournament .tr-round-pill')).toHaveCount(3);
    await expect(page.locator('#mo-tournament .tr-court-pill.final-top')).toHaveCount(0);
    const set3Draft = await page.evaluate((sid) => JSON.parse(localStorage.getItem('courtle_americano_draft_' + sid)), sessId);
    expect(set3Draft.rounds[2].roundKind).toBe('third');
    const s3m0 = set3Draft.rounds[2].matches[0];
    const s3m1 = set3Draft.rounds[2].matches[1];
    expect([...s3m0.teamA].sort()).toEqual(c0Win);
    expect([...s3m0.teamB].sort()).toEqual(c1Lose);
    expect([...s3m1.teamA].sort()).toEqual(c1Win);
    expect([...s3m1.teamB].sort()).toEqual(c0Lose);

    // Remove unscored Set 3 -> Summary offers 3rd-pairing promo -> clicking it jumps straight into Set 3
    await page.click('#tr-sets-remove-last-btn');
    await expect(page.locator('#mo-tournament .tr-round-pill')).toHaveCount(2);
    await page.click('#tr-finish-btn');
    await expect(page.locator('#tr-sets-add-third-btn')).toBeVisible();
    await page.click('#tr-sets-add-third-btn');
    await expect(page.locator('#mo-tournament .tr-round-pill')).toHaveCount(3);
    await page.click('#tr-sets-remove-last-btn');

    // Verify Finish -> Summary -> Save to backend
    await page.click('#tr-finish-btn');
    await expect(page.locator('#mo-tournament .tr-table thead')).toContainText('Siege');
    await expect(page.locator('#mo-tournament .tr-table thead')).toContainText('Games');
    await expect(page.locator('#tr-add-finals-btn')).toHaveCount(0);

    const [saveRes] = await Promise.all([
      page.waitForResponse(resp => resp.url().includes('/tournaments') && resp.request().method() === 'POST'),
      page.click('#tr-save-result-btn'),
    ]);
    expect(saveRes.status()).toBe(201);
    const saved = await saveRes.json();

    expect(saved.mode).toBe('sets');
    expect(saved.rounds).toHaveLength(2);
    expect(saved.rounds.every(r => r.scoring === 'set')).toBe(true);
    expect(saved.rounds[1].matches.every(m => m._baseFour === undefined)).toBe(true);

    // Verify exact server sort: Wins DESC -> Diff DESC -> Games DESC (c0Lose [1W,+3,9G] ahead of c1Win [1W,0,11G])
    expect(saved.standings.slice(0, 2).map(r => r.playerId).sort()).toEqual(c0Win);
    expect(saved.standings[0]).toMatchObject({ wins: 2, diff: 5, points: 13, rank: 1 });
    expect(saved.standings.slice(2, 4).map(r => r.playerId).sort()).toEqual(c0Lose);
    expect(saved.standings[2]).toMatchObject({ wins: 1, diff: 3, points: 9, rank: 3 });
    expect(saved.standings.slice(4, 6).map(r => r.playerId).sort()).toEqual(c1Win);
    expect(saved.standings[4]).toMatchObject({ wins: 1, diff: 0, points: 11, rank: 5 });
    expect(saved.standings.slice(6, 8).map(r => r.playerId).sort()).toEqual(c1Lose);
    expect(saved.standings[6]).toMatchObject({ wins: 0, diff: -8, points: 4, rank: 7 });

    // Result modal displays Siege/Games columns, Sätze tab with Sieger-Court tag, zero overflow
    const resModal = page.locator('#mo-tournament-result');
    await expect(resModal).toHaveClass(/open/);
    await expect(resModal.locator('.tr-table thead')).toContainText('Siege');
    await expect(resModal.locator('.tr-table thead')).toContainText('Games');
    await expect(resModal.locator('.tr-final-set-box')).toHaveCount(0);

    await resModal.locator('button[role="tab"]:has-text("Sätze")').click();
    await expect(resModal.locator('.tr-ro-round')).toHaveCount(2);
    await expect(resModal.locator('.tr-ro-group-tag.top')).toContainText('Sieger-Court');
    const roOverflows = await page.evaluate(() =>
      [...document.querySelectorAll('#mo-tournament-result .tr-ro-team')].some(el => el.scrollWidth > el.clientWidth + 1)
    );
    expect(roOverflows).toBe(false);
    await page.click('#mo-tournament-result .mo-close');

    // Overall Americano leaderboard stays unmixed (sets excluded)
    const overallLen = await page.evaluate(() => computeOverallTournamentLeaderboard().length);
    expect(overallLen).toBe(0);

    // Participating player sees Turnier-Ergebnis button in Buchungen (#view-my-history)
    const isMobile = await page.locator('#bottom-nav').isVisible();
    await page.click(isMobile ? '#bnav-my-history' : '#nav-my-history');
    await expect(page.locator('#view-my-history')).toHaveClass(/active/);
    await expect(page.locator('#view-my-history button:has-text("Turnier-Ergebnis")')).toBeVisible();

    expect(pageErrors).toEqual([]);
  });

  test('7. Beta feature flag: default OFF for new instances, Admin Settings toggle ON/OFF', async ({ page, request }) => {
    const pageErrors = [];
    page.on('pageerror', err => pageErrors.push(err.message));

    const { admin, adminToken, players, sess, date } = await createPlayersAndSession(request, 8, { enableTournaments: false });

    // API defaults to '0' and blocks tournament creation while disabled
    const cfg = await (await request.get('/api.php/config')).json();
    expect(cfg.tournaments_enabled).toBe('0');

    const blockedRes = await request.post('/api.php/tournaments', {
      headers: { 'Content-Type': 'application/json', 'X-Token': adminToken },
      data: {
        sessionId: sess.id,
        sessionDate: date,
        mode: 'americano',
        pointsPerRound: 24,
        courtsCount: 2,
        players: players.map(p => ({ id: p.id, name: p.name, isGuest: false })),
        rounds: [{
          round: 1,
          matches: [{
            courtIndex: 0,
            courtName: 'Center Court',
            teamA: [players[0].id, players[1].id],
            teamB: [players[2].id, players[3].id],
            scoreA: 14,
            scoreB: 10,
          }],
          bench: players.slice(4).map(p => p.id),
        }],
      },
    });
    expect(blockedRes.status()).toBe(403);

    // Login as Admin -> Tournament buttons hidden, Court Mixer still visible
    await loginInBrowser(page, adminToken, admin.id);
    await expect(page.locator('#view-sessions button:has-text("Turnier starten")')).toHaveCount(0);
    await expect(page.locator('#view-sessions .sc.next-up button:has-text("Court Mixer")')).toBeVisible();

    await page.evaluate(() => { showView('admin-plan'); });
    await expect(page.locator('#view-admin-plan')).toHaveClass(/active/);
    await expect(page.locator('#view-admin-plan button:has-text("Turnier starten")')).toHaveCount(0);

    // Open Admin Settings -> switch is OFF and clearly labeled Beta
    await page.evaluate(() => { showView('settings'); });
    await expect(page.locator('#view-settings')).toHaveClass(/active/);
    const toggle = page.locator('#disp-tournaments-enabled');
    await expect(toggle).not.toBeChecked();
    await expect(page.locator('label[for="disp-tournaments-enabled"] .beta-pill')).toBeVisible();

    // Turn ON -> wait for PUT /config -> button appears with Beta badge inside modal
    await Promise.all([
      page.waitForResponse(resp => resp.url().includes('/config') && resp.request().method() === 'PUT'),
      page.locator('label[for="disp-tournaments-enabled"]').click(),
    ]);
    await expect(toggle).toBeChecked();

    await page.evaluate(() => { showView('sessions'); });
    const startBtn = page.locator('#view-sessions .sc.next-up button:has-text("Turnier starten")');
    await expect(startBtn).toBeVisible();
    await startBtn.click();
    await expect(page.locator('#mo-tournament')).toHaveClass(/open/);
    await expect(page.locator('#mo-tournament-title .beta-pill')).toBeVisible();
    await page.click('#mo-tournament .mo-close');

    // Turn OFF again -> button disappears
    await page.evaluate(() => { showView('settings'); });
    await Promise.all([
      page.waitForResponse(resp => resp.url().includes('/config') && resp.request().method() === 'PUT'),
      page.locator('label[for="disp-tournaments-enabled"]').click(),
    ]);
    await expect(toggle).not.toBeChecked();
    await page.evaluate(() => { showView('sessions'); });
    await expect(page.locator('#view-sessions button:has-text("Turnier starten")')).toHaveCount(0);

    expect(pageErrors).toEqual([]);
  });
});
