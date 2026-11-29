import { chooseScreen } from '../helpers/navigation';
import {test,expect} from '@playwright/test';
import {fictionalCatalog} from '../helpers/rank-rules';
import {snapOptimizationFixture} from '../helpers/snap-optimization';
const file=(value:unknown)=>({name:'fictional.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(value))});
for(const width of [1280,390])test(`reuses shared Snaps and displays extra slots and preserves owned JSON at ${width}px`,async({page})=>{
  const {master,collection}=snapOptimizationFixture();
  await page.setViewportSize({width,height:844});await page.goto('./');
  await chooseScreen(page, page.locator('nav [data-tab=exchange]'));
  await page.locator('#catalog-import').setInputFiles(file(await fictionalCatalog(master)));
  await expect(page.getByText('マスタをImportしました',{exact:true})).toBeVisible();
  await page.locator('#import-file').setInputFiles(file(collection));
  await expect(page.getByText('所持データをImportしました',{exact:true})).toBeVisible();
  const bytes=()=>page.evaluate(()=>Object.fromEntries(Object.entries(localStorage)));
  const before=await bytes();
  await chooseScreen(page, page.locator('nav [data-tab=rating]'));
  const row=page.locator('[data-rating-slot]');
  const selectCharacter = async (index: number) => {
    if ((page.viewportSize()?.width ?? 1280) <= 700) {
      await page.getByLabel('キャラクター', { exact: true }).selectOption({ index });
    } else {
      await page.locator('.rating-rail [data-rating-pick="character"]').nth(index).click();
    }
  };
  const snap = row.locator('[data-rating-role="snap"]');
  await expect(row).toHaveCount(2);
  await expect(snap.nth(0)).toContainText('架空共有Snap');
  await expect(snap.nth(1)).toContainText('架空専用Snap');
  await expect(row.nth(1).locator('[data-rating-role="member"]')).toContainText('なし');
  await expect(row.locator('.slot-rating')).toHaveText(['857','262']);
  await expect(page.locator('.character-total strong')).toHaveText('1,119');
  await selectCharacter(1);
  const marker = page.getByRole('button',{name:'暫定仕様の注記',exact:true});
  await expect(marker).toHaveCount(1);
  await marker.click();
  await expect(page.getByRole('tooltip')).toContainText('基礎値7,500');
  await page.keyboard.press('Escape');
  await expect(snap).toContainText('架空共有Snap');
  await expect(row.locator('.slot-rating')).toHaveText('857');
  await expect(page.locator('.color-total strong')).toHaveText('1,976');
  await page.locator('input[name=rating-mode][value=potential]').check();
  await expect(row.locator('.slot-rating')).toHaveText('1,282');
  await selectCharacter(0);
  await expect(row.locator('.slot-rating')).toHaveText(['1,282','262']);
  await expect(page.locator('.color-total strong')).toHaveText('2,826');
  expect(await bytes()).toEqual(before);
  await page.reload();
  await expect(page.locator('.color-total strong')).toHaveText('1,976');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});

test('a standalone slot stays calculated when a member is pending',async({page})=>{
  const {master,collection}=snapOptimizationFixture();
  master.snaps[1]!.characterIds=[8202];
  await page.goto('./');
  await chooseScreen(page, page.locator('nav [data-tab=exchange]'));
  await page.locator('#catalog-import').setInputFiles(file(await fictionalCatalog(master)));
  await expect(page.getByText('マスタをImportしました',{exact:true})).toBeVisible();
  await page.locator('#import-file').setInputFiles(file(collection));
  await expect(page.getByText('所持データをImportしました',{exact:true})).toBeVisible();
  const before=await page.evaluate(()=>Object.fromEntries(Object.entries(localStorage)));
  await chooseScreen(page, page.locator('nav [data-tab=rating]'));
  const row=page.locator('[data-rating-slot]');
  const selectCharacter = async (index: number) => {
    if ((page.viewportSize()?.width ?? 1280) <= 700) {
      await page.getByLabel('キャラクター', { exact: true }).selectOption({ index });
    } else {
      await page.locator('.rating-rail [data-rating-pick="character"]').nth(index).click();
    }
  };
  const snap = row.locator('[data-rating-role="snap"]');
  for(const mode of ['current','potential']) {
    await page.locator(`input[name=rating-mode][value=${mode}]`).check();
    await selectCharacter(0);
    await expect(snap).toContainText('架空共有Snap');
    await expect(row.locator('.slot-rating')).toHaveCount(1);
    await selectCharacter(1);
    await expect(snap.nth(0)).toContainText('架空共有Snap');
    await expect(snap.nth(1)).toContainText('架空専用Snap');
    await expect(row.locator('.slot-rating')).toHaveCount(2);
  }
  expect(await page.evaluate(()=>Object.fromEntries(Object.entries(localStorage)))).toEqual(before);
  collection.bandItems={};
  await chooseScreen(page, page.locator('nav [data-tab=exchange]'));
  await page.locator('#import-file').setInputFiles(file(collection));
  await expect(page.getByText('所持データをImportしました',{exact:true})).toBeVisible();
  await chooseScreen(page, page.locator('nav [data-tab=rating]'));
  await selectCharacter(1);
  await expect(snap.nth(1)).toContainText('架空専用Snap');
  await expect(row.locator('.slot-rating')).toHaveText('262');
  await expect(page.locator('.color-total')).toContainText('保留');
});
