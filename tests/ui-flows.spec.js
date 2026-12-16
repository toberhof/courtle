import { test, expect } from '@playwright/test';

async function navigateAdmin(page, viewName) {
  const trigger = page.locator('#nav-dd-trigger');
  if (await trigger.isVisible()) {
    await trigger.click();
    await page.click(`#nav-${viewName}`);
  } else {
    await page.evaluate(v => showView(v), viewName);
  }
}

async function openProfileMenu(page) {
  const trigger = page.locator('#profile-dd-trigger');
  if (await trigger.isVisible()) {
    await trigger.click();
  } else {
    await page.click('#bnav-profile');
  }
}

test.describe('UI E2E Suite — Admin & Feature Flows', () => {
  let aToken;

  const TOMORROW = (() => {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    return d.toISOString().split('T')[0];
  })();

  test.beforeEach(async ({ request, page }) => {
    await request.post('/api.php/test-reset');

    // Setup full baseline via API before page load
    const admin = await (await request.post('/api.php/players', {
      data: { name: 'Admin', pin: '1111' },
    })).json();

    const auth = await (await request.post('/api.php/auth', {
      data: { player_id: admin.id, pin: '1111' },
    })).json();
    const token = auth.token;
    aToken = token;

    await request.put('/api.php/config', {
      headers: { 'Content-Type': 'application/json', 'X-Token': token },
      data: { cost: '10', courts: '2', team_name: 'Test Club' },
    });

    // Create test player used by multiple tests
    const alice = await (await request.post('/api.php/players', {
      headers: { 'Content-Type': 'application/json', 'X-Token': token },
      data: { name: 'Alice', pin: '2222', admin: false },
    })).json();

    // Give Alice some balance
    await request.post('/api.php/transactions', {
      headers: { 'Content-Type': 'application/json', 'X-Token': token },
      data: { player_id: alice.id, credit: true, amount: 100, date: '2026-05-01', note: 'deposit' },
    });

    // Create a session for tomorrow (for session-related tests)
    await request.put(`/api.php/sessions/${TOMORROW}`, {
      headers: { 'Content-Type': 'application/json', 'X-Token': token },
      data: { courts: [[null, null, null, null], [null, null, null, null]] },
    });

    // Now load the page with pre-populated localStorage
    const consoleErrors = [];
    page.on('pageerror', err => consoleErrors.push(err));

    await page.goto('/');
    await page.waitForLoadState('networkidle');

    await page.evaluate(({ tok, pid }) => {
      localStorage.setItem('_tok', tok);
      localStorage.setItem('_guestId', pid);
    }, { tok: token, pid: admin.id });

    await page.reload();
    await page.waitForLoadState('networkidle');
    await page.waitForTimeout(1000); // let boot sequence finish

    // Verify logged in
    await expect(page.locator('#welcome-overlay')).not.toHaveClass(/open/, { timeout: 5000 });
    await expect(page.locator('#setup-overlay')).not.toHaveClass(/open/);
  });

  test('01 — Transaction via UI: Aufladen updates player balance', async ({ page }) => {
    // Navigate to admin players view
    await navigateAdmin(page, 'players');
    await expect(page.locator('#view-players')).toHaveClass(/active/);
    await page.click('#players-tab-balance');

    // Find Alice's card (players sorted alphabetically, "Admin" first)
    const pc = page.locator('#players-balance-grid .pc').filter({ hasText: 'Alice' });
    await expect(pc).toBeVisible();
    await pc.locator('button.btn-ok').click();
    await expect(page.locator('#mo-tx')).toHaveClass(/open/);

    // Fill and submit transaction
    await page.fill('#tx-amount', '75');
    await page.fill('#tx-note', 'Test deposit');
    await page.locator('#mo-tx button:has-text("Aufladen")').click();
    await expect(page.locator('#mo-tx')).not.toHaveClass(/open/, { timeout: 5000 });

    // Wait for renderAll and verify balance updated (100 + 75 = 175)
    await page.waitForTimeout(500);
    const aliceCard = page.locator('#players-balance-grid .pc').filter({ hasText: 'Alice' });
    await expect(aliceCard).toContainText(/175/);
  });

  test('02 — Expense via UI: create, verify in table, then delete', async ({ page }) => {
    await navigateAdmin(page, 'history');
    await expect(page.locator('#view-history')).toHaveClass(/active/);
    await page.click('#hist-tab-expenses');

    // Click "Erfassen" to add expense
    await page.click('#hist-btn-add-expense');
    await expect(page.locator('#mo-expense')).toHaveClass(/open/);

    await page.fill('#ex-amount', '42.50');
    await page.fill('#ex-note', 'Test expense');
    await page.locator('#mo-expense button:has-text("Speichern")').click();
    await expect(page.locator('#mo-expense')).not.toHaveClass(/open/, { timeout: 5000 });

    // Check in the list container (German formatting uses comma)
    await expect(page.locator('#expenses-container')).toContainText('42,50');
    await expect(page.locator('#expenses-container')).toContainText('Test expense');

    // Delete the expense
    await page.locator('#expenses-container .btn-dan').first().click();
    await expect(page.locator('#mo-del-expense')).toHaveClass(/open/);
    await page.locator('#mo-del-expense button:has-text("Löschen")').click();
    await expect(page.locator('#mo-del-expense')).not.toHaveClass(/open/, { timeout: 5000 });

    await page.waitForTimeout(500);
    await expect(page.locator('#expenses-container')).not.toContainText('42,50');
  });

  test('03 — Player edit via UI: rename player', async ({ page }) => {
    await navigateAdmin(page, 'players');
    await expect(page.locator('#view-players')).toHaveClass(/active/);

    // Click pencil (edit) button directly on Alice's card in #players-grid
    const pc = page.locator('#players-grid .pc').filter({ hasText: 'Alice' });
    await expect(pc).toBeVisible();
    await pc.locator('button.btn-sec').first().click();
    await expect(page.locator('#mo-player')).toHaveClass(/open/);

    // Change name
    await page.fill('#p-name', '');
    await page.fill('#p-name', 'Alice Cooper');
    await page.locator('#mo-player button:has-text("Speichern")').click();
    await expect(page.locator('#mo-player')).not.toHaveClass(/open/, { timeout: 5000 });

    await page.waitForTimeout(500);
    await expect(page.locator('#players-grid .pc').filter({ hasText: 'Alice Cooper' })).toBeVisible();
  });

  test('04 — Player deactivate + reactivate via UI', async ({ page }) => {
    await navigateAdmin(page, 'players');
    await expect(page.locator('#view-players')).toHaveClass(/active/);

    // Click trash button directly on Alice's card in #players-grid
    const pc = page.locator('#players-grid .pc').filter({ hasText: 'Alice' });
    await expect(pc).toBeVisible();
    await pc.locator('button.btn-dan').first().click();

    // Confirm modal appears
    const confirmBtn = page.locator('#mo-confirm button.btn-pri, #mo-confirm button.btn-dan').first();
    await expect(confirmBtn).toBeVisible({ timeout: 5000 });
    await confirmBtn.click();
    await page.waitForTimeout(800);

    // Alice should now be in the inactive section — check for "Reaktivieren" button
    const reactivateBtn = page.locator('button:has-text("Reaktivieren")');
    await expect(reactivateBtn).toBeVisible({ timeout: 5000 });

    // Reactivate — also requires confirm modal
    await reactivateBtn.click();
    const confirmBtn2 = page.locator('#mo-confirm .btn-pri, #mo-confirm .btn-dan').first();
    await expect(confirmBtn2).toBeVisible({ timeout: 5000 });
    await confirmBtn2.click();
    await page.waitForTimeout(800);

    // Reactivate button should be gone from the players grid
    await expect(page.locator('#players-grid button:has-text("Reaktivieren")')).not.toBeVisible();
  });

  test('05 — Series CRUD via UI: create, edit, delete', async ({ page }) => {
    await navigateAdmin(page, 'series');
    await expect(page.locator('#view-series')).toHaveClass(/active/);

    // Click "Neue Serie"
    await page.click('button:has-text("Neue Serie")');
    await expect(page.locator('#mo-series-edit')).toHaveClass(/open/);

    // Fill form
    await page.fill('#series-edit-name', 'Monday Night Padel');
    await page.fill('#series-edit-time-start', '18:00');
    await page.fill('#series-edit-time-end', '20:00');
    await page.fill('#series-edit-courts', '3');
    await page.fill('#series-edit-price', '15');

    // Select Monday and Wednesday
    await page.evaluate(() => {
      document.querySelectorAll('#series-edit-days input').forEach(cb => cb.checked = false);
    });
    await page.check('#series-edit-days input[value="1"]');
    await page.check('#series-edit-days input[value="3"]');

    // Save via direct JS call (modal content may be taller than viewport)
    await page.evaluate(() => saveSeriesEdit());
    await page.waitForTimeout(1000);
    await expect(page.locator('#mo-series-edit')).not.toHaveClass(/open/, { timeout: 5000 });

    // Verify in list
    await expect(page.locator('#series-list')).toContainText('Monday Night Padel');

    // Edit
    const editBtn = page.locator('#series-list button:has-text("Serie bearbeiten")');
    await expect(editBtn).toBeVisible();
    await editBtn.click();
    await expect(page.locator('#mo-series-edit')).toHaveClass(/open/);
    await page.fill('#series-edit-name', '');
    await page.fill('#series-edit-name', 'Monday Night Updated');
    await page.evaluate(() => saveSeriesEdit());
    await page.waitForTimeout(1000);
    await expect(page.locator('#mo-series-edit')).not.toHaveClass(/open/, { timeout: 5000 });
    await expect(page.locator('#series-list')).toContainText('Monday Night Updated');

    // Delete
    await page.locator('#series-list .btn-dan').first().click();
    const confirmBtn = page.locator('#mo-confirm .btn-pri, #mo-confirm .btn-dan').first();
    await expect(confirmBtn).toBeVisible({ timeout: 5000 });
    await confirmBtn.click();
    await page.waitForTimeout(800);
    await expect(page.locator('#series-list')).not.toContainText('Monday Night Updated');
  });

  test('06 — Session cancel + delete via admin plan UI', async ({ page }) => {
    await navigateAdmin(page, 'admin-plan');
    await expect(page.locator('#view-admin-plan')).toHaveClass(/active/);

    // Wait for slider to populate with the session created in beforeEach
    await page.waitForTimeout(500);

    // Select the session in the date slider
    await page.locator(`#plan-strip .plan-chip[data-date="${TOMORROW}"]`).first().click();
    await page.waitForTimeout(300);

    // Verify 2-zone header structure and full-width tabs with icons
    await expect(page.locator('#admin-plan-header-dynamic .plan-header-top')).toBeVisible();
    await expect(page.locator('#admin-plan-header-dynamic .plan-action-bar')).toBeVisible();
    await expect(page.locator('#plan-tabs')).toHaveClass(/seg-tabs-full/);
    await expect(page.locator('#plan-tab-slots svg, #plan-tab-slots i')).toBeVisible();
    await expect(page.locator('#plan-tab-history svg, #plan-tab-history i')).toBeVisible();

    // Open details drawer
    await page.locator('#plan-edit-toggle-btn').click();
    await expect(page.locator('#session-details-box')).toBeVisible();

    // Cancel session (action button now in header) - opens confirmation modal
    const cancelBtn = page.locator('#plan-cancel-btn, #admin-plan-header-dynamic button:has-text("Absagen")').first();
    await expect(cancelBtn).toBeVisible();
    await cancelBtn.click();
    const confirmCancelBtn = page.locator('#mo-confirm .btn-dan, #mo-confirm #mo-confirm-btn').first();
    await expect(confirmCancelBtn).toBeVisible({ timeout: 5000 });
    await confirmCancelBtn.click();
    await page.waitForTimeout(500);

    // Should now show "Reaktivieren" (session is cancelled)
    await expect(page.locator('#admin-plan-header-dynamic button:has-text("Reaktivieren")').first()).toBeVisible({ timeout: 5000 });

    // Delete session (action button in header)
    const deleteBtn = page.locator('#plan-delete-btn, #admin-plan-header-dynamic button:has-text("Löschen")').first();
    await expect(deleteBtn).toBeVisible();
    await deleteBtn.click();
    const confirmBtn = page.locator('#mo-confirm .btn-pri, #mo-confirm .btn-dan').first();
    await expect(confirmBtn).toBeVisible({ timeout: 5000 });
    await confirmBtn.click();
    await page.waitForTimeout(500);

    // Verify session is gone from date slider
    await expect(page.locator(`#plan-strip .plan-chip[data-date="${TOMORROW}"]`)).toHaveCount(0);
  });

  test('07 — Add player via UI: Hinzufügen form', async ({ page }) => {
    await navigateAdmin(page, 'players');
    await expect(page.locator('#view-players')).toHaveClass(/active/);

    // Click "Hinzufügen" button (scoped to players view, not the PWA install banner)
    await page.click('#view-players button:has-text("Hinzufügen")');
    await expect(page.locator('#mo-player')).toHaveClass(/open/);

    // Fill form and save via direct JS (modal viewport may be clipped)
    await page.fill('#p-name', 'Bob');
    await page.evaluate(() => savePlayer());
    await page.waitForTimeout(1000);
    await expect(page.locator('#mo-player')).not.toHaveClass(/open/, { timeout: 5000 });

    // Wait for render
    await page.waitForTimeout(500);
    await expect(page.locator('#players-grid .pc').filter({ hasText: 'Bob' })).toBeVisible();
  });

  test('08 — Debit via UI: Abbuchen reduces player balance', async ({ page }) => {
    await navigateAdmin(page, 'players');
    await expect(page.locator('#view-players')).toHaveClass(/active/);
    await page.click('#players-tab-balance');

    // Click charge button on Alice
    const pc = page.locator('#players-balance-grid .pc').filter({ hasText: 'Alice' });
    await pc.locator('button.btn-ok').click();
    await expect(page.locator('#mo-tx')).toHaveClass(/open/);

    // Fill and submit debit
    await page.fill('#tx-amount', '30');
    await page.locator('#mo-tx button:has-text("Abbuchen")').click();
    await expect(page.locator('#mo-tx')).not.toHaveClass(/open/, { timeout: 5000 });

    // Balance should be 100 - 30 = 70
    await page.waitForTimeout(500);
    await expect(page.locator('#players-balance-grid .pc').filter({ hasText: 'Alice' })).toContainText(/70/);
  });

  test('09 — Admin slot management: assign player to slot', async ({ page }) => {
    await navigateAdmin(page, 'admin-plan');
    await expect(page.locator('#view-admin-plan')).toHaveClass(/active/);
    await page.waitForTimeout(500);

    // Select tomorrow's session in the date slider
    await page.locator(`#plan-strip .plan-chip[data-date="${TOMORROW}"]`).first().click();
    await page.waitForTimeout(500);

    // Click the first empty slot in the admin plan editor
    const firstEmpty = page.locator('#plan-slots-editor .admin-slot:not(.filled)').first();
    await expect(firstEmpty).toBeVisible({ timeout: 5000 });
    await firstEmpty.click();
    await expect(page.locator('#mo-slot')).toHaveClass(/open/);

    // Assign Alice to the slot
    const aliceBtn = page.locator('#mo-slot-list button:has-text("Alice")');
    await expect(aliceBtn).toBeVisible({ timeout: 5000 });
    await aliceBtn.click();
    await page.waitForTimeout(500);

    // Verify Alice appears in the slot editor
    await expect(page.locator('#plan-slots-editor')).toContainText('Alice');
  });

  test('10 — Settings: change team name via UI, soft tabs, iOS switches & session settings', async ({ page }) => {
    await navigateAdmin(page, 'settings');
    await expect(page.locator('#view-settings')).toHaveClass(/active/);

    // Verify soft tabs exist
    const tabGen = page.locator('#settings-tab-general');
    const tabSess = page.locator('#settings-tab-sessions');
    await expect(tabGen).toBeVisible();
    await expect(tabSess).toBeVisible();
    await expect(tabGen).toHaveClass(/active/);
    await expect(page.locator('#settings-panel-general')).toBeVisible();
    await expect(page.locator('#settings-panel-sessions')).not.toBeVisible();

    // Change team name in General tab
    await page.fill('#disp-team-name', '');
    await page.fill('#disp-team-name', 'New Team Name');

    // Switch to Sessions tab
    await tabSess.click();
    await expect(tabSess).toHaveClass(/active/);
    await expect(page.locator('#settings-panel-sessions')).toBeVisible();
    await expect(page.locator('#settings-panel-general')).not.toBeVisible();

    // Modify session settings: courts, price, cancel hours, auto-compact toggle
    await page.fill('#sr-courts', '3');
    await page.fill('#sr-cost', '20');
    await page.fill('#sys-cancel-hours', '8');
    
    // Toggle auto-compact slots via iOS switch
    const autoCompactCheck = page.locator('#sys-auto-compact-slots');
    const wasChecked = await autoCompactCheck.isChecked();
    await autoCompactCheck.click();
    expect(await autoCompactCheck.isChecked()).toBe(!wasChecked);

    // Save settings and await API response
    await page.evaluate(() => settingsAutoSave());
    await expect(page.locator('#settings-save-pill')).toHaveClass(/show/, { timeout: 5000 });

    // Reload and verify persistence
    await page.reload();
    await page.waitForLoadState('networkidle');
    await page.waitForTimeout(500);
    await expect(page.locator('#topbar-team-name')).toContainText('New Team Name');

    // Navigate back to settings and verify sessions tab values
    await navigateAdmin(page, 'settings');
    await page.locator('#settings-tab-sessions').click();
    await expect(page.locator('#sr-courts')).toHaveValue('3');
    await expect(page.locator('#sr-cost')).toHaveValue('20');
    await expect(page.locator('#sys-cancel-hours')).toHaveValue('8');
    expect(await page.locator('#sys-auto-compact-slots').isChecked()).toBe(!wasChecked);
  });

  test('11 — Add session via UI: create new session from admin plan', async ({ page }) => {
    await navigateAdmin(page, 'admin-plan');
    await expect(page.locator('#view-admin-plan')).toHaveClass(/active/);
    await page.waitForTimeout(500);

    // Click "Neue Session" button
    await page.click('button:has-text("Neue Session")');
    await expect(page.locator('#mo-add-session')).toHaveClass(/open/);

    // Pick a date 3 days from now
    const future = new Date();
    future.setDate(future.getDate() + 3);
    const futureDate = future.toISOString().split('T')[0];

    await page.fill('#add-sess-date', futureDate);
    await page.fill('#add-sess-start', '18:00');
    await page.fill('#add-sess-end', '20:00');

    // Create
    await page.locator('#mo-add-session .btn-pri').click();
    await expect(page.locator('#mo-add-session')).not.toHaveClass(/open/, { timeout: 5000 });
    // Session should now be in the date slider
    await expect(page.locator(`#plan-strip .plan-chip[data-date="${futureDate}"]`)).toBeVisible();
  });

  test('15 — Court Name inline editing via Court Section in Admin Plan', async ({ page, request }) => {
    await navigateAdmin(page, 'admin-plan');
    await expect(page.locator('#view-admin-plan')).toHaveClass(/active/);
    await page.locator(`#plan-strip .plan-chip[data-date="${TOMORROW}"]`).first().click();
    await page.waitForTimeout(500);

    // Find input for Court 1 (court index 0) and Court 2 (court index 1)
    const court1Input = page.locator('#court-name-input-0');
    const court2Input = page.locator('#court-name-input-1');
    await expect(court1Input).toBeVisible();
    await expect(court2Input).toBeVisible();

    // Change Court 1 name to "Center Court" and Court 2 name to "Court 7"
    await court1Input.fill('Center Court');
    await court1Input.dispatchEvent('change');
    await page.waitForTimeout(300);

    await court2Input.fill('Court 7');
    await court2Input.dispatchEvent('change');
    await page.waitForTimeout(500);

    // Verify session updated via API
    const sessRes = await request.get('/api.php/sessions');
    const sessList = await sessRes.json();
    const sess = sessList.find(s => s.date === TOMORROW);
    expect(sess.courtNames).toEqual(['Center Court', 'Court 7']);

    // Navigate to sessions view and verify labels on dashboard card
    if (await page.locator('#nav-sessions').isVisible()) {
      await page.click('#nav-sessions');
    } else {
      await page.click('#bnav-sessions');
    }
    await expect(page.locator('#view-sessions')).toHaveClass(/active/);
    await expect(page.locator('#sessions-container')).toContainText('Center Court');
    await expect(page.locator('#sessions-container')).toContainText('Court 7');
  });

  test('16 — Player Search and Sorting via UI', async ({ page, request }) => {
    // Add extra players
    await request.post('/api.php/players', {
      headers: { 'Content-Type': 'application/json', 'X-Token': aToken },
      data: { name: 'Zack', pin: '9999', admin: false }
    });
    await request.post('/api.php/players', {
      headers: { 'Content-Type': 'application/json', 'X-Token': aToken },
      data: { name: 'Berta', pin: '8888', admin: false }
    });

    await page.reload();
    await page.waitForLoadState('networkidle');
    await navigateAdmin(page, 'players');
    await expect(page.locator('#view-players')).toHaveClass(/active/);

    const grid = page.locator('#players-grid');
    await expect(grid).toContainText('Zack');
    await expect(grid).toContainText('Berta');
    await expect(grid).toContainText('Admin');

    // Search for "Berta"
    await page.fill('#player-search', 'Berta');
    await expect(grid).toContainText('Berta');
    await expect(grid).not.toContainText('Zack');

    // Clear search
    await page.fill('#player-search', '');
    await expect(grid).toContainText('Zack');
    await expect(grid).toContainText('Berta');

    // Sort Z-A
    await page.selectOption('#player-sort', 'name_desc');
    await page.waitForTimeout(300);
    const firstCard = grid.locator('.pc').first();
    await expect(firstCard).toContainText('Zack');
  });

  test('17 — Court Deactivation & Reactivation in Session Planner', async ({ page }) => {
    await navigateAdmin(page, 'admin-plan');
    await expect(page.locator('#view-admin-plan')).toHaveClass(/active/);
    await page.locator(`#plan-strip .plan-chip[data-date="${TOMORROW}"]`).first().click();
    await page.waitForTimeout(500);

    // Deactivate Court 2 (second .court-sep)
    const court2DeactivateBtn = page.locator('.court-sep button.btn-dan').last();
    await court2DeactivateBtn.click();

    // Confirm deactivation modal
    const delModal = page.locator('#mo-del-court');
    await expect(delModal).toHaveClass(/open/);
    await delModal.locator('.btn-dan').click();
    await expect(delModal).not.toHaveClass(/open/, { timeout: 5000 });

    // Verify Court 2 has cancelled notice/badge in admin plan
    await expect(page.locator('#plan-slots-editor')).toContainText(/storniert|Abgesagt/);

    // Check sessions view shows cancelled info
    if (await page.locator('#nav-sessions').isVisible()) {
      await page.click('#nav-sessions');
    } else {
      await page.click('#bnav-sessions');
    }
    await expect(page.locator('#view-sessions')).toHaveClass(/active/);

    // Navigate back to admin plan and reactivate Court 2
    await navigateAdmin(page, 'admin-plan');
    await page.locator(`#plan-strip .plan-chip[data-date="${TOMORROW}"]`).first().click();
    await page.waitForTimeout(500);

    const activateBtn = page.locator('.court-sep button.btn-ok').first();
    await activateBtn.click();
    await page.waitForTimeout(500);

    // Verify activate button changed back to deactivate
    await expect(page.locator('.court-sep button.btn-dan').last()).toBeVisible();
  });

  test('17b — Deleted court on manually created session stays deleted after reload', async ({ page }) => {
    await navigateAdmin(page, 'admin-plan');
    await expect(page.locator('#view-admin-plan')).toHaveClass(/active/);
    await page.waitForTimeout(400);

    // Create a new manual session for 5 days from now
    await page.click('button:has-text("Neue Session")');
    await expect(page.locator('#mo-add-session')).toHaveClass(/open/);

    const future = new Date();
    future.setDate(future.getDate() + 5);
    const futureDate = future.toISOString().split('T')[0];

    await page.fill('#add-sess-date', futureDate);
    await page.fill('#add-sess-start', '18:00');
    await page.fill('#add-sess-end', '20:00');
    await page.locator('#mo-add-session .btn-pri').click();
    await expect(page.locator('#mo-add-session')).not.toHaveClass(/open/, { timeout: 5000 });

    // Select the new session and verify 2 courts exist (from config.courts = 2)
    await page.locator(`#plan-strip .plan-chip[data-date="${futureDate}"]`).first().click();
    await page.waitForTimeout(400);
    await expect(page.locator('#plan-slots-editor .court-sep')).toHaveCount(2);

    // Deactivate Court 2
    await page.locator('#plan-slots-editor .court-sep').last().locator('button.btn-dan').click();
    const delModal = page.locator('#mo-del-court');
    await expect(delModal).toHaveClass(/open/);
    await delModal.locator('.btn-dan').click();
    await expect(delModal).not.toHaveClass(/open/, { timeout: 5000 });

    // Delete Court 2 permanently via trash button
    await page.locator('#plan-slots-editor .court-sep').last().locator('button.btn-dan:has(svg), #plan-slots-editor .court-sep button.btn-dan').last().click();
    const confirmModal = page.locator('#mo-confirm');
    await expect(confirmModal).toHaveClass(/open/);
    await page.locator('#mo-confirm-btn').click();
    await expect(confirmModal).not.toHaveClass(/open/, { timeout: 5000 });

    await expect(page.locator('#plan-slots-editor .court-sep')).toHaveCount(1);

    // Reload page, re-open Session Planner on that session, and verify Court 2 did NOT come back
    await page.reload();
    await page.waitForLoadState('networkidle');
    await navigateAdmin(page, 'admin-plan');
    await expect(page.locator('#view-admin-plan')).toHaveClass(/active/);
    await page.locator(`#plan-strip .plan-chip[data-date="${futureDate}"]`).first().click();
    await page.waitForTimeout(400);

    await expect(page.locator('#plan-slots-editor .court-sep')).toHaveCount(1);
  });

  test('18 — Privacy Mode UI Toggle & Anonymous Card Display', async ({ page, request }) => {
    // Book tomorrow's session with a player and set custom location
    const pRes = await request.post('/api.php/players', {
      headers: { 'Content-Type': 'application/json', 'X-Token': aToken },
      data: { name: 'HiddenPlayer', pin: '4444', admin: false }
    });
    const player = await pRes.json();
    await request.put(`/api.php/sessions/${TOMORROW}`, {
      headers: { 'Content-Type': 'application/json', 'X-Token': aToken },
      data: {
        courts: [[player.id, null, null, null], [null, null, null, null]],
        location: 'Geheimstraße 42'
      }
    });

    // Navigate to settings and enable privacy mode
    await navigateAdmin(page, 'settings');
    await expect(page.locator('#view-settings')).toHaveClass(/active/);

    const privCheck = page.locator('#disp-privacy-mode');
    if (!await privCheck.isChecked()) {
      await privCheck.check();
    }
    if (await page.locator('button[onclick="saveDisplaySettings()"]').isVisible()) {
      await page.locator('button[onclick="saveDisplaySettings()"]').click();
    } else {
      await page.waitForTimeout(600);
    }

    // Clear session to simulate anonymous visitor
    await page.evaluate(() => {
      localStorage.clear();
      sessionStorage.clear();
    });
    await page.reload();
    await page.waitForLoadState('networkidle');

    // Close welcome overlay if open
    const welcome = page.locator('#welcome-overlay');
    if (await welcome.isVisible()) {
      const closeBtn = welcome.locator('.modal-close, button:has-text("Schließen"), button:has-text("✕")').first();
      if (await closeBtn.isVisible()) await closeBtn.click();
    }

    // Check sessions view: "Gebucht" is displayed, but neither "HiddenPlayer" nor "Geheimstraße 42" are shown
    const container = page.locator('#sessions-container');
    await expect(container).toContainText('Gebucht');
    await expect(container).not.toContainText('HiddenPlayer');
    await expect(container).not.toContainText('Geheimstraße 42');
  });

  test('22 — Self-Service Profile: Change own PIN and contact email via profile menu', async ({ page, request }) => {
    // 1. Open profile menu and click PIN ändern
    await openProfileMenu(page);
    const changePinBtn = page.locator('button:has-text("PIN ändern"):visible');
    await expect(changePinBtn).toBeVisible({ timeout: 5000 });
    await changePinBtn.click();

    // 2. Fill PIN change modal
    const pinModal = page.locator('#mo-user-pin');
    await expect(pinModal).toHaveClass(/open/);
    await page.fill('#cup-old', '1111');
    await page.fill('#cup-new1', '4321');
    await page.fill('#cup-new2', '4321');
    await page.click('#mo-user-pin button:has-text("PIN speichern")');
    await expect(pinModal).not.toHaveClass(/open/, { timeout: 5000 });

    // 3. Open profile menu and change email
    await openProfileMenu(page);
    const changeEmailBtn = page.locator('button:has-text("E-Mail-Einstellungen"):visible');
    await expect(changeEmailBtn).toBeVisible({ timeout: 5000 });
    await changeEmailBtn.click();

    // 4. Fill contact modal
    const contactModal = page.locator('#mo-user-contact');
    await expect(contactModal).toHaveClass(/open/);
    await page.fill('#cuc-contact', 'admin@courtle.test');
    await page.click('#mo-user-contact button:has-text("Speichern")');
    await expect(contactModal).not.toHaveClass(/open/, { timeout: 5000 });

    // 5. Verify email updated in players list
    const me = await (await request.get('/api.php/me', {
      headers: { 'X-Token': aToken },
    })).json();
    const players = await (await request.get('/api.php/players')).json();
    const myPlayer = players.find(p => p.id === me.player_id);
    expect(myPlayer.contact).toBe('admin@courtle.test');

    // 6. Verify new PIN works for authentication
    const authTest = await (await request.post('/api.php/auth', {
      data: { player_id: me.player_id, pin: '4321' },
    })).json();
    expect(authTest.token).toBeDefined();
  });

  test('23 — Admin Transaction History: Edit and delete transaction via history UI', async ({ page }) => {
    await navigateAdmin(page, 'history');
    await expect(page.locator('#view-history')).toHaveClass(/active/);
    await page.click('#fin-tab-players');

    // Initial transaction from beforeEach should be present in history list
    const histList = page.locator('#history-list');
    await expect(histList).toBeVisible();
    await expect(histList).toContainText('deposit');
    await expect(histList).toContainText('100');

    // Click edit pencil button
    const editBtn = histList.locator('.history-card-actions button').first();
    await expect(editBtn).toBeVisible();
    await editBtn.click();

    // Verify edit transaction modal opens
    const editModal = page.locator('#mo-edit-tx');
    await expect(editModal).toHaveClass(/open/);

    // Update amount and note
    await page.fill('#etx-amount', '150');
    await page.fill('#etx-note', 'deposit updated');
    await editModal.locator('button:has-text("Speichern")').click();
    await expect(editModal).not.toHaveClass(/open/, { timeout: 5000 });

    // Verify updated transaction in list
    await expect(histList).toContainText('deposit updated');
    await expect(histList).toContainText('150');

    // Click edit pencil again to delete
    await editBtn.click();
    await expect(editModal).toHaveClass(/open/);
    await editModal.locator('button:has-text("Löschen")').click();

    // Delete confirmation modal opens
    const delModal = page.locator('#mo-delete-tx-confirm');
    await expect(delModal).toHaveClass(/open/);
    await delModal.locator('button.btn-dan').click();
    await expect(delModal).not.toHaveClass(/open/, { timeout: 5000 });

    // Transaction should now be deleted from list
    await expect(histList).not.toContainText('deposit updated');
  });

  test('24 — Billing view: open list, batch charge with direct payment, revert', async ({ page, request }) => {
    const H = { 'Content-Type': 'application/json', 'X-Token': aToken };
    const players = await (await request.get('/api.php/players')).json();
    const alice = players.find(p => p.name === 'Alice');
    const mk = async (date) => {
      const r = await (await request.put('/api.php/sessions/new', { headers: H, data: { date, courts: [[null,null,null,null]], timeStart: '1900', timeEnd: '2100' } })).json();
      const id = r.id || date;
      const b = await request.post(`/api.php/sessions/${id}/book`, { headers: H, data: { court_index: 0, slot_index: 0, player_id: alice.id } });
      expect(b.status()).toBe(200);
      return id;
    };
    const s1 = await mk('2020-03-03');
    await mk('2020-03-05');

    await page.reload();
    await page.waitForLoadState('networkidle');
    await page.waitForTimeout(1000);

    // Badge shows 2 open sessions
    await expect(page.locator('#nav-billing-count')).toHaveText('2');
    await navigateAdmin(page, 'billing');
    await expect(page.locator('#view-billing')).toHaveClass(/active/);
    await expect(page.locator('#billing-content .billing-item')).toHaveCount(2);

    // Batch charge both, Alice paid directly for the first session
    await page.locator('#billing-footer-btn').click();
    await expect(page.locator('#mo-billing')).toHaveClass(/open/);
    await page.locator('#mo-billing-body details').first().locator('summary').click();
    await page.locator('#mo-billing-body details').first().locator('input[type=checkbox]').first().check();
    await page.locator('#mo-billing-foot .btn-pri').click();
    await page.locator('#mo-billing-foot .btn-pri').click();
    await expect(page.locator('#mo-billing')).not.toHaveClass(/open/, { timeout: 5000 });
    await expect(page.locator('#billing-content .empty')).toBeVisible();

    // Balance: 100 - 2*10 + 10 (direct payment)
    const after = await (await request.get('/api.php/players', { headers: H })).json();
    expect(after.find(p => p.id === alice.id).balance).toBe(90);

    // Revert from "Abgerechnet" tab
    await page.click('#billing-tab-charged');
    await expect(page.locator('#billing-content .billing-item')).toHaveCount(2);
    await page.locator('#billing-content .billing-item .btn-dan').first().click();
    await page.locator('#mo-confirm-btn').click();
    await expect(page.locator('#billing-content .billing-item')).toHaveCount(1);
    await page.click('#billing-tab-open');
    await expect(page.locator('#billing-content .billing-item')).toHaveCount(1);
  });

  test('25 — Billing view & modal: live custom total price, Splitwise division and player outlay with atomic revert', async ({ page, request }) => {
    const H = { 'Content-Type': 'application/json', 'X-Token': aToken };
    const pBob = await (await request.post('/api.php/players', { headers: H, data: { name: 'BobOutlay', pin: '3333', admin: false } })).json();
    const pCharlie = await (await request.post('/api.php/players', { headers: H, data: { name: 'Charlie', pin: '4444', admin: false } })).json();
    
    // Create past session with 3 players: Alice, BobOutlay, Charlie
    const players = await (await request.get('/api.php/players')).json();
    const alice = players.find(p => p.name === 'Alice');
    const r = await (await request.put('/api.php/sessions/new', { headers: H, data: { date: '2020-04-01', courts: [[null,null,null,null]], timeStart: '1800', timeEnd: '2000' } })).json();
    const sid = r.id;
    await request.post(`/api.php/sessions/${sid}/book`, { headers: H, data: { court_index: 0, slot_index: 0, player_id: alice.id } });
    await request.post(`/api.php/sessions/${sid}/book`, { headers: H, data: { court_index: 0, slot_index: 1, player_id: pBob.id } });
    await request.post(`/api.php/sessions/${sid}/book`, { headers: H, data: { court_index: 0, slot_index: 2, player_id: pCharlie.id } });

    await page.reload();
    await page.waitForLoadState('networkidle');
    await page.waitForTimeout(500);

    await navigateAdmin(page, 'billing');
    await expect(page.locator('#view-billing')).toHaveClass(/active/);

    // Open review modal for this session
    const item = page.locator('.billing-item', { hasText: '1. Apr' }).first();
    await item.locator('button:has-text("Prüfen")').click();
    await expect(page.locator('#mo-billing')).toHaveClass(/open/);

    // Step 1: change total session price to 40.00
    const priceInput = page.locator('#mo-billing .billing-total-price-input').first();
    await priceInput.fill('40');
    await priceInput.dispatchEvent('input');
    await page.waitForTimeout(200);

    // Select BobOutlay as payer
    const payerSelect = page.locator('#mo-billing .billing-payer-select').first();
    await payerSelect.selectOption(`player:${pBob.id}`);
    await page.waitForTimeout(200);

    // Advance to step 2
    await page.locator('#mo-billing-foot .btn-pri').click();
    await page.waitForTimeout(300);

    // In step 2 preview, verify BobOutlay has outlay badge (+ 40,00 €)
    const bobRow = page.locator('#mo-billing-body .billing-delta-row, #mo-billing-body tr', { hasText: 'BobOutlay' });
    await expect(bobRow).toContainText('40,00');

    // Finish charging
    await page.locator('#mo-billing-foot .btn-pri').click();
    await expect(page.locator('#mo-billing')).not.toHaveClass(/open/, { timeout: 5000 });

    // Check balances via API:
    // Bob started with 0, outlay +40.00, debit -13.34 (Splitwise extra cent) -> +26.66
    const updatedPlayers = await (await request.get('/api.php/players', { headers: H })).json();
    expect(updatedPlayers.find(p => p.id === pBob.id).balance).toBe(26.66);
    // Alice had 100, -13.33 -> 86.67
    expect(updatedPlayers.find(p => p.id === alice.id).balance).toBe(86.67);
    expect(updatedPlayers.find(p => p.id === pCharlie.id).balance).toBe(-13.33);

    // Check that expense was created and is visible in History -> Platzkosten tab
    await navigateAdmin(page, 'history');
    await page.click('#hist-tab-expenses');
    await expect(page.locator('#expenses-container')).toBeVisible();
    await expect(page.locator('#expenses-container')).toContainText('40,00');
    await expect(page.locator('#expenses-container')).toContainText('BobOutlay');

    // Navigate back to Billing -> Abgerechnet tab and revert
    await navigateAdmin(page, 'billing');
    await page.click('#billing-tab-charged');
    await page.locator('.billing-item .btn-dan').first().click();
    await page.locator('#mo-confirm-btn').click();
    await page.waitForTimeout(500);

    // Check balances reverted
    const revertedPlayers = await (await request.get('/api.php/players', { headers: H })).json();
    expect(revertedPlayers.find(p => p.id === pBob.id).balance).toBe(0);
    expect(revertedPlayers.find(p => p.id === alice.id).balance).toBe(100);
    expect(revertedPlayers.find(p => p.id === pCharlie.id).balance).toBe(0);
  });

  test('26 — Billing view: defer session, verify badge decrement, verify deferred tab, undefer', async ({ page, request }) => {
    const H = { 'Content-Type': 'application/json', 'X-Token': aToken };
    const players = await (await request.get('/api.php/players')).json();
    const alice = players.find(p => p.name === 'Alice');
    
    // Create 2 past sessions with booking
    const mk = async (date) => {
      const r = await (await request.put('/api.php/sessions/new', { headers: H, data: { date, courts: [[null,null,null,null]], timeStart: '1900', timeEnd: '2100' } })).json();
      const id = r.id || date;
      await request.post(`/api.php/sessions/${id}/book`, { headers: H, data: { court_index: 0, slot_index: 0, player_id: alice.id } });
      return id;
    };
    const s1 = await mk('2020-04-10');
    const s2 = await mk('2020-04-12');

    await page.reload();
    await page.waitForLoadState('networkidle');

    // Badge shows 2 open sessions
    await expect(page.locator('#nav-billing-count')).toHaveText('2');
    await navigateAdmin(page, 'billing');
    await expect(page.locator('#view-billing')).toHaveClass(/active/);
    await expect(page.locator('#billing-content .billing-item')).toHaveCount(2);

    // Defer the first session
    const firstItem = page.locator('#billing-content .billing-item').first();
    const deferBtn = firstItem.locator('button', { hasText: 'Zurückstellen' });
    await expect(deferBtn).toBeVisible();
    await deferBtn.click();

    // Verify badge decreased to 1 and only 1 open session remains
    await expect(page.locator('#nav-billing-count')).toHaveText('1');
    await expect(page.locator('#billing-content .billing-item')).toHaveCount(1);

    // Switch to "Zurückgestellt" tab
    await page.click('#billing-tab-deferred');
    await expect(page.locator('#billing-content .billing-item')).toHaveCount(1);
    await expect(page.locator('#billing-content .billing-item .badge')).toContainText('Zurückgestellt');

    // Undefer
    const undeferBtn = page.locator('#billing-content .billing-item button', { hasText: 'Wieder vorlegen' });
    await expect(undeferBtn).toBeVisible();
    await undeferBtn.click();

    // Verify deferred tab is now empty
    await expect(page.locator('#billing-content .empty')).toBeVisible();

    // Verify badge is back to 2
    await expect(page.locator('#nav-billing-count')).toHaveText('2');

    // Switch back to "Offen" tab and verify 2 items
    await page.click('#billing-tab-open');
    await expect(page.locator('#billing-content .billing-item')).toHaveCount(2);
  });

  test('26a — Billing view: deferred flag survives background polling and navigation from players view', async ({ page, request }) => {
    const H = { 'Content-Type': 'application/json', 'X-Token': aToken };
    const players = await (await request.get('/api.php/players')).json();
    const alice = players.find(p => p.name === 'Alice');

    const mk = async (date) => {
      const r = await (await request.put('/api.php/sessions/new', { headers: H, data: { date, courts: [[null,null,null,null]], timeStart: '1900', timeEnd: '2100' } })).json();
      const id = r.id || date;
      await request.post(`/api.php/sessions/${id}/book`, { headers: H, data: { court_index: 0, slot_index: 0, player_id: alice.id } });
      return id;
    };
    const s1 = await mk('2020-04-14');
    await mk('2020-04-16');

    await request.put(`/api.php/sessions/${s1}`, { headers: H, data: { billingDeferred: true } });

    await page.reload();
    await page.waitForLoadState('networkidle');

    await expect(page.locator('#nav-billing-count')).toHaveText('1');

    await navigateAdmin(page, 'players');
    await expect(page.locator('#view-players')).toHaveClass(/active/);

    await page.evaluate(() => pollLiveRefresh());

    await navigateAdmin(page, 'billing');
    await expect(page.locator('#view-billing')).toHaveClass(/active/);

    await expect(page.locator('#nav-billing-count')).toHaveText('1');
    await expect(page.locator('#billing-tab-open')).toContainText('(1)');
    await expect(page.locator('#billing-content .billing-item')).toHaveCount(1);

    await page.click('#billing-tab-deferred');
    await expect(page.locator('#billing-content .billing-item')).toHaveCount(1);
    await expect(page.locator('#billing-content .billing-item .badge')).toContainText('Zurückgestellt');
  });

  test('26b — Billing: mark player guests individually as directly paid', async ({ page, request }) => {
    const H = { 'Content-Type': 'application/json', 'X-Token': aToken };
    const aliceRes = await request.get('/api.php/players', { headers: H });
    const players = await aliceRes.json();
    const alice = players.find(p => p.name === 'Alice');
    expect(alice).toBeTruthy();

    const pastDate = '2020-04-05';
    const sRes = await request.put('/api.php/sessions/new', {
      headers: H,
      data: {
        date: pastDate,
        timeStart: '1800',
        timeEnd: '2000',
        courts: [[alice.id, `${alice.id}|g1`, `${alice.id}|g2`, null]],
      },
    });
    const sess = await sRes.json();

    await page.reload();
    await page.waitForLoadState('networkidle');
    await navigateAdmin(page, 'billing');
    await expect(page.locator('#view-billing')).toHaveClass(/active/);

    // Open billing modal for the session
    const item = page.locator('.billing-item', { hasText: '5. Apr' }).first();
    await item.locator('button', { hasText: 'Prüfen' }).click();
    await expect(page.locator('#mo-billing')).toHaveClass(/open/);

    // Verify Alice has 3 separate rows: own slot + Gast 1 + Gast 2
    const rows = page.locator('#mo-billing-body .billing-p-row');
    await expect(rows).toHaveCount(3);
    await expect(page.locator('#mo-billing-body .billing-p-row.is-guest')).toHaveCount(2);

    // Mark only Gast 1 as directly paid
    const g1Row = page.locator(`[id="billing-p-row-${sess.id}-${alice.id}|g1"]`);
    await g1Row.locator('input[type="checkbox"]').check();
    await expect(g1Row).toHaveClass(/is-direct/);

    // Step 2: verify debit 30,00 € and direct 10,00 €
    await page.locator('#mo-billing-foot .btn-pri').click();
    await expect(page.locator('#mo-billing-body')).toContainText('30,00 €');
    await expect(page.locator('#mo-billing-body')).toContainText('Direkt bezahlt: +10,00 €');

    // Finish billing
    await page.locator('#mo-billing-foot .btn-pri').click();
    await expect(page.locator('#mo-billing')).not.toHaveClass(/open/, { timeout: 5000 });

    // Verify Alice's balance reflects -30 + 10 = -20 delta
    const pAfter = await (await request.get('/api.php/players', { headers: H })).json();
    const aliceAfter = pAfter.find(p => p.id === alice.id);
    expect(aliceAfter.balance).toBe(alice.balance - 20);
  });

  test('27 — Player edit modal: change PIN and choose icon', async ({ page, request }) => {
    await navigateAdmin(page, 'players');
    await expect(page.locator('#view-players')).toHaveClass(/active/);

    // Open edit modal for Alice
    const pc = page.locator('#players-grid .pc').filter({ hasText: 'Alice' });
    await expect(pc).toBeVisible();
    await pc.locator('button.btn-sec').first().click();
    await expect(page.locator('#mo-player')).toHaveClass(/open/);

    // Verify PIN hint for existing player
    await expect(page.locator('#p-pin-hint')).toContainText('4-stellige');

    // Fill new PIN
    await page.fill('#p-pin', '5678');

    // Click icon chooser button
    await page.click('#mo-player button:has-text("Icon wählen")');
    await expect(page.locator('#mo-emoji')).toHaveClass(/open/);

    // Select 'rocket' icon
    const rocketBtn = page.locator('#emoji-grid button:has([data-lucide="rocket"])');
    await rocketBtn.click();
    await expect(page.locator('#mo-emoji')).not.toHaveClass(/open/);

    // Preview inside #mo-player should now show rocket
    await expect(page.locator('#p-avatar-preview-icon')).toHaveAttribute('data-lucide', 'rocket');

    // Save player
    await page.locator('#mo-player button:has-text("Speichern")').click();
    await expect(page.locator('#mo-player')).not.toHaveClass(/open/, { timeout: 5000 });

    // Verify player card has rocket icon
    const updatedPc = page.locator('#players-grid .pc').filter({ hasText: 'Alice' });
    await expect(updatedPc.locator('.pc-av [data-lucide="rocket"]')).toBeVisible();

    // Verify API player data via request
    const players = await (await request.get('/api.php/players')).json();
    const alice = players.find(p => p.name.includes('Alice'));
    expect(alice.emoji).toBe('rocket');

    // Verify login with new PIN (5678) works via /api.php/auth
    const loginRes = await request.post('/api.php/auth', {
      data: { player_id: alice.id, pin: '5678' }
    });
    expect(loginRes.status()).toBe(200);
    const loginData = await loginRes.json();
    expect(loginData.token).toBeTruthy();
  });

  test('28 — Invoice-Session Linking: uninvoiced sessions, batch invoice creation & badges', async ({ request, page }) => {
    const H = { 'Content-Type': 'application/json', 'X-Token': aToken };
    const players = await (await request.get('/api.php/players', { headers: H })).json();
    const alice = players.find(p => p.name === 'Alice');
    expect(alice).toBeTruthy();

    // Create two past sessions with Alice booked
    const s1 = await (await request.put('/api.php/sessions/new', {
      headers: H,
      data: { date: '2025-05-01', timeStart: '19:00', timeEnd: '21:00', courts: [[alice.id, null, null, null]] },
    })).json();
    const s2 = await (await request.put('/api.php/sessions/new', {
      headers: H,
      data: { date: '2025-05-08', timeStart: '19:00', timeEnd: '21:00', courts: [[alice.id, null, null, null]] },
    })).json();

    // Charge session 1 via team_abo (leaves no expense/invoice linked yet)
    const chRes = await request.post('/api.php/charge', {
      headers: H,
      data: { items: [{ id: s1.id, paid_pids: [] }] },
    });
    expect(chRes.status()).toBe(200);

    await page.reload();
    await page.waitForLoadState('networkidle');
    await navigateAdmin(page, 'billing');
    await expect(page.locator('#view-billing')).toHaveClass(/active/);

    // Both past sessions should show under "Rechnung offen (2)"
    const uninvTab = page.locator('#billing-tab-uninvoiced');
    await expect(uninvTab).toContainText('Rechnung offen (2)');
    await uninvTab.click();

    await expect(page.locator('#billing-content')).toContainText('1. Mai 25');
    await expect(page.locator('#billing-content')).toContainText('8. Mai 25');

    // Select both uninvoiced sessions and open invoice modal
    const selectAll = page.locator('#billing-content input[type="checkbox"]').first();
    await selectAll.check();
    await expect(page.locator('#billing-footer-btn')).toBeEnabled();
    await expect(page.locator('#billing-footer-btn')).toContainText('Rechnung für Auswahl erfassen');
    await page.click('#billing-footer-btn');

    await expect(page.locator('#mo-expense')).toHaveClass(/open/);
    await expect(page.locator('#ex-amount')).toHaveValue('20.00');
    await expect(page.locator('#ex-reconcile-bar')).toContainText('2 Sessions ausgewählt');
    await expect(page.locator('#ex-reconcile-bar')).toContainText('Entspricht Rechnungsbetrag');

    await page.fill('#ex-note', 'Rechnung Mai 2025');
    await page.locator('#mo-expense button:has-text("Speichern")').click();
    await expect(page.locator('#mo-expense')).not.toHaveClass(/open/, { timeout: 5000 });

    // API should persist session_ids on the created expense
    const expenses = await (await request.get('/api.php/expenses', { headers: H })).json();
    const maiExp = expenses.find(e => e.note === 'Rechnung Mai 2025');
    expect(maiExp).toBeTruthy();
    expect(maiExp.session_ids).toEqual(expect.arrayContaining([s1.id, s2.id]));

    // Tab count drops to 0 and empty state renders
    await expect(uninvTab).toContainText('Rechnung offen (0)');
    await expect(page.locator('#billing-content')).toContainText('Alle Sessions abgedeckt');

    // Charged & Open tabs show the green invoice badge on those sessions
    await page.click('#billing-tab-charged');
    await expect(page.locator('#billing-content')).toContainText('Rechnung: Rechnung Mai 2025');
    await page.click('#billing-tab-open');
    await expect(page.locator('#billing-content')).toContainText('Rechnung: Rechnung Mai 2025');

    // Finances ledger shows the invoice with "2 Sessions" badge
    await navigateAdmin(page, 'history');
    await page.click('#hist-tab-expenses');
    await expect(page.locator('#expenses-container')).toContainText('Rechnung Mai 2025');
    await expect(page.locator('#expenses-container')).toContainText('2 Sessions');

    // Reverting session 1 player charge must NOT delete the multi-session operator invoice
    const revRes = await request.delete(`/api.php/charge/${s1.id}`, { headers: H });
    expect(revRes.status()).toBe(200);
    const expensesAfterRev = await (await request.get('/api.php/expenses', { headers: H })).json();
    const stillThere = expensesAfterRev.find(e => e.id === maiExp.id);
    expect(stillThere).toBeTruthy();
    expect(stillThere.session_ids).toEqual(expect.arrayContaining([s1.id, s2.id]));
  });

  test('29 — No-billing session: mark from billing, excluded from open & uninvoiced, toggle in planner, free badge on dashboard', async ({ request, page }) => {
    const H = { 'Content-Type': 'application/json', 'X-Token': aToken };
    const players = await (await request.get('/api.php/players', { headers: H })).json();
    const alice = players.find(p => p.name === 'Alice');
    expect(alice).toBeTruthy();

    // 1. Create a past session with Alice booked
    const pastSess = await (await request.put('/api.php/sessions/new', {
      headers: H,
      data: { date: '2025-06-10', timeStart: '19:00', timeEnd: '21:00', courts: [[alice.id, null, null, null]] },
    })).json();
    expect(pastSess.id).toBeTruthy();

    await page.reload();
    await page.waitForLoadState('networkidle');

    // Badge should show 1 open billing session
    await expect(page.locator('#nav-billing-count')).toHaveText('1');
    await navigateAdmin(page, 'billing');
    await expect(page.locator('#view-billing')).toHaveClass(/active/);
    await expect(page.locator('#billing-tab-open')).toContainText('Offen (1)');
    await expect(page.locator('#billing-tab-uninvoiced')).toContainText('Rechnung offen (1)');

    // 2. Click "Ohne Abrechnung" in the Open tab
    const noBillBtn = page.locator('#billing-content .billing-item button', { hasText: 'Ohne Abrechnung' }).first();
    await expect(noBillBtn).toBeVisible();
    await noBillBtn.click();

    // Excluded from Open, Uninvoiced, and badge drops to 0
    await expect(page.locator('#nav-billing-count')).toBeHidden();
    await expect(page.locator('#billing-tab-open')).toContainText('Offen (0)');
    await expect(page.locator('#billing-tab-uninvoiced')).toContainText('Rechnung offen (0)');
    await expect(page.locator('#billing-content .empty')).toBeVisible();

    // Backend rejects charging a no-billing session
    const chRes = await request.post('/api.php/charge', {
      headers: H,
      data: { items: [{ id: pastSess.id, paid_pids: [] }] },
    });
    expect(chRes.status()).toBe(400);

    // 3. Open in Planner -> status "Ohne Abrechnung", toggle checked, price input disabled
    await page.evaluate((id) => {
      planGoToDate(id);
      showView('admin-plan');
      renderAdminPlan(true);
    }, pastSess.id);
    await expect(page.locator('#view-admin-plan')).toHaveClass(/active/);
    await expect(page.locator('#admin-plan-header-dynamic .status-pill')).toContainText('Ohne Abrechnung');
    await expect(page.locator('#plan-nobilling-toggle')).toBeChecked();
    await expect(page.locator('#plan-price-input')).toBeDisabled();

    // Re-enable billing via header button
    const enableBtn = page.locator('#admin-plan-header-dynamic button', { hasText: 'Abrechnung aktivieren' });
    await expect(enableBtn).toBeVisible();
    await enableBtn.click();

    await expect(page.locator('#nav-billing-count')).toHaveText('1');
    await expect(page.locator('#plan-nobilling-toggle')).not.toBeChecked();
    await expect(page.locator('#plan-price-input')).toBeEnabled();

    // 4. Future session toggled to "Ohne Abrechnung" shows "Kostenfrei" on dashboard
    const d = new Date();
    d.setDate(d.getDate() + 3);
    const futureDate = d.toISOString().slice(0, 10);
    const futureSess = await (await request.put('/api.php/sessions/new', {
      headers: H,
      data: { date: futureDate, timeStart: '18:00', timeEnd: '20:00', courts: [[alice.id, null, null, null]] },
    })).json();
    expect(futureSess.id).toBeTruthy();

    await page.reload();
    await page.waitForLoadState('networkidle');

    await page.evaluate((id) => {
      planGoToDate(id);
      showView('admin-plan');
      renderAdminPlan(true);
    }, futureSess.id);
    await page.locator('label.switch:has(#plan-nobilling-toggle)').click();
    await expect(page.locator('#admin-plan-header-dynamic .status-pill')).toContainText('Ohne Abrechnung');

    // Navigate to dashboard and verify "Kostenfrei" bubble
    await page.evaluate(() => showView('sessions'));
    await expect(page.locator('#view-sessions')).toHaveClass(/active/);
    await expect(page.locator('#sessions-container .sc-price-bubble.free').first()).toContainText('Kostenfrei');
  });

  test('30 — Editing series session timeStart & timeEnd updates dashboard and avoids duplicate virtual session', async ({ page, request }) => {
    const H = { 'Content-Type': 'application/json', 'X-Token': aToken };
    const players = await (await request.get('/api.php/players', { headers: H })).json();

    const d = new Date();
    d.setDate(d.getDate() + 1);
    const tomorrow = d.toISOString().slice(0, 10);
    const tomorrowDow = d.getDay();

    await request.post('/api.php/series', {
      headers: H,
      data: {
        name: 'Padel',
        daysOfWeek: [tomorrowDow],
        occurrences: 2,
        timeStart: '19:00',
        timeEnd: '21:00',
        courts: 2,
      },
    });

    // Materialize tomorrow's series session via booking (legacy-style without seriesId in payload)
    await request.post(`/api.php/sessions/${tomorrow}/book`, {
      headers: H,
      data: { player_id: players[0].id, court_index: 0, slot_index: 0, date: tomorrow },
    });

    await page.reload();
    await page.waitForLoadState('networkidle');

    // Dashboard initially shows 19:00–21:00
    await expect(page.locator('#sessions-container .sc')).toHaveCount(2);
    await expect(page.locator('#sessions-container .sc').first().locator('.sc-time-details')).toContainText('19:00–21:00');

    // Open Session Manager for tomorrow and edit timeStart then timeEnd separately
    await navigateAdmin(page, 'admin-plan');
    await expect(page.locator('#view-admin-plan')).toHaveClass(/active/);
    await page.locator('#plan-edit-toggle-btn').click();
    await expect(page.locator('#plan-time-start')).toBeVisible();

    await page.locator('#plan-time-start').fill('19:30');
    await page.locator('#plan-time-start').dispatchEvent('change');
    await expect(page.locator('#plan-save-indicator')).toHaveClass(/show/, { timeout: 5000 });

    await page.locator('#plan-time-end').fill('21:30');
    await page.locator('#plan-time-end').dispatchEvent('change');
    await expect(page.locator('#admin-plan-header-dynamic')).toContainText('19:30–21:30', { timeout: 5000 });

    // No duplicate tab in Session Manager for tomorrow
    const tomorrowTabs = await page.evaluate((dt) => {
      return getAllSessionsAdmin().filter(s => s.date === dt).length;
    }, tomorrow);
    expect(tomorrowTabs).toBe(1);

    // Switch back to Main Dashboard WITHOUT reload: must show 19:30–21:30 and no duplicate card
    await page.evaluate(() => showView('sessions'));
    await expect(page.locator('#view-sessions')).toHaveClass(/active/);
    await expect(page.locator('#sessions-container .sc')).toHaveCount(2);
    await expect(page.locator('#sessions-container .sc').first().locator('.sc-time-details')).toContainText('19:30–21:30');
  });
});

