import { test, expect } from '@playwright/test';

const ADMIN_PIN = '1234';
const RO_TOKEN = 'test-ro-token-123';

async function setupAndLoginAdmin(page, request) {
  await request.post('/api.php/test-reset');
  const setupRes = await request.post('/api.php/players', {
    data: { name: 'Admin', pin: ADMIN_PIN }
  });
  expect(setupRes.status()).toBe(201);
  const admin = await setupRes.json();

  const authRes = await request.post('/api.php/auth', { data: { player_id: admin.id, pin: ADMIN_PIN } });
  expect(authRes.ok()).toBeTruthy();
  const { token, player_id } = await authRes.json();

  await page.goto('/');
  await page.evaluate(({ tok, pid }) => {
    localStorage.setItem('_tok', tok);
    localStorage.setItem('_guestId', pid);
  }, { tok: token, pid: player_id });
  await page.reload();
  await page.waitForSelector('#view-sessions.active, #view-sessions');
  return { token, player_id };
}

test.describe('Kassenbuch & API Improvements', () => {
  test('1. CSV export works for player and admin without t() shadowing', async ({ page, request }) => {
    const pageErrors = [];
    page.on('pageerror', err => pageErrors.push(err.message));

    const { token, player_id } = await setupAndLoginAdmin(page, request);
    const H = { 'X-Token': token };

    // Add a deposit and a manual debit so both credit & debit branches in CSV export run
    await request.post('/api.php/transactions', {
      headers: H,
      data: { player_id, credit: 1, amount: 50, date: '2026-12-01', note: 'Einzahlung;Test' }
    });
    await request.post('/api.php/transactions', {
      headers: H,
      data: { player_id, credit: 0, amount: 12.5, date: '2026-12-02', note: 'Court;Test' }
    });

    await page.evaluate(async () => { await loadState(); });

    // My transactions CSV download
    await page.evaluate(() => { showView('my-transactions'); });
    const [myDownload] = await Promise.all([
      page.waitForEvent('download'),
      page.evaluate(() => downloadMyTransactionsCSV())
    ]);
    expect(myDownload.suggestedFilename()).toContain('transaktionen-');
    const myStream = await myDownload.createReadStream();
    let myCsv = '';
    for await (const chunk of myStream) myCsv += chunk.toString();
    expect(myCsv).toContain('2026-12-01');
    expect(myCsv).toContain('2026-12-02');

    // Admin history CSV download
    await page.evaluate(() => { showView('history'); setFinDimension('players'); });
    const [histDownload] = await Promise.all([
      page.waitForEvent('download'),
      page.click('#hist-btn-csv')
    ]);
    expect(histDownload.suggestedFilename()).toContain('courtle-verlauf');
    const histStream = await histDownload.createReadStream();
    let histCsv = '';
    for await (const chunk of histStream) histCsv += chunk.toString();
    expect(histCsv).toContain('2026-12-01');
    expect(histCsv).toContain('2026-12-02');

    expect(pageErrors).toEqual([]);
  });

  test('2 & 3. Teamkasse effective balance & plausibility check', async ({ page, request }) => {
    const pageErrors = [];
    page.on('pageerror', err => pageErrors.push(err.message));

    const { token, player_id } = await setupAndLoginAdmin(page, request);
    const H = { 'X-Token': token };

    // Deposit 100 EUR
    await request.post('/api.php/transactions', {
      headers: H,
      data: { player_id, credit: 1, amount: 100, date: '2026-12-01', note: 'Deposit' }
    });

    // Create a past session (yesterday) with 2 slots at 10 EUR each = 20 EUR
    const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
    const sessRes = await request.put(`/api.php/sessions/${yesterday}`, {
      headers: H,
      data: {
        date: yesterday,
        timeStart: '18:00',
        timeEnd: '19:30',
        price: 10,
        courts: [[player_id, `${player_id}|g1`, null, null]]
      }
    });
    expect(sessRes.ok()).toBeTruthy();
    const sessions = await (await request.get('/api.php/sessions')).json();
    const sess = sessions.find(s => s.date === yesterday);
    expect(sess).toBeTruthy();

    // Charge the session (20 EUR debited from player, no operator invoice yet)
    const chargeRes = await request.post('/api.php/charge', {
      headers: H,
      data: { id: sess.id, paid_pids: [] }
    });
    expect(chargeRes.ok()).toBeTruthy();

    await page.evaluate(async () => { await loadState(); showView('history'); setFinDimension('team'); });

    // Teamkasse Ist = 100, Pending = -20, Effective = 80 in native #kpi-container; Reconciliation = OK in #fin-team-summary
    const kpiContainer = page.locator('#kpi-container');
    await expect(kpiContainer).toBeVisible();
    await expect(kpiContainer.locator('.kpi')).toHaveCount(3);
    await expect(kpiContainer).toContainText('100,00');
    await expect(kpiContainer).toContainText('20,00');
    await expect(kpiContainer).toContainText('80,00');
    await expect(page.locator('#hist-btn-csv')).toBeVisible();
    await expect(page.locator('#fin-recon-status')).toHaveAttribute('data-status', 'ok');

    // Now add a duplicate/overpaid expense of 50 EUR linked to that session -> unexplained diff = -30 EUR
    await request.post('/api.php/expenses', {
      headers: H,
      data: { amount: 50, date: yesterday, note: 'Zu hohe Rechnung', session_ids: [sess.id] }
    });
    await page.evaluate(async () => { await loadState(); renderHistory(); });
    await expect(page.locator('#fin-recon-status')).toHaveAttribute('data-status', 'warn');
    await expect(page.locator('#fin-recon-status')).toContainText('30,00');

    expect(pageErrors).toEqual([]);
  });

  test('4. Edit existing expense & link/unlink sessions via UI and API', async ({ page, request }) => {
    const pageErrors = [];
    page.on('pageerror', err => pageErrors.push(err.message));

    const { token, player_id } = await setupAndLoginAdmin(page, request);
    const H = { 'X-Token': token };

    const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
    await request.put(`/api.php/sessions/${yesterday}`, {
      headers: H,
      data: {
        date: yesterday,
        timeStart: '18:00',
        timeEnd: '19:30',
        price: 10,
        courts: [[player_id, null, null, null]]
      }
    });
    const sessions = await (await request.get('/api.php/sessions')).json();
    const sess = sessions.find(s => s.date === yesterday);

    // Create unlinked expense
    const expRes = await request.post('/api.php/expenses', {
      headers: H,
      data: { amount: 15, date: yesterday, note: 'Initial Note' }
    });
    expect(expRes.status()).toBe(201);
    const { id: expId } = await expRes.json();

    await page.evaluate(async () => { await loadState(); showView('history'); setFinDimension('team'); });
    await page.locator(`button[onclick="editExpense('${expId}')"]`).click();
    await expect(page.locator('#mo-edit-expense')).toHaveClass(/open/);

    await page.fill('#eex-amount', '10');
    await page.fill('#eex-note', 'Updated Note');
    await page.selectOption('#eex-paid-by', player_id);

    // Link the session in the edit modal
    const sessCheckbox = page.locator(`#eex-sessions-list input[type="checkbox"][onchange*="${sess.id}"]`);
    if (await sessCheckbox.count() === 0) {
      await page.click('#eex-session-filter-pills button[data-filter="all"]');
    }
    await sessCheckbox.check();

    await page.click('#mo-edit-expense .btn-pri');
    await expect(page.locator('#mo-edit-expense')).not.toHaveClass(/open/);

    // Verify persisted in API
    const expenses = await (await request.get('/api.php/expenses', { headers: H })).json();
    const updated = expenses.find(e => e.id === expId);
    expect(updated.amount).toBe(10);
    expect(updated.note).toBe('Updated Note');
    expect(updated.paid_by).toBe(player_id);
    expect(updated.session_ids).toEqual([sess.id]);

    expect(pageErrors).toEqual([]);
  });

  test('5. Read-only API token allows GET on financial/master endpoints and blocks writes with 403', async ({ request }) => {
    await request.post('/api.php/test-reset');
    await request.post('/api.php/players', {
      data: { name: 'Admin', pin: ADMIN_PIN }
    });

    // Test both X-Token and Authorization: Bearer headers
    for (const authHeaders of [
      { 'X-Token': RO_TOKEN },
      { 'Authorization': `Bearer ${RO_TOKEN}` }
    ]) {
      for (const ep of ['/api.php/players', '/api.php/transactions', '/api.php/expenses', '/api.php/sessions', '/api.php/series', '/api.php/config', '/api.php/health']) {
        const res = await request.get(ep, { headers: authHeaders });
        expect(res.status(), `GET ${ep} should return 200`).toBe(200);
      }

      // Non-whitelisted GET endpoints must return 403
      for (const blockedGet of ['/api.php/state-export', '/api.php/session-history', '/api.php/me']) {
        const res = await request.get(blockedGet, { headers: authHeaders });
        expect(res.status(), `GET ${blockedGet} should return 403`).toBe(403);
      }

      // Write methods must return 403
      const postExp = await request.post('/api.php/expenses', {
        headers: authHeaders,
        data: { amount: 10, date: '2026-12-01', note: 'Blocked' }
      });
      expect(postExp.status()).toBe(403);

      const putCfg = await request.put('/api.php/config', {
        headers: authHeaders,
        data: { team_name: 'Hacked' }
      });
      expect(putCfg.status()).toBe(403);

      const delExp = await request.delete('/api.php/expenses/fake-id', {
        headers: authHeaders
      });
      expect(delExp.status()).toBe(403);
    }
  });
});
