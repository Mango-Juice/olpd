import { chromium, expect } from '@playwright/test';
import { FIXTURE_INSTRUCTIONS } from './browser-fixtures';

/**
 * Chapter 1 while a save is slow: it keeps going when an animation ends during a sound change,
 * and a second press of "다음 장면" does not skip the animation the first one starts.
 */
const base = process.env.APP_URL ?? 'http://localhost:5173';
const browser = await chromium.launch();
try {
  const errors: string[] = [];
  /** Starts a new Chapter 1 whose only note leads into the first pit. */
  const setOff = async () => {
    const page = await (await browser.newContext()).newPage();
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
    return page;
  };

  const sound = await setOff();
  await sound.evaluate('window.slowWrites = true');
  await sound.getByRole('button', { name: /소리/ }).first().click();
  // Longer than one 4.2 second action, so its animation ends during the write.
  await sound.waitForTimeout(5000);
  await sound.evaluate('window.slowWrites = false');
  await expect(sound.locator('#instruction'), 'the next death lets the player write again').toBeVisible({ timeout: 15_000 });

  const scenes = await setOff();
  await scenes.getByLabel('한 장면씩 보기').check();
  const next = scenes.getByRole('button', { name: '다음 장면' });
  await expect(next).toBeVisible({ timeout: 12_000 });
  await scenes.evaluate('window.slowWrites = true');
  await next.click();
  await next.click();
  await scenes.evaluate('window.slowWrites = false');
  await expect(next).toBeHidden();
  // The fall into the pit takes seconds to play; skipping it would open the composer at once.
  await scenes.waitForTimeout(1000);
  await expect(scenes.locator('#instruction'), 'the fall is still playing').toBeHidden();
  await expect(scenes.locator('#instruction')).toBeVisible({ timeout: 12_000 });
  expect(errors).toEqual([]);
  console.log('Chapter 1 went on after a sound change was saved across the end of an animation, and a double press skipped no scene.');
} finally { await browser.close(); }
