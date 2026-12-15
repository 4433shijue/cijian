import { test, expect } from "@playwright/test";
import { seedJourney, readStore } from "./fixtures";
test("user records with former sample names survive restarts",async({page})=>{
  await seedJourney(page);
  await page.evaluate(async()=>{
    const db=await new Promise<IDBDatabase>((resolve,reject)=>{
      const open=indexedDB.open("little-scene-v1");
      open.onsuccess=()=>resolve(open.result);
      open.onerror=()=>reject(open.error);
    });
    const tx=db.transaction(["stories","roles","world"],"readwrite");
    for(const [table,id,key,value] of [["stories","fixture-story","title","雨停以前"],["roles","fixture-role-a","name","林晚"],["roles","fixture-role-b","name","沈知言"],["world","fixture-world","title","临河旧书店"]]){
      const t=tx.objectStore(table), q=t.get(id);
      q.onsuccess=()=>t.put({...q.result,[key]:value});
    }
    await new Promise<void>((res,rej)=>{tx.oncomplete=()=>res();tx.onabort=()=>rej(tx.error)});
    db.close();
  });
  for(let i=0;i<2;i++){
    await page.reload();
    await expect(page.locator("h1").first()).toBeVisible();
    for(const [table,count] of Object.entries({roles:2,world:1,stories:1}))
      expect(await readStore(page,table)).toHaveLength(count);
  }
});
test("switch from preset to free prose and reload",async({page})=>{
  await seedJourney(page);
  await page.goto("/#story/fixture-story");
  await page.locator("summary").filter({hasText:"写作偏好"}).first().click();
  const style=page.getByLabel("文风预设",{exact:true});
  await style.selectOption({label:"古典雅致"});
  await expect(style).toHaveValue("builtin-classical");
  await style.selectOption({label:"自定义文风"});
  await page.getByLabel("自定义文风",{exact:true}).fill("极简对白");
  await expect.poll(async()=>(await readStore(page,"stories"))[0].style).toBe("极简对白");
  await page.reload();
  await expect(page.getByLabel("自定义文风",{exact:true})).toHaveValue("极简对白");
});