// ── Public booking flow: fresh login via welcome + PIN overlay ──


test.describe('UI E2E Suite — Public Booking Flow', () => {

  const TOMORROW = (() => {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    return d.toISOString().split('T')[0];
  })();

  test.beforeEach(async ({ request, page }) => {
    await request.post('/api.php/test-reset');

    // Setup baseline via API — no auto-login
    const admin = await (await request.post('/api.php/players', {
      data: { name: 'Admin', pin: '1111' },
    })).json();

    const auth = await (await request.post('/api.php/auth', {
      data: { player_id: admin.id, pin: '1111' },
    })).json();

    await request.put('/api.php/config', {
      headers: { 'Content-Type': 'application/json', 'X-Token': auth.token },
      data: { cost: '10', courts: '2', team_name: 'Test Club' },
    });

    // Create Alice (player who will book)
    await request.post('/api.php/players', {
      headers: { 'Content-Type': 'application/json', 'X-Token': auth.token },
      data: { name: 'Alice', pin: '2222', admin: false },
    });

    // Create tomorrow's session
    await request.put(`/api.php/sessions/${TOMORROW}`, {
      headers: { 'Content-Type': 'application/json', 'X-Token': auth.token },
      data: { courts: [[null, null, null, null], [null, null, null, null]] },
    });

    // Load page freshly — no localStorage token
    await page.goto('/');
    await page.waitForLoadState('networkidle');
    await page.waitForTimeout(500);
  });

  test('12 — Public booking: login via PIN overlay then book a slot', async ({ page }) => {
    // Welcome overlay should be open (no guestId set)
    const welcome = page.locator('#welcome-overlay');
    await expect(welcome).toHaveClass(/open/, { timeout: 5000 });

    // Pick Alice
    await page.click('#player-pick-grid .player-pick-btn:has-text("Alice")');
    await page.waitForTimeout(300);

    // PIN overlay should open
    const pinOverlay = page.locator('#upin-overlay');
    await expect(pinOverlay).toHaveClass(/open/);

    // Enter PIN 2222 via keypad
    const key2 = page.locator('.pkey').filter({ hasText: '2' }).first();
    for (let i = 0; i < 4; i++) await key2.click();
    await page.waitForTimeout(500);

    // PIN overlay should close — logged in
    await expect(pinOverlay).not.toHaveClass(/open/);
    await expect(welcome).not.toHaveClass(/open/);

    // Find the "Eintragen" button on the session card (German: session.book_slot)
    const bookBtn = page.locator('.sc .btn-pri').first();
    await expect(bookBtn).toBeVisible({ timeout: 5000 });
    await bookBtn.click();
    await page.waitForTimeout(800);

    // Verify Alice is now in a slot
    const aliceSlot = page.locator('.admin-slot:has(.slot-name)').first();
    await expect(aliceSlot).toBeVisible({ timeout: 5000 });
  });

  test('13 — Public booking: book slot then leave via "Abmelden" flow', async ({ page }) => {
    // Login as Alice
    await expect(page.locator('#welcome-overlay')).toHaveClass(/open/, { timeout: 5000 });
    await page.click('#player-pick-grid .player-pick-btn:has-text("Alice")');
    await page.waitForTimeout(300);
    await expect(page.locator('#upin-overlay')).toHaveClass(/open/);
    const key2 = page.locator('.pkey').filter({ hasText: '2' }).first();
    for (let i = 0; i < 4; i++) await key2.click();
    await page.waitForTimeout(500);
    await expect(page.locator('#upin-overlay')).not.toHaveClass(/open/);

    // Click the "Eintragen" button to book a slot
    const bookBtn = page.locator('.sc .btn-pri').first();
    await expect(bookBtn).toBeVisible({ timeout: 5000 });
    await bookBtn.click();
    await page.waitForTimeout(800);

    // Verify Alice is now in a slot (shows "you" indicator)
    const mySlot = page.locator('.admin-slot.me').first();
    await expect(mySlot).toBeVisible({ timeout: 5000 });

    // Click "Abmelden" to leave
    const leaveBtn = page.locator('.btn-dan:has-text("Abmelden")').first();
    await expect(leaveBtn).toBeVisible({ timeout: 5000 });
    await leaveBtn.click();

    // Confirm leave modal
    await expect(page.locator('#mo-leave-confirm')).toHaveClass(/open/);
    await page.locator('#mo-leave-confirm-btn').click();
    await page.waitForTimeout(800);

    // Verify Alice is no longer in a slot
    await expect(page.locator('.admin-slot.me')).not.toBeVisible();
  });

  test('14 — Charge via admin plan UI', async ({ page, request }) => {
    // Login as Admin via UI
    await expect(page.locator('#welcome-overlay')).toHaveClass(/open/, { timeout: 5000 });
    await page.click('#player-pick-grid .player-pick-btn:has-text("Admin")');
    await page.waitForTimeout(300);
    await expect(page.locator('#upin-overlay')).toHaveClass(/open/);
    const k = page.locator('.pkey').filter({ hasText: '1' }).first();
    for (let i = 0; i < 4; i++) await k.click();
    await page.waitForTimeout(500);

    // Get Alice's ID and admin token for API calls
    const players = await (await request.get('/api.php/players')).json();
    const alice = players.find(p => p.name === 'Alice');
    const adminRes = await request.post('/api.php/auth', { data: { player_id: players.find(p => p.name === 'Admin').id, pin: '1111' } });
    const aToken = (await adminRes.json()).token;

    // Give Alice deposit and book into a slot
    await request.post('/api.php/transactions', {
      headers: { 'Content-Type': 'application/json', 'X-Token': aToken },
      data: { player_id: alice.id, credit: true, amount: 50, date: '2026-05-01', note: 'deposit' },
    });
    await request.post(`/api.php/sessions/${TOMORROW}/book`, {
      headers: { 'Content-Type': 'application/json', 'X-Token': aToken },
      data: { court_index: 0, slot_index: 0, player_id: alice.id },
    });

    // Reload to reflect changes
    await page.reload();
    await page.waitForLoadState('networkidle');
    await page.waitForTimeout(1000);

    // Navigate to admin plan
    await navigateAdmin(page, 'admin-plan');
    await expect(page.locator('#view-admin-plan')).toHaveClass(/active/);
    await page.waitForTimeout(500);

    // Select tomorrow's session in the date slider
    await page.locator(`#plan-strip .plan-chip[data-date="${TOMORROW}"]`).first().click();
    await page.waitForTimeout(500);

    // Click "Abrechnen" / "Zur Abrechnung" in the header card
    const chargeBtn = page.locator('#admin-plan-header-dynamic button:has-text("Abrechnen"), #admin-plan-header-dynamic button:has-text("Zur Abrechnung")').first();
    await expect(chargeBtn).toBeVisible({ timeout: 5000 });
    await chargeBtn.click();
    await expect(page.locator('#mo-billing')).toHaveClass(/open/);

    // Step 1: Alice appears in the review list
    await expect(page.locator('#mo-billing-body')).toContainText('Alice');
    await page.locator('#mo-billing-foot .btn-pri').click(); // Weiter
    // Step 2: summary, then confirm
    await expect(page.locator('#mo-billing-body')).toContainText('Alice');
    await page.locator('#mo-billing-foot .btn-pri').click(); // Abrechnung abschließen
    await expect(page.locator('#mo-billing')).not.toHaveClass(/open/, { timeout: 5000 });
    await page.waitForTimeout(500);

    // Badge removed from session selector (status tags removed from plan view)
    // await expect(page.locator('#session-selector-box')).toContainText('Abgerechnet');
  });

  test('19 — Personal Financial Timeline ("Bilanz") & Gamified Runway', async ({ page, request }) => {
    const aRes = await request.get('/api.php/players');
    const players = await aRes.json();
    const alice = players.find(p => p.name === 'Alice');

    // Deposit 50€ for Alice and create booking
    const admin = players.find(p => p.name === 'Admin');
    const auth = await (await request.post('/api.php/auth', { data: { player_id: admin.id, pin: '1111' } })).json();
    await request.post('/api.php/transactions', {
      headers: { 'Content-Type': 'application/json', 'X-Token': auth.token },
      data: { player_id: alice.id, credit: true, amount: 50, date: '2026-05-01', note: 'Deposit' },
    });

    // Login as Alice via welcome + PIN keypad
    await page.click('#player-pick-grid button:has-text("Alice")');
    await expect(page.locator('#upin-overlay')).toHaveClass(/open/);
    const key2 = page.locator('.pkey', { hasText: '2' }).first();
    await key2.click(); await key2.click(); await key2.click(); await key2.click();
    await expect(page.locator('#upin-overlay')).not.toHaveClass(/open/, { timeout: 5000 });

    // Navigate to Bilanz
    if (await page.locator('#nav-my-transactions').isVisible()) {
      await page.click('#nav-my-transactions');
    } else {
      await page.click('#bnav-my-transactions');
    }
    await expect(page.locator('#view-my-transactions')).toHaveClass(/active/);

    // Verify Team-Kasse card and Runway indicator
    await expect(page.locator('#my-group-pool')).toBeVisible();
    await expect(page.locator('#my-runway-indicator')).toBeVisible();

    // Verify CSV download link exists
    await expect(page.locator('.btn-csv-link')).toBeVisible();

    // Switch to the admin session to control banner visibility in settings
    await page.evaluate(({ tok, pid }) => {
      localStorage.setItem('_tok', tok);
      localStorage.setItem('_guestId', pid);
    }, { tok: auth.token, pid: admin.id });
    await page.reload();
    await page.waitForLoadState('networkidle');

    // Both display toggles default to enabled
    await page.evaluate(() => showView('settings'));
    await expect(page.locator('#disp-show-team-pool')).toBeChecked();
    await expect(page.locator('#disp-show-runway-banner')).toBeChecked();

    // Hide the team cash pool only
    await page.locator('label.switch:has(#disp-show-team-pool)').click();
    await expect(page.locator('#settings-save-pill')).toHaveClass(/show/);
    await page.evaluate(() => showView('my-transactions'));
    await expect(page.locator('#my-group-pool')).not.toBeVisible();
    await expect(page.locator('#my-runway-indicator')).toBeVisible();

    // Hide the motivational runway banner as well
    await page.evaluate(() => showView('settings'));
    await page.locator('label.switch:has(#disp-show-runway-banner)').click();
    await expect(page.locator('#settings-save-pill')).toHaveClass(/show/);
    await page.evaluate(() => showView('my-transactions'));
    await expect(page.locator('#my-group-pool')).not.toBeVisible();
    await expect(page.locator('#my-runway-indicator')).not.toBeVisible();

    // Re-enable both banners
    await page.evaluate(() => showView('settings'));
    await page.locator('label.switch:has(#disp-show-team-pool)').click();
    await expect(page.locator('#settings-save-pill')).toHaveClass(/show/);
    await page.locator('label.switch:has(#disp-show-runway-banner)').click();
    await expect(page.locator('#settings-save-pill')).toHaveClass(/show/);
    await page.evaluate(() => showView('my-transactions'));
    await expect(page.locator('#my-group-pool')).toBeVisible();
    await expect(page.locator('#my-runway-indicator')).toBeVisible();
  });

  test('20 — Dark & Light Theme Toggle and Persistence', async ({ page }) => {
    // Check initial theme
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');

    // Login as Alice
    await page.click('#player-pick-grid button:has-text("Alice")');
    await expect(page.locator('#upin-overlay')).toHaveClass(/open/);
    const key2 = page.locator('.pkey', { hasText: '2' }).first();
    await key2.click(); await key2.click(); await key2.click(); await key2.click();
    await expect(page.locator('#upin-overlay')).not.toHaveClass(/open/, { timeout: 5000 });

    // Toggle theme to dark
    await page.evaluate(() => toggleTheme());
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');

    // Reload page to verify persistence
    await page.reload();
    await page.waitForLoadState('networkidle');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');

    // Toggle back to light
    await page.evaluate(() => toggleTheme());
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  });

  test('21 — In-App Update Prompt Banner and Manual Trigger', async ({ page }) => {
    // Verify manual update button exists in desktop/mobile menu
    await expect(page.locator('button[onclick*="forceAppUpdate"]').first()).toBeAttached();

    // Trigger update prompt banner via checkAppBuild with higher build number
    await page.evaluate(() => checkAppBuild(999));
    const banner = page.locator('#courtle-update-banner');
    await expect(banner).toBeVisible();
    await expect(banner).toContainText('Neues Update verfügbar');
    await expect(banner.locator('button.btn-pri')).toContainText('Jetzt aktualisieren');

    // Test dismiss button
    await banner.locator('.courtle-update-banner-close').click();
    await expect(banner).not.toBeVisible({ timeout: 3000 });
  });

  test('22 — Profile Email & Waitlist Notification Toggle Persistence', async ({ page }) => {
    // Login as Alice (PIN 2222)
    await page.click('#player-pick-grid button:has-text("Alice")');
    await expect(page.locator('#upin-overlay')).toHaveClass(/open/);
    const key2 = page.locator('.pkey', { hasText: '2' }).first();
    await key2.click(); await key2.click(); await key2.click(); await key2.click();
    await expect(page.locator('#upin-overlay')).not.toHaveClass(/open/, { timeout: 5000 });

    // Open profile email modal
    await page.evaluate(() => openChangeUserContactModal());
    await expect(page.locator('#mo-user-contact')).toHaveClass(/open/);

    // Default toggles are OFF
    const wlInput = page.locator('#cuc-notify-email');
    const chargeInput = page.locator('#cuc-notify-charge');
    const depositInput = page.locator('#cuc-notify-deposit');
    const wlSwitch = page.locator('#mo-user-contact label.switch:has(#cuc-notify-email)');
    const chargeSwitch = page.locator('#mo-user-contact label.switch:has(#cuc-notify-charge)');
    const depositSwitch = page.locator('#mo-user-contact label.switch:has(#cuc-notify-deposit)');
    await expect(wlInput).not.toBeChecked();
    await expect(chargeInput).not.toBeChecked();
    await expect(depositInput).not.toBeChecked();

    // Toggling ON without email shows validation toast and keeps modal open
    await page.fill('#cuc-contact', '');
    await chargeSwitch.click();
    await expect(chargeInput).toBeChecked();
    await page.click('#mo-user-contact button.btn-pri');
    await expect(page.locator('#mo-user-contact')).toHaveClass(/open/);

    // Enter valid email, enable all 3 toggles, and save
    await wlSwitch.click();
    await depositSwitch.click();
    await page.fill('#cuc-contact', 'alice@example.com');
    await page.click('#mo-user-contact button.btn-pri');
    await expect(page.locator('#mo-user-contact')).not.toHaveClass(/open/, { timeout: 5000 });

    // Reload and verify persistence
    await page.reload();
    await page.waitForLoadState('networkidle');
    await page.evaluate(() => openChangeUserContactModal());
    await expect(page.locator('#mo-user-contact')).toHaveClass(/open/);
    await expect(page.locator('#cuc-contact')).toHaveValue('alice@example.com');
    await expect(wlInput).toBeChecked();
    await expect(chargeInput).toBeChecked();
    await expect(depositInput).toBeChecked();

    // Toggle all OFF and save
    await wlSwitch.click();
    await chargeSwitch.click();
    await depositSwitch.click();
    await expect(wlInput).not.toBeChecked();
    await expect(chargeInput).not.toBeChecked();
    await expect(depositInput).not.toBeChecked();
    await page.click('#mo-user-contact button.btn-pri');
    await expect(page.locator('#mo-user-contact')).not.toHaveClass(/open/, { timeout: 5000 });

    await page.reload();
    await page.waitForLoadState('networkidle');
    await page.evaluate(() => openChangeUserContactModal());
    await expect(wlInput).not.toBeChecked();
    await expect(chargeInput).not.toBeChecked();
    await expect(depositInput).not.toBeChecked();
  });

  test('23 — Leave Confirm Modal Waitlist Notification Message', async ({ page, request }) => {
    const players = await (await request.get('/api.php/players')).json();
    const admin = players.find(p => p.name === 'Admin');
    const alice = players.find(p => p.name === 'Alice');
    const auth = await (await request.post('/api.php/auth', {
      data: { player_id: admin.id, pin: '1111' },
    })).json();
    const H = { 'Content-Type': 'application/json', 'X-Token': auth.token };

    const thomas = await (await request.post('/api.php/players', {
      headers: H,
      data: { name: 'Thomas', pin: '3333', admin: false },
    })).json();

    await request.put(`/api.php/sessions/${TOMORROW}`, {
      headers: H,
      data: {
        courts: [[alice.id, null, null, null], [null, null, null, null]],
        waitlist: [thomas.id],
      },
    });

    // Login as Alice (PIN 2222)
    await page.click('#player-pick-grid button:has-text("Alice")');
    await expect(page.locator('#upin-overlay')).toHaveClass(/open/);
    const key2 = page.locator('.pkey', { hasText: '2' }).first();
    await key2.click(); await key2.click(); await key2.click(); await key2.click();
    await expect(page.locator('#upin-overlay')).not.toHaveClass(/open/, { timeout: 5000 });

    await page.evaluate(() => loadState());

    // 1. Thomas has notify_email = 0 -> WhatsApp warning, no %%N%%
    await page.evaluate((d) => openLeaveConfirm(d), TOMORROW);
    const desc = page.locator('#mo-leave-desc');
    await expect(page.locator('#mo-leave-confirm')).toHaveClass(/open/);
    await expect(desc).not.toContainText('%%N%%');
    await expect(desc).toContainText(/Thomas[\s\S]*Thomas/);
    await expect(desc).toContainText('WhatsApp');
    await page.click('#mo-leave-confirm .mo-close');

    // 2. Thomas enables email notifications -> automatic email message, no WhatsApp, no %%N%%
    await request.put(`/api.php/players/${thomas.id}`, {
      headers: H,
      data: { contact: 'thomas@example.com', notify_email: 1 },
    });
    await page.evaluate(() => loadState());
    await page.evaluate((d) => openLeaveConfirm(d), TOMORROW);
    await expect(page.locator('#mo-leave-confirm')).toHaveClass(/open/);
    await expect(desc).not.toContainText('%%N%%');
    await expect(desc).toContainText(/Thomas[\s\S]*Thomas/);
    await expect(desc).toContainText('automatisch per E-Mail');
    await expect(desc).not.toContainText('WhatsApp');
    await page.click('#mo-leave-confirm .mo-close');

    // 3. Guest of Thomas on waitlist -> notifies Thomas (host) per email when opted in
    await request.put(`/api.php/sessions/${TOMORROW}`, {
      headers: H,
      data: {
        courts: [[alice.id, null, null, null], [null, null, null, null]],
        waitlist: [`${thomas.id}|g1`],
      },
    });
    await page.evaluate(() => loadState());
    await page.evaluate((d) => openLeaveConfirm(d), TOMORROW);
    await expect(page.locator('#mo-leave-confirm')).toHaveClass(/open/);
    await expect(desc).not.toContainText('%%N%%');
    await expect(desc).toContainText('Ein Gast von Thomas');
    await expect(desc).toContainText('automatisch per E-Mail');
    await expect(desc).not.toContainText('WhatsApp');
    await page.click('#mo-leave-confirm .mo-close');

    // 4. Guest of Thomas when Thomas opted out -> WhatsApp warning for Thomas
    await request.put(`/api.php/players/${thomas.id}`, {
      headers: H,
      data: { notify_email: 0 },
    });
    await page.evaluate(() => loadState());
    await page.evaluate((d) => openLeaveConfirm(d), TOMORROW);
    await expect(page.locator('#mo-leave-confirm')).toHaveClass(/open/);
    await expect(desc).not.toContainText('%%N%%');
    await expect(desc).toContainText('Ein Gast von Thomas');
    await expect(desc).toContainText('WhatsApp');
  });

  test('24 — Guest Removal Confirmation Modal with Waitlist Promotion', async ({ page, request }) => {
    const pageErrors = [];
    page.on('pageerror', err => pageErrors.push(err.message));

    const players = await (await request.get('/api.php/players')).json();
    const admin = players.find(p => p.name === 'Admin');
    const alice = players.find(p => p.name === 'Alice');
    const auth = await (await request.post('/api.php/auth', {
      data: { player_id: admin.id, pin: '1111' },
    })).json();
    const H = { 'Content-Type': 'application/json', 'X-Token': auth.token };

    const thomas = await (await request.post('/api.php/players', {
      headers: H,
      data: { name: 'Thomas', pin: '3333', admin: false },
    })).json();

    await request.put(`/api.php/sessions/${TOMORROW}`, {
      headers: H,
      data: {
        courts: [[alice.id, `${alice.id}|g1`, null, null], [null, null, null, null]],
        waitlist: [thomas.id],
      },
    });

    // Login as Alice (PIN 2222)
    await page.click('#player-pick-grid button:has-text("Alice")');
    await expect(page.locator('#upin-overlay')).toHaveClass(/open/);
    const key2 = page.locator('.pkey', { hasText: '2' }).first();
    await key2.click(); await key2.click(); await key2.click(); await key2.click();
    await expect(page.locator('#upin-overlay')).not.toHaveClass(/open/, { timeout: 5000 });

    await page.evaluate(async () => { await loadState(); renderSessions(); });

    const removeGuestBtn = page.locator('.slot-guest-remove').first();
    await expect(removeGuestBtn).toBeVisible({ timeout: 5000 });

    // 1. Thomas has notify_email = 0 -> modal shows guest title/desc + WhatsApp waitlist warning
    await removeGuestBtn.click();
    const modal = page.locator('#mo-leave-confirm');
    const title = page.locator('#mo-leave-title');
    const desc = page.locator('#mo-leave-desc');
    await expect(modal).toHaveClass(/open/);
    await expect(title).toHaveText('Gast abmelden');
    await expect(desc).toContainText('Bist du sicher, dass du deinen Gast abmelden möchtest?');
    await expect(desc).not.toContainText('%%N%%');
    await expect(desc).toContainText('Thomas');
    await expect(desc).toContainText('WhatsApp');

    // 2. Cancel keeps guest slot booked
    await page.click('#mo-leave-confirm .btn-sec');
    await expect(modal).not.toHaveClass(/open/);
    await expect(removeGuestBtn).toBeVisible();

    // 3. Thomas enables email notifications -> modal reflects automatic email
    await request.put(`/api.php/players/${thomas.id}`, {
      headers: H,
      data: { contact: 'thomas@example.com', notify_email: 1 },
    });
    await page.evaluate(async () => { await loadState(); renderSessions(); });
    await removeGuestBtn.click();
    await expect(modal).toHaveClass(/open/);
    await expect(desc).toContainText('automatisch per E-Mail');
    await expect(desc).not.toContainText('WhatsApp');

    // 4. Confirm removes guest slot and promotes Thomas while keeping Alice
    await page.click('#mo-leave-confirm-btn');
    await expect(modal).not.toHaveClass(/open/);
    await expect(page.locator('.slot-guest-remove')).toHaveCount(0);

    const sessionsAfter = await (await request.get('/api.php/sessions')).json();
    const updatedSess = sessionsAfter.find(s => s.date === TOMORROW);
    expect(updatedSess.waitlist).toEqual([]);
    expect(updatedSess.courts[0]).toContain(alice.id);
    expect(updatedSess.courts[0]).toContain(thomas.id);
    expect(updatedSess.courts[0]).not.toContain(`${alice.id}|g1`);

    // 5. Empty waitlist -> still shows confirmation modal without waitlist warning
    await request.put(`/api.php/sessions/${TOMORROW}`, {
      headers: H,
      data: {
        courts: [[alice.id, `${alice.id}|g1`, thomas.id, null], [null, null, null, null]],
        waitlist: [],
      },
    });
    await page.evaluate(async () => { await loadState(); renderSessions(); });
    await expect(removeGuestBtn).toBeVisible({ timeout: 5000 });
    await removeGuestBtn.click();
    await expect(modal).toHaveClass(/open/);
    await expect(title).toHaveText('Gast abmelden');
    await expect(desc).toContainText('Bist du sicher, dass du deinen Gast abmelden möchtest?');
    await expect(desc).not.toContainText('Warteliste');

    await page.click('#mo-leave-confirm-btn');
    await expect(modal).not.toHaveClass(/open/);
    await expect(page.locator('.slot-guest-remove')).toHaveCount(0);

    const sessionsFinal = await (await request.get('/api.php/sessions')).json();
    const finalSess = sessionsFinal.find(s => s.date === TOMORROW);
    expect(finalSess.courts[0]).toContain(alice.id);
    expect(finalSess.courts[0]).not.toContain(`${alice.id}|g1`);
    expect(pageErrors).toEqual([]);
  });

});
