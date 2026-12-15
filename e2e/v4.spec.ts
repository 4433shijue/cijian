import { expect, test, type Page } from "@playwright/test";
import { seedJourney, openPhoneChat, readStore } from "./fixtures";

async function seedBook(page: Page, count: number) {
  await seedJourney(page);
  await page.evaluate(async (n) => {
    const path = "/src/db.ts";
    const { db } = await import(path);
    const s = await db.stories.get("fixture-story");
    await db.events.bulkPut(
      Array.from({ length: n }, (_, i) => {
        const seq = i + 1,
          versionId = "v" + seq,
          text =
            "第" +
            seq +
            "回，沿着书架走到窗边。" +
            "雨丝一点点洇湿书页。".repeat(59);
        return {
          id: "page" + seq,
          storyId: s.id,
          seq,
          round: seq,
          kind: "novel",
          origin: "ai",
          speaker: "",
          participants: s.roles.map((r: { id: string }) => r.id),
          input: "窗外下雨了。",
          text,
          facts: [],
          versions: [
            {
              id: versionId,
              text,
              input: "窗外下雨了。",
              facts: [],
              created: seq,
            },
          ],
          versionId,
          status: "complete",
          raw: "",
          error: "",
          review: false,
          deleted: false,
          collapsed: i < n - 1,
          created: seq,
        };
      }),
    );
  }, count);
}
const button = (p: Page, name: string) =>
  p.getByRole("button", { name, exact: true });
for (const count of [20, 200, 1000])
  test(count + " turns: latest page and older entries", async ({ page }) => {
    await seedBook(page, count);
    const start = Date.now();
    await page.goto("/#story/fixture-story");
    const rows = page.locator(".prose-event");
    await expect(rows).toHaveCount(Math.min(count, 40));
    await expect(rows.last()).toContainText("第" + count + "回");
    console.log(count, "turns, first page visible (ms)", Date.now() - start);
    if (count > 40) {
      await button(page, "载入前 40 回").click();
      await expect(rows).toHaveCount(80);
      await expect(rows.first()).toContainText("第" + (count - 79) + "回");
      await button(page, "回到故事底部").click();
      await expect(rows.last()).toBeInViewport();
    }
  });

test("novel theme and directional relationship survive reload and can be revoked", async ({
  page,
}) => {
  await seedJourney(page);
  await page.goto("/#story/fixture-story");
  await button(page, "故事设置").click();
  await page.getByLabel("阅读主题", { exact: true }).selectOption("夜间");
  await page.locator("summary").filter({ hasText: "双向关系档案" }).click();
  await button(page, "新增关系记录").click();
  await page.getByLabel("关系内容").fill("只在下雨天叫他小周。");
  await button(page, "确认写入").click();
  await expect(page.locator(".folio-record")).toContainText("已确认");
  await button(page, "交换").click();
  await expect(page.locator(".folio-record")).toHaveCount(0);
  await page.reload();
  await expect(page.locator(".story-page")).toHaveAttribute(
    "data-paper",
    "夜间",
  );
  await button(page, "故事设置").click();
  await page.locator("summary").filter({ hasText: "双向关系档案" }).click();
  await button(page, "撤销").click();
  await expect(page.locator(".folio-record")).toContainText("已撤销");
  expect(
    (await readStore(page, "stories")).find((s) => s.id === "fixture-story")
      .relations[0].stage,
  ).toBe("已撤销");
});
for (const width of [360, 390, 430, 768, 1024, 1440, 1920])
  test(width + "px shelf, reading and phone", async ({ page, browserName }) => {
    await page.setViewportSize({ width, height: width < 701 ? 844 : 960 });
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    const inspect = async (name: string) => {
      await expect
        .poll(() =>
          page.evaluate(
            () => document.documentElement.scrollWidth - innerWidth,
          ),
        )
        .toBeLessThanOrEqual(1);
      if (process.env.V4_SHOTS)
        await page.screenshot({
          animations: "disabled",
          path:
            process.env.V4_SHOTS +
            "/" +
            browserName +
            "-" +
            name +
            "-" +
            width +
            ".png",
        });
    };
    await seedJourney(page);
    const card = page.locator('a.story-card[href="#story/fixture-story"]');
    await expect(card).toBeVisible();
    await inspect("shelf");
    await card.click();
    await expect(page.locator(".story-reader-controls")).toBeVisible();
    await inspect("book");
    await button(page, "沉浸阅读").click();
    await expect(button(page, "退出阅读")).toBeInViewport();
    await button(page, "退出阅读").click();
    await openPhoneChat(page);
    await expect(
      page.getByLabel("手机消息内容", { exact: true }),
    ).toBeVisible();
    await inspect("phone");
    expect(errors).toEqual([]);
  });
