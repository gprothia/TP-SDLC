// UI tests generated from specs/RSA-007-find-my-rescues.md
import { test, expect } from '@playwright/test';
import { API, apiHeaders, apiToken, signIn } from './helpers';

test(
  'member searches own rescues with highlights, type filter, and sort',
  { tag: '@RSA-007-AC9' },
  async ({ page, request }) => {
    const tag = Date.now().toString(36);
    const aliceToken = await apiToken(request, 'alice');

    const r1 = await request.post(`${API}/v1/requests`, {
      headers: apiHeaders(aliceToken),
      data: {
        type: 'battery',
        location: `Downtown Lot ${tag}`,
        phone: '+1 555 010 3344',
        notes: `tested alternator-${tag}`,
      },
    });
    expect(r1.status()).toBe(201);
    const req1 = await r1.json();

    const r2 = await request.post(`${API}/v1/requests`, {
      headers: apiHeaders(aliceToken),
      data: {
        type: 'tow',
        location: `Oak Street Parking garage-${tag}`,
        phone: '+1 555 010 3344',
      },
    });
    expect(r2.status()).toBe(201);
    const req2 = await r2.json();

    await signIn(page, 'alice');
    await page.getByRole('link', { name: 'My requests' }).click();

    await page.getByLabel('Search rescues').fill(`alternator-${tag} garage-${tag}`);
    await page.getByRole('button', { name: 'Search' }).click();

    const table = page.getByRole('table', { name: 'Requests' });
    await expect(table.getByRole('link', { name: req1.id })).toBeVisible();
    await expect(table.getByRole('link', { name: req2.id })).toBeVisible();
    await expect(table.getByRole('link', { name: 'RSA-1001' })).toHaveCount(0);
    await expect(page.getByTestId('search-highlight').first()).toBeVisible();

    await page.getByRole('link', { name: 'Battery' }).click();
    await expect(table.getByRole('link', { name: req1.id })).toBeVisible();
    await expect(table.getByRole('link', { name: req2.id })).toHaveCount(0);

    await page.getByLabel('Sort').selectOption('oldest');
    await page.getByRole('button', { name: 'Search' }).click();
    await expect(page.getByLabel('Sort')).toHaveValue('oldest');
  },
);

test(
  'dispatcher searches rescues and views detail with receipt and copy controls',
  { tag: '@RSA-007-AC10' },
  async ({ page }) => {
    await signIn(page, 'dana');
    await page.getByRole('link', { name: 'All requests' }).click();

    await page.getByLabel('Search rescues').fill('I-80');
    await page.getByRole('button', { name: 'Search' }).click();

    const table = page.getByRole('table', { name: 'Requests' });
    await expect(table.getByRole('link', { name: 'RSA-1001' })).toBeVisible();

    await table.getByRole('link', { name: 'RSA-1001' }).click();
    await expect(page.getByText('Sam (Truck 12)')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Download receipt' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Copy summary' })).toBeVisible();
  },
);

test(
  'empty state escapes HTML and resets search and filters',
  { tag: '@RSA-007-AC11' },
  async ({ page, request }) => {
    const aliceToken = await apiToken(request, 'alice');
    const created = await request.post(`${API}/v1/requests`, {
      headers: apiHeaders(aliceToken),
      data: { type: 'tow', location: 'Elm Street & 4th', phone: '+1 555 010 5566' },
    });
    expect(created.status()).toBe(201);
    const req = await created.json();

    let dialogFired = false;
    page.on('dialog', () => {
      dialogFired = true;
    });

    await signIn(page, 'alice');
    await page.getByRole('link', { name: 'My requests' }).click();

    const xss = '<script>alert(1)</script>';
    await page.getByLabel('Search rescues').fill(xss);
    await page.getByRole('button', { name: 'Search' }).click();

    await expect(page.getByText('No matching rescues')).toBeVisible();
    await expect(page.getByText(xss)).toBeVisible();
    expect(dialogFired).toBe(false);

    await page.getByRole('link', { name: 'Reset search & filters' }).click();
    await expect(page.getByRole('table', { name: 'Requests' }).getByRole('link', { name: req.id })).toBeVisible();
  },
);
