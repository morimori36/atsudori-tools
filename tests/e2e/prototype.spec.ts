import {test,expect,type Page} from '@playwright/test';
import {prototypeFixture} from '../helpers/prototype';
import {CATALOG_STORAGE_KEY,STORAGE_KEY} from '../../src/storage/local';
import {chooseScreen} from '../helpers/navigation';

async function seed(page:Page,route='rating'){
  await page.goto('./#'+route);
  await page.evaluate(({master,collection,ck,sk})=>{
    localStorage.setItem(ck,JSON.stringify(master));
    localStorage.setItem(sk,JSON.stringify(collection));
  },{...prototypeFixture(),ck:CATALOG_STORAGE_KEY,sk:STORAGE_KEY});
  await page.reload();
}
const saved=(page:Page)=>page.evaluate(k=>JSON.parse(localStorage.getItem(k)!),STORAGE_KEY);
const navigate=(page:Page,id:string)=>chooseScreen(page,page.locator('nav [data-tab='+id+']'));

test('batch saves only its changes across bands, survives quota failure and keeps other drafts',async({page})=>{
  await seed(page,'progress');
  const draft=page.locator('#progress-8201-bondRankTotal');
  await draft.fill('44');
  await navigate(page,'rating');
  await page.locator('[data-rating-pick=color]').nth(1).click();
  const color=await page.locator('.band-result').getAttribute('data-color');
  const open=page.locator('[data-batch="0"]'),box=page.locator('dialog.batch');
  const submit=box.locator('[type=submit]');
  const before=await saved(page);
  await open.click();
  await expect(box.locator('[name=progress-8201-bondRankTotal]')).toHaveValue('44');
  await expect(box.locator('[data-auto="8201"]')).toContainText('上書き中');
  const clear=box.locator('[name=progress-8201-liveClears]');
  await clear.fill('32');
  page.once('dialog',d=>d.accept());
  await page.keyboard.press('Escape');
  await expect(box).toHaveCount(0);
  expect(await saved(page)).toEqual(before);
  await open.click();
  await clear.fill('32');
  await box.locator('[data-band-id]').last().click();
  const other=box.locator('[data-panel]:visible input').first();
  const name=(await other.getAttribute('name'))!.split('-');
  await other.fill('19');
  await page.evaluate(key=>{
    const set=Storage.prototype.setItem;
    Storage.prototype.setItem=function(k,v){
      if(k===key){Storage.prototype.setItem=set;throw Error('quota');}
      set.call(this,k,v);
    };
  },STORAGE_KEY);
  await submit.click();
  await expect(box.locator('[role=alert]')).toContainText('保存');
  await expect(other).toHaveValue('19');
  await expect(clear).toHaveValue('32');
  expect(await saved(page)).toEqual(before);
  await submit.click();
  await expect(open).toBeFocused();
  const after=await saved(page);
  expect(after.characterProgress[8201]).toEqual({...before.characterProgress[8201],liveClears:32});
  expect(after.characterProgress[name[1]!][name[2]!]).toBe(19);
  expect(after.characterRanks).toEqual(before.characterRanks);
  await expect(page.locator('.band-result')).toHaveAttribute('data-color',color!);
  await page.locator('[data-batch="1"]').click();
  await box.locator('[data-panel]:visible input').first().fill('0');
  await box.locator('[data-band-id]').last().click();
  await box.locator('[data-panel]:visible input').first().fill('1');
  await submit.click();
  await expect(box).toHaveCount(0);
  const items=await saved(page);
  expect(items.bandItems[8699]).toBe(1);
  expect(Object.values(items.bandItems)).toContain(null);
  expect(items.characterProgress).toEqual(after.characterProgress);
  await navigate(page,'progress');
  await expect(draft).toHaveValue('44');
});

for(const width of [320,375,390,1280])test('accessible lineup, batch and partial exchanges at '+width,async({page})=>{
  await page.setViewportSize({width,height:850});
  await seed(page);
  await page.locator('[data-theme]').selectOption(width===375?'dark':'light');
  const fits=async()=>expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await fits();
  for(const trigger of await page.locator('[data-batch]').all()){
    await trigger.click();
    const dialog=page.locator('dialog.batch');
    expect(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth)).toBe(true);
    await dialog.locator('[data-band-id]').last().click();
    await expect(dialog.locator('[data-panel]:visible input').first()).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(trigger).toBeFocused();
  }
  await navigate(page,'resources');
  await fits();
  await expect(page.locator('[data-plan]')).toHaveCount(4);
  const count=page.locator('[name=count-paper]'),check=page.locator('[name=seal-paper]');
  await expect(page.locator('[name=count-folio]')).toHaveCount(0);
  const before=await saved(page),days=page.locator('tr:has([data-key=material-paper]) td').nth(2);
  const old=await days.textContent();
  await count.fill('11');
  await expect(page.locator('.resource-message')).toContainText('未反映');
  await expect(days).toHaveText(old!);
  expect(await saved(page)).toEqual(before);
  await count.fill('10');
  await expect(page.locator('[data-cost=paper]')).toContainText('1,000');
  await expect(days).not.toHaveText(old!);
  await expect(page.locator('[data-plan=standard]')).toContainText('シール不足');
  await count.fill('0');
  await expect(check).not.toBeChecked();
  await check.check();
  await expect(count).toHaveValue('10');
  await count.fill('3');
  await page.reload();
  await expect(count).toHaveValue('3');
  await expect(days).toHaveText(old!);
  await expect(page.locator('[data-plan=standard]')).not.toContainText('シール不足');
  await fits();
});

