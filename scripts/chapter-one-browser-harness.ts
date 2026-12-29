import type { Page } from "@playwright/test";

const productionEntry = /from\s+["']\/src\/CampaignShell\.tsx(?:\?[^"']*)?["']/;
const chapterEntry = 'from "/scripts/chapter-one-page.tsx"';

/**
 * Open Chapter 1 alone instead of the campaign. The Vite-transformed entry keeps
 * its StrictMode, fonts and stylesheet; only its root component is replaced.
 */
export async function installChapterOneBrowserHarness(page: Page): Promise<void> {
  await page.route("**/src/main.tsx*", async (route) => {
    const response = await route.fetch();
    const source = await response.text();
    const body = source.replace(productionEntry, chapterEntry);
    if (body === source) {
      throw new Error(
        "Chapter 1 browser harness could not find the CampaignShell entry import.",
      );
    }
    await route.fulfill({ response, body });
  });
}
