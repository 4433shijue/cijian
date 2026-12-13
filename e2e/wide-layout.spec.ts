import { expect, test } from "@playwright/test";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { openPhoneChat, seedJourney, seedPhone } from "./fixtures";

const directory = process.env.WIDE_LAYOUT_DIR;
test.skip(!directory, "Local before/after comparison requires a baseline directory");
for (const width of [768, 1024, 1440, 1920]) {
  test(`wide layout at ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.clock.setFixedTime(new Date("2026-12-10T10:00:00Z"));
    await seedJourney(page);
    await seedPhone(page);
    await page.evaluate(() => localStorage.setItem("little-scene-onboarding-v2", JSON.stringify({version:2,status:"complete"})));
    await page.reload();
    async function capture(name: string, selectors: string) {
      await page.evaluate(() => document.fonts.ready.then(() => true));
      const boxes = await page.locator(selectors).evaluateAll(es => es.map(e => e.getBoundingClientRect().toJSON()));
      const shot = await page.screenshot({ animations: "disabled", caret: "hide" });
      mkdirSync(directory!, {recursive:true});
      const path = join(directory!, width + "-" + name);
      if (process.env.RECORD_WIDE === "1") {
        writeFileSync(path + ".png", shot);
        writeFileSync(path + ".json", JSON.stringify(boxes));
      } else {
        expect(boxes).toEqual(JSON.parse(readFileSync(path + ".json","utf8")));
        expect(shot.equals(readFileSync(path + ".png"))).toBe(true);
      }
    }
    await expect(page.locator(".story-card")).toHaveCount(2);
    await capture("shelf",".hero,.story-grid,.page-heading,.sidebar");
    await page.goto("/#story/fixture-story");
    await expect(page.locator("#story-input")).toBeVisible();
    await capture("novel",".timeline,.composer,.story-toolbar,.sidebar");
    await openPhoneChat(page);
    await expect(page.locator(".phone-transcript")).toBeVisible();
    await capture("phone",".phone-transcript,.phone-chat-heading,.phone-conversations,.work-tabs");
  });
}
