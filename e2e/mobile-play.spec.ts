import { test, expect, type Page } from "@playwright/test";
import { seedJourney, seedPhone, openPhoneChat } from "./fixtures";

async function prepare(page: Page) {
  await seedJourney(page);
  await seedPhone(page);
  await page.evaluate(async () => {
    const {db} = await import("/src/db.ts");
    const s = await db.stories.get("fixture-story");
    await db.stories.update(s.id, {draft:"", updated:Date.now() + 1});
    await db.stories.bulkPut(Array.from({length:10}, (_,i) => ({
      ...s, id:"mobile-extra-"+i, title:"河边手记 "+i, updated:i+1,
    })));
    const text = "他们沿着河往前走。".repeat(18);
    await db.events.put({id:"mobile-event",storyId:s.id,seq:1,kind:"novel",speaker:"",participants:[],input:"散步",text,
      facts:[],versions:[{id:"v",text,input:"散步",facts:[],created:1}],versionId:"v",status:"complete",raw:"",error:"",review:false,deleted:false,created:1});
    await db.profiles.put({id:"layout",name:"test",protocol:"chat",url:"https://mobile.fixture.test/v1",model:"fixture",
      context:64000,maxOutput:2000,timeout:10,stream:false,remember:true,key:"fixture"});
    await db.preferences.update("preferences",{activeProfile:"layout"});
    localStorage.setItem("little-scene-onboarding-v2", JSON.stringify({version:2,status:"complete"}));
  });
  await page.reload();
}
for (const width of [360,390,430]) {
  test(`mobile play at ${width}: resume, writing, keyboard and conversation`, async ({page}) => {
    await page.setViewportSize({width,height:844});
    await prepare(page);
    const resume = page.locator(".resume-work");
    await expect(resume).toContainText("雨声未歇");
    await expect(resume).toBeInViewport({ratio:1});
    await page.getByLabel("搜索故事").fill("河边手记");
    await page.getByRole("button",{name:"筛选作品"}).click();
    await page.getByLabel("作品类型").selectOption("novel");
    const card = page.locator(".story-card").nth(6);
    await card.scrollIntoViewIfNeeded();
    // A touch or click can itself bring the target into view before navigation.
    await page.evaluate(() => document.addEventListener("click", () => sessionStorage.setItem("qa-shelf-y", String(scrollY)), {capture:true,once:true}));
    await card.click();
    const y = await page.evaluate(() => Number(sessionStorage.getItem("qa-shelf-y")));
    await expect(page.locator("#story-input")).toBeVisible();
    await page.getByRole("link",{name:"返回书架"}).click();
    await expect(page.getByLabel("搜索故事")).toHaveValue("河边手记");
    await expect(page.getByLabel("作品类型")).toHaveValue("novel");
    await expect.poll(() => page.evaluate(() => scrollY)).toBeCloseTo(y,-1);
    await expect(resume).toContainText("河边手记");
    await page.goto("/#story/fixture-story");
    await expect(page.getByRole("button",{name:"写下一段"})).toBeVisible();
    await page.getByRole("button",{name:"写下一段"}).click();
    const editor = page.locator("#story-input");
    await editor.fill("还没写完");
    await page.setViewportSize({width,height:440});
    await expect(editor).toBeInViewport({ratio:1});
    await expect(page.getByRole("button",{name:"扩写这一刻"})).toBeInViewport({ratio:1});
    await page.getByRole("button",{name:"收起输入框"}).click();
    await page.setViewportSize({width:701,height:844});
    await expect(editor).toHaveValue("还没写完");
    await expect(editor).toBeVisible();
    await page.setViewportSize({width:700,height:844});
    await expect(editor).toBeHidden();
    await page.getByRole("button",{name:"写下一段"}).click();
    await expect(editor).toHaveValue("还没写完");
    await page.setViewportSize({width,height:844});
    await openPhoneChat(page);
    await page.evaluate(async () => {
      const { db } = await import("/src/db.ts");
      await db.storyWorld.update("fixture-phone-world", {always:false,keywords:["书店"],text:"关键词专属内容"});
    });
    const box = page.getByLabel("手机消息内容",{exact:true});
    let reply!: () => void, calls = 0;
    const gate = new Promise<void>(resolve => { reply = resolve; });
    await page.route("https://mobile.fixture.test/**",async route => {
      calls++; expect(route.request().postDataJSON().messages.at(-1).content).toContain("关键词专属内容"); await gate;
      await route.fulfill({json:{choices:[{message:{content:JSON.stringify({messages:[{type:"text",text:"等会儿见。"}]})},finish_reason:"stop"}]}});
    });
    for (const text of ["沿着河往前走。".repeat(80),"我到书店了。".repeat(80)]) {
      await box.fill(text);
      await page.getByRole("button",{name:"发送消息",exact:true}).click();
      await expect(box).toHaveValue("");
    }
    expect(calls).toBe(0);
    await page.setViewportSize({width,height:440});
    await expect(box).toBeInViewport({ratio:1});
    await expect(page.getByRole("button",{name:"发送消息",exact:true})).toBeInViewport({ratio:1});
    await page.getByRole("button",{name:"让 TA 回复",exact:true}).click();
    await expect.poll(() => calls).toBe(1);
    const log = page.getByRole("log");
    await log.evaluate(el => { el.scrollTop = 0; el.dispatchEvent(new Event("scroll")); });
    reply();
    await expect(page.getByRole("button",{name:"查看新消息"})).toBeVisible();
    expect(await log.evaluate(e => e.scrollTop)).toBeLessThan(10);
    await page.getByRole("button",{name:"查看新消息"}).click();
    await expect(log.getByText("等会儿见。",{exact:true})).toBeInViewport();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });
}