test('old links share one plan, weekly comparison excludes paid draws, history preserves conditions',async({page})=>{
  await seed(page,'star-budget');
  await expect(page.locator('[data-controls=star-budget]')).toHaveJSProperty('open',true);
  await expect(page.locator('nav [data-tab=resources]')).toHaveAttribute('aria-current','page');
  const weekly=page.locator('[data-budget-balance=standard]');
  const old=await weekly.textContent();
  await page.locator('[name=paid]').selectOption('2');
  await expect(weekly).toHaveText(old!);
  await expect(page.locator('[data-plan=none]')).toContainText('回数上限');
  await expect(page.locator('[data-plan-gacha-expense]')).toHaveText('480');
  await page.locator('[data-plan=none]').click();
  await expect(page.locator('[data-plan-gacha-expense]')).toHaveText('240');
  await expect(page.locator('[name=paid]')).toHaveValue('2');
  for(const id of ['economy','seal-budget']){
    await page.goto('./#'+id);
    await expect(page.locator('[data-controls='+id+']')).toHaveJSProperty('open',true);
    await expect(page.locator('[data-plan=none]')).toHaveAttribute('aria-pressed','true');
    await expect(page.locator('[data-materials]')).toBeVisible();
  }
  await page.goBack();
  await expect(page.locator('[data-controls=economy]')).toHaveJSProperty('open',true);
  await expect(page.locator('[name=paid]')).toHaveValue('2');
});

test('item-only batch preserves omitted progress and validates a hidden band before saving',async({page})=>{
  await seed(page);
  await page.evaluate(k=>{
    const c=JSON.parse(localStorage.getItem(k)!);
    delete c.characterProgress;
    localStorage.setItem(k,JSON.stringify(c));
  },STORAGE_KEY);
  await page.reload();
  const before=await saved(page);
  await page.locator('[data-batch="1"]').click();
  const box=page.locator('dialog.batch'),item=box.locator('[name=item-8601]');
  await item.fill('9999');
  await box.locator('[data-band-id]').last().click();
  await box.locator('[type=submit]').click();
  await expect(item).toBeFocused();
  await expect(box.locator('[role=alert]')).toContainText('Lv');
  expect(await saved(page)).toEqual(before);
  await item.fill('0');
  await box.locator('[type=submit]').click();
  await expect(box).toHaveCount(0);
  expect(await saved(page)).toEqual({...before,bandItems:{...before.bandItems,8601:null}});
});

test('multi-field drafts survive failed writes without applying stale shared rank or injecting product names',async({page})=>{
  await seed(page,'resources');
  await page.evaluate(k=>{
    const m=JSON.parse(localStorage.getItem(k)!);
    m.sealBudgetDefinition.products[0].name='<img src=broken>紙';
    localStorage.setItem(k,JSON.stringify(m));
  },CATALOG_STORAGE_KEY);
  await page.reload();
  const before=await saved(page);
  const count=page.locator('[name=count-paper]');
  await count.fill('1.5');
  await page.locator('[name=eventPremium]').check();
  await expect(page.locator('.resource-message')).toContainText('<img src=broken>紙');
  await expect(page.locator('.resource-message')).toContainText('イベントミッション');
  await navigate(page,'progress');
  await page.locator('#tgwRank').fill('9');
  await page.locator('#progress-save').click();
  await navigate(page,'resources');
  await expect(count).toHaveValue('1.5');
  await expect(page.locator('[name=eventPremium]')).toBeChecked();
  await page.evaluate(key=>{
    const set=Storage.prototype.setItem;
    Storage.prototype.setItem=function(k,v){
      if(k===key){Storage.prototype.setItem=set;throw Error('quota');}
      set.call(this,k,v);
    };
  },STORAGE_KEY);
  await count.fill('5');
  await expect(page.locator('[data-cost=paper]')).toContainText('300');
  await expect(page.locator('.resource-message')).toContainText('保存に失敗');
  expect((await saved(page)).sealBudgetScenario).toEqual(before.sealBudgetScenario);
  await page.locator('[data-retry]').click();
  await expect(page.locator('[data-cost=paper]')).toContainText('500');
  await expect(page.locator('.resource-layout img')).toHaveCount(0);
  expect(await saved(page)).toMatchObject({tgwRank:9,starBudgetScenario:{eventPremium:true},
    sealBudgetScenario:{partialExchanges:[{id:'paper',count:5}]}});
});
