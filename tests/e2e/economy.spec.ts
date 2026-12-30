import {chooseScreen} from '../helpers/navigation';
import {test,expect,type Page} from '@playwright/test';
import {economyFixture} from '../helpers/economy';
import {TRAINING_STORAGE_KEY} from '../../src/storage/training-settings';
import {STORAGE_KEY} from '../../src/storage/local';
async function setup(page:Page){
 const f=economyFixture();f.c.resourceInventory!.paper=1;delete f.c.resourceInventory!['member-exp'];
 await page.goto('./');await page.evaluate(({f,key})=>{
  localStorage.setItem('atsudori-tools.catalog.v1',JSON.stringify(f.m));localStorage.setItem('atsudori-tools.collection.v1',JSON.stringify(f.c));
  localStorage.setItem(key,JSON.stringify({trainingStage:2,awakeningStage:2,liveSkillLevel:2,gekisouSkillLevel:null,snapRank:2}));
 },{f,key:TRAINING_STORAGE_KEY});await page.goto('./#economy');await page.reload();return f;
}
for(const width of [1280,390,320])test(`minimal conditions, material order, focus and autosave at ${width}px`,async({page})=>{
 await page.setViewportSize({width,height:900});const f=await setup(page);
 const row=page.locator('tr:has([data-key=material-paper])');await expect(row.locator('td')).toHaveText(['31','11日','11日','0日']);
 await expect(page.locator('tr:has([data-key=material-member-exp])')).not.toContainText('算出不可');
 await expect(page.locator('.economy-conditions details,[name=interval],[name=minutes],[name=skip],[name=skipPercent],[name=plays],[data-export],[data-reset]')).toHaveCount(0);
 const lb=page.getByLabel('LB消費量 / 日',{exact:true});await lb.fill('12');await expect(lb).toBeFocused();
 await page.locator('[name=scoreRank]').selectOption('Alto');
 await expect(row).toContainText('日平均 255');
 await page.locator('[name=eventPremium]').check();
 await expect(page.locator('.resource-message')).not.toContainText('未反映');
 const saved=await page.evaluate(key=>JSON.parse(localStorage.getItem(key)!),STORAGE_KEY);
 expect(saved.supplyConditions).toEqual({lbPerDay:12,scoreRank:'Alto',studioLevels:[]});expect(saved.starBudgetScenario.eventPremium).toBe(true);
 expect(saved.members).toEqual(f.c.members);expect(saved.resourceInventory).toEqual(f.c.resourceInventory);
 await chooseScreen(page,page.locator('nav [data-tab=inventory]'));
 const inventory=await page.locator('[data-inventory-row]').evaluateAll(rows=>rows.map(r=>(r as HTMLElement).dataset.inventoryRow));
 await chooseScreen(page,page.locator('nav [data-tab=resources]'));
 expect(await page.locator('[data-key^=material-]').evaluateAll(rows=>rows.map(r=>(r as HTMLElement).dataset.key!.slice(9)))).toEqual(inventory);
 await page.reload();await page.locator('[data-controls=economy] summary').click();await expect(lb).toHaveValue('12');await expect(page.locator('[name=scoreRank]')).toHaveValue('Alto');
 await expect(page.locator('[name=eventPremium]')).toBeChecked();expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 await page.screenshot({path:`test-results/economy-conditions-${width}.png`,fullPage:true});
});
test('preserves invalid drafts across navigation and keeps results and saved bytes atomic on failure',async({page})=>{
 await setup(page);const lb=page.locator('[name=lb]');const saved=await page.evaluate(key=>localStorage.getItem(key),STORAGE_KEY);
 await lb.fill('');await expect(lb).toHaveAttribute('aria-invalid','true');
 await expect(page.locator('.resource-message')).toContainText('変更前');

 expect(await page.evaluate(key=>localStorage.getItem(key),STORAGE_KEY)).toBe(saved);
 await chooseScreen(page,page.locator('nav [data-tab=inventory]'));await chooseScreen(page,page.locator('nav [data-tab=resources]'));await expect(lb).toHaveValue('');
 await lb.fill('0');const band=page.locator('[name=band-8101]');await band.fill('999');await expect(band).toHaveAttribute('aria-invalid','true');
 await expect(page.locator('.resource-message')).toContainText('練習Lv');await band.fill('');
 const stable=await page.evaluate(key=>localStorage.getItem(key),STORAGE_KEY);const result=await page.locator('[data-materials] table').innerText();
 await page.evaluate(key=>{const original=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){if(k===key)throw new DOMException('test quota','QuotaExceededError');original.call(this,k,v);};},STORAGE_KEY);
 await lb.fill('20');await expect(lb).toBeFocused();await expect(page.locator('.resource-message')).toContainText('保存');
 expect(await page.evaluate(key=>localStorage.getItem(key),STORAGE_KEY)).toBe(stable);
 expect(await page.locator('[data-materials] table').innerText()).toBe(result);
});
test('ignores abandoned scenario keys and uses the common collection recovery guard',async({page})=>{
 await setup(page);await page.evaluate(()=>{for(let i=1;i<=5;i++)localStorage.setItem(`atsudori-tools.economy-scenario.v${i}`,'{broken');});await page.reload();
 await expect(page.locator('[data-key^=material-]')).not.toHaveCount(0);await page.locator('[name=lb]').fill('7');
 await expect(page.locator('.resource-message')).not.toContainText('未反映');
 await page.evaluate(key=>localStorage.setItem(key,'{broken'),STORAGE_KEY);await page.reload();
 await expect(page.locator('[name=lb]')).toBeDisabled();expect(await page.evaluate(key=>localStorage.getItem(key),STORAGE_KEY)).toBe('{broken');
});

