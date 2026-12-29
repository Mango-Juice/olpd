import { chromium, expect } from '@playwright/test';
import { FIXTURE_INSTRUCTIONS } from './browser-fixtures';

/** Chapter 1 keeps going when an animation ends while a changed sound setting is still being written. */
const base = process.env.APP_URL ?? 'http://localhost:5173';
const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  // A slow disk: a write transaction stays open until `slowWrites` is switched off.
  await page.addInitScript({ content: `
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (...args) {
      const request = put.apply(this, args);
      const hold = () => { if (window.slowWrites) this.count().onsuccess = hold; };
      hold();
      return request;
    };` });
  await page.route('**/api/interpret', (route) => route.fulfill({ json: FIXTURE_INSTRUCTIONS[0].interpretation }));
  await page.goto(base);
  await page.getByRole('button', { name: '이야기 SKIP', exact: true }).click();
  await page.locator('#instruction').fill(FIXTURE_INSTRUCTIONS[0].text);
  await page.locator('#instruction').press('Enter');
  await expect(page.getByRole('button', { name: '일시정지' })).toBeVisible();
  await page.evaluate('window.slowWrites = true');
  await page.getByRole('button', { name: /소리/ }).first().click();
  // Longer than one 4.2 second action, so its animation ends during the write.
  await page.waitForTimeout(5000);
  await page.evaluate('window.slowWrites = false');
  await expect(page.locator('#instruction'), 'the next death lets the player write again').toBeVisible({ timeout: 15_000 });
  expect(errors).toEqual([]);
  console.log('Chapter 1 went on after a sound change was saved across the end of an animation.');
} finally { await browser.close(); }
