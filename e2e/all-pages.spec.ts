import { expect, test } from '@playwright/test';

test.describe('StateSync All 12 Pages & Console Health Verification', () => {
  test('visits all 12 routes, toggles theme, checks layout and zero console/page errors', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    const consoleWarnings: string[] = [];
    const pageErrors: string[] = [];

    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        consoleErrors.push(msg.text());
      } else if (msg.type() === 'warning') {
        consoleWarnings.push(msg.text());
      }
    });
    page.on('pageerror', (err) => {
      pageErrors.push(err.message);
    });

    // 1. Landing Page
    await page.goto('/');
    await expect(
      page.getByText("Don't just save where users were.")
    ).toBeVisible();

    // 2. Login Page & Seeded Demo Credentials Button
    await page.goto('/login');
    await expect(page.getByText('Sign in to your account')).toBeVisible();
    await page.getByRole('button', { name: 'Use Seeded Demo Credentials' }).click();
    await expect(page.getByPlaceholder('you@company.com')).toHaveValue('demo@statesync.dev');
    await expect(page.getByPlaceholder('••••••••')).toHaveValue('Demo@12345');

    // 3. Register Page & create account
    const email = `pages-${Date.now()}@statesync.test`;
    await page.goto('/register');
    await page.getByPlaceholder('Alex Rivera').fill('Pages Inspector');
    await page.getByPlaceholder('alex@company.com').fill(email);
    await page.getByPlaceholder('At least 6 characters').fill('Password123!');
    await page.getByRole('button', { name: 'Create Account' }).click();

    // 4. Overview Dashboard
    await expect(page).toHaveURL(/\/overview/);
    await expect(page.getByText('Continue Working')).toBeVisible();

    // 5. My Workspaces
    await page.getByRole('link', { name: 'My Workspaces' }).click();
    await expect(page).toHaveURL(/\/workspaces/);
    await expect(page.getByText('Create New Workspace')).toBeVisible();

    // 6. Dashboard Editor
    await page.getByRole('link', { name: 'Dashboard Editor' }).click();
    await expect(page).toHaveURL(/\/editor/);
    await expect(page.getByTestId('main-editor-active-dashboard-title')).toBeVisible();

    // 7. Live Demo
    await page.getByRole('link', { name: 'Live Demo' }).click();
    await expect(page).toHaveURL(/\/demo/);
    await expect(page.getByTestId('topbar-sync-status')).toContainText('Demo Mode · Per-Device Sync');
    await expect(page.getByTestId('demo-device-a')).toBeVisible();
    await expect(page.getByTestId('demo-device-b')).toBeVisible();

    // Test Reset Demo button works
    await page.getByTestId('demo-reset-btn').click();
    await expect(page.getByTestId('demo-device-a')).toBeVisible({ timeout: 10000 });

    // 8. Recovery History
    await page.getByRole('link', { name: 'Recovery History' }).click();
    await expect(page).toHaveURL(/\/recovery/);
    await expect(page.getByText('Recorded Recovery Sessions')).toBeVisible();

    // 9. Connected Devices
    await page.getByRole('link', { name: 'Connected Devices' }).click();
    await expect(page).toHaveURL(/\/devices/);
    await expect(page.getByText('This Device')).toBeVisible();

    // 10. Conflict Resolution
    await page.getByRole('link', { name: 'Conflict Resolution' }).click();
    await expect(page).toHaveURL(/\/conflicts/);
    await expect(page.getByText('All devices are in sync')).toBeVisible();

    // 11. Sync Activity
    await page.getByRole('link', { name: 'Sync Activity' }).click();
    await expect(page).toHaveURL(/\/activity/);
    await expect(page.getByText('Visual Sync Timeline')).toBeVisible();

    // 12. Settings & Light/Dark Theme toggle
    await page.getByRole('link', { name: 'Settings' }).click();
    await expect(page).toHaveURL(/\/settings/);
    await expect(page.getByText('Offline Storage & PWA Status')).toBeVisible();

    await page.getByRole('button', { name: /Switch to Light Mode/i }).click();
    await expect(page.locator('html')).not.toHaveClass(/dark/);
    await page.getByRole('button', { name: /Switch to Dark Mode/i }).click();
    await expect(page.locator('html')).toHaveClass(/dark/);

    // Ensure zero uncaught page errors, zero console errors, and zero console warnings
    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
    expect(consoleWarnings).toEqual([]);
  });
});