test('rejects old supply catalogs without altering the current master or collection',async({page})=>{
 const f=await setup(page);await chooseScreen(page,page.locator('nav [data-tab=exchange]'));
 const before=await page.evaluate(()=>({...localStorage}));
 const old={...f.m,supplyDefinition:{...f.m.supplyDefinition,schemaVersion:4}};
 await page.locator('#catalog-import').setInputFiles({name:'old-supply.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(old))});
 await expect(page.getByRole('alert')).toContainText('再生成・再Import');
 expect(await page.evaluate(()=>({...localStorage}))).toEqual(before);
});
test('protects a saved v4 catalog and retains ownership and inventory through explicit v5 recovery',async({page})=>{
 const f=await setup(page);const old=JSON.stringify({...f.m,supplyDefinition:{...f.m.supplyDefinition,schemaVersion:4}});
 await page.evaluate(old=>localStorage.setItem('atsudori-tools.catalog.v1',old),old);
 const owned=await page.evaluate(key=>localStorage.getItem(key),STORAGE_KEY);await page.reload();
 await expect(page.locator('#autosave-warning')).toBeVisible();
 expect(await page.evaluate(()=>localStorage.getItem('atsudori-tools.catalog.v1'))).toBe(old);
 expect(await page.evaluate(key=>localStorage.getItem(key),STORAGE_KEY)).toBe(owned);
 await chooseScreen(page,page.locator('nav [data-tab=exchange]'));
 await page.locator('#catalog-import').setInputFiles({name:'supply-v5.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(f.m))});
 await expect(page.getByText('マスタをImportしました',{exact:true})).toBeVisible();
 expect(await page.evaluate(key=>localStorage.getItem(key),STORAGE_KEY)).toBe(owned);
 await chooseScreen(page,page.locator('nav [data-tab=resources]'));await expect(page.locator('tr:has([data-key=material-paper])')).toBeVisible();
});

test('keeps the training controls open and restores focus after changing a goal',async({page})=>{
 await setup(page);
 await page.locator('[data-goals] summary').click();
 const launch=page.getByRole('button',{name:'育成条件を変更'});
 await launch.click();
 const training=page.getByRole('dialog',{name:'育成条件'});
 await training.getByLabel('メンバー 特訓段階').selectOption('1');
 await training.getByRole('button',{name:'閉じる'}).click();
 await expect(launch).toBeFocused();
 await expect(page.locator('[data-goals]')).toHaveAttribute('open','');
 await expect(page.locator('tr:has([data-key=material-paper]) td').first()).toHaveText('24');
});
