import type { Locator, Page } from '@playwright/test';
import type { StageRun } from '../../src/campaign/run';

const QA_STORAGE_KEY = 'one-line-per-death:qa:spatial-v1';

/** 장 고르기 화면에서 제목으로 찾은 장. */
export function chapterCard(page: Page, title = '비에 잠긴 회랑'): Locator {
  return page.locator('.roadmap-stop')
    .filter({ has: page.getByRole('heading', { name: title, exact: true }) });
}

export function enterChapter(page: Page, title?: string): Promise<void> {
  return chapterCard(page, title).getByRole('button', { name: /들어가기|이어 걷기/ }).click();
}

/** QA 저장에 2장 진행을 심고 그 장에 들어간다. */
export async function installChapterTwoRun(page: Page, base: string, run: StageRun): Promise<void> {
  await page.goto(`${base}/?qa=1`);
  await page.evaluate(({ key, run }) => localStorage.setItem(key, JSON.stringify({
    2: { label: '2장', run: { kind: 'world', run } },
  })), { key: QA_STORAGE_KEY, run });
  await page.reload();
  await enterChapter(page);
}

export function chapterTwoRun(page: Page): Promise<StageRun> {
  return page.evaluate((key) => JSON.parse(localStorage.getItem(key)!)['2'].run.run, QA_STORAGE_KEY);
}

/** 일반 진행이 IndexedDB에 저장한 문서 전체. */
export function storedCampaign(page: Page): Promise<any> {
  return page.evaluate(() => new Promise((resolve, reject) => {
    const opening = indexedDB.open('one-line-per-death:campaign');
    opening.onerror = () => reject(opening.error);
    opening.onsuccess = () => {
      const db = opening.result;
      const request = db.transaction('campaign').objectStore('campaign').get('root');
      request.onsuccess = () => { resolve(request.result); db.close(); };
      request.onerror = () => { reject(request.error); db.close(); };
    };
  }));
}
