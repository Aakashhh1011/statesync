import { expect, test } from '@playwright/test';

test.describe('StateSync End-to-End Acceptance Workflow', () => {
  test('offline-to-online recovery, cross-device sync, and conflict resolution', async ({
    page,
  }) => {
    const uniqueEmail = `e2e-${Date.now()}@statesync.test`;

    // 1. Register a real user
    await page.goto('/register');
    await page.getByPlaceholder('Alex Rivera').fill('E2E Judge');
    await page.getByPlaceholder('alex@company.com').fill(uniqueEmail);
    await page.getByPlaceholder('At least 6 characters').fill('Secret123!');
    await page.getByRole('button', { name: 'Create Account' }).click();

    await expect(page).toHaveURL(/\/overview/);
    await expect(page.getByText('Welcome back, E2E')).toBeVisible();

    // 2. Navigate to Dashboard Editor, create a dashboard & edit state
    await page.getByRole('link', { name: 'Dashboard Editor' }).click();
    await expect(page).toHaveURL(/\/editor/);

    await page.getByTestId('main-editor-new-dashboard-input').fill('Q4 Revenue Board');
    await page.getByTestId('main-editor-create-dashboard-btn').click();
    await expect(page.getByTestId('main-editor-active-dashboard-title')).toHaveText(
      'Q4 Revenue Board'
    );

    // Toggle offline mode in top bar and make offline edits
    await page.getByTestId('network-status-toggle').click();
    await expect(page.getByTestId('network-status-toggle')).toContainText('Offline');

    await page
      .getByTestId('main-editor-notes-textarea')
      .fill('Offline note saved directly to IndexedDB while disconnected.');

    // Wait for debounce -> IndexedDB pending counter appears
    await expect(page.getByTestId('topbar-sync-status')).toContainText('Pending');

    // Reconnect network -> auto-flushes queue to server
    await page.getByTestId('network-status-toggle').click();
    await expect(page.getByTestId('topbar-sync-status')).toContainText('Synced');

    // 3. Navigate to Live Cross-Device Demo (Device A Laptop & Device B Tablet side by side)
    await page.getByRole('link', { name: 'Live Demo' }).click();
    await expect(page).toHaveURL(/\/demo/);
    await expect(page.getByTestId('demo-device-a')).toBeVisible();
    await expect(page.getByTestId('demo-device-b')).toBeVisible();

    // Disconnect Device A
    await page.getByTestId('device-a-network-btn').click();
    await expect(page.getByTestId('device-a-network-btn')).toContainText('Offline');

    // Edit Device A offline
    await page.getByTestId('demo-a-notes-textarea').fill('Device A offline-only draft');

    // Verify Device B clearly indicates Device A has unsynchronized offline changes
    await expect(page.getByTestId('device-b-offline-warning')).toBeVisible({ timeout: 5000 });
    await expect(page.getByTestId('demo-b-notes-textarea')).not.toHaveValue(
      'Device A offline-only draft'
    );

    // Reconnect Device A -> pending changes sync -> Device B receives via Socket.IO
    await page.getByTestId('device-a-network-btn').click();
    await expect(page.getByTestId('demo-b-notes-textarea')).toHaveValue(
      'Device A offline-only draft',
      { timeout: 8000 }
    );

    // 4. Trigger Conflict Demo -> Detect -> Resolve -> Both Devices Converge
    await page.getByTestId('demo-trigger-conflict-btn').click();
    await expect(page.getByTestId('demo-conflict-banner')).toBeVisible({ timeout: 10000 });

    await page.getByTestId('demo-resolve-merge').click();
    await expect(page.getByTestId('demo-conflict-banner')).not.toBeVisible({ timeout: 5000 });

    // Both Device A and Device B must now have identical merged notes
    const notesA = await page.getByTestId('demo-a-notes-textarea').inputValue();
    const notesB = await page.getByTestId('demo-b-notes-textarea').inputValue();
    expect(notesA).toBe(notesB);
    expect(notesA).toContain('Device A (Laptop)');
    expect(notesA).toContain('Device B (Tablet)');

    // 5. Verify Recovery Modal on fresh session reload
    await page.evaluate(() => {
      sessionStorage.removeItem('statesync_recovery_checked');
    });
    await page.reload();
    await expect(page.getByTestId('recovery-modal')).toBeVisible({ timeout: 8000 });
    await page.getByTestId('resume-workspace-btn').click();
    await expect(page.getByTestId('recovery-modal')).not.toBeVisible();
  });
});
