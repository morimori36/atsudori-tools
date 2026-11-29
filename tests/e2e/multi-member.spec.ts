import { chooseScreen } from '../helpers/navigation';
import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { fictionalCatalog } from '../helpers/rank-rules';
import { multiMemberFixture } from '../helpers/multi-member';
import { fictionalProfile } from '../helpers/conversion';
import { CATALOG_STORAGE_KEY, STORAGE_KEY } from '../../src/storage/local';
const file = (value:unknown) => ({name:'fictional.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(value))});

for (const width of [1280,390]) for (const snapCount of [1,3,4]) {
  test(`three independent member rows and exports with ${snapCount} Snaps at ${width}px`, async ({page}) => {
    const {master,collection} = multiMemberFixture();
    collection.snaps = master.snaps.slice(0,snapCount).map(s => ({...collection.snaps[0]!,supportCardId:s.id}));
    master.members.reverse(); master.snaps.reverse(); collection.members.reverse(); collection.snaps.reverse();
    await page.setViewportSize({width,height:844}); await page.goto('./');
    await chooseScreen(page, page.locator('nav [data-tab=exchange]'));
    await page.locator('#catalog-import').setInputFiles(file(await fictionalCatalog(master)));
    await expect(page.getByText('マスタをImportしました',{exact:true})).toBeVisible();
    await page.locator('#import-file').setInputFiles(file(collection));
    await expect(page.getByText('所持データをImportしました',{exact:true})).toBeVisible();
    const bytes = () => page.evaluate(({mk,ck}) => [localStorage.getItem(mk),localStorage.getItem(ck)],{mk:CATALOG_STORAGE_KEY,ck:STORAGE_KEY});
    const before = await bytes();
    await chooseScreen(page, page.locator('nav [data-tab=rating]'));
    const rows = page.locator('[data-rating-slot]');
    await expect(rows).toHaveCount(3);
    expect(await rows.evaluateAll(els=>els.map(el=>el.getAttribute('data-rating-slot')))).toEqual(['member-8301','member-8302','member-8303']);
    for (let i=0;i<3;i++) {
      await expect(rows.nth(i)).toContainText(`架空の独立カード${i+1}`);
      await expect(rows.nth(i).locator('[data-rating-role="snap"]')).toContainText(i<snapCount ? `架空の独立Snap${i+1}` : 'なし');
      await expect(rows.nth(i).locator('.slot-rating')).toHaveText(i<snapCount ? '857' : '767');
    }
    await expect(page.locator('.color-total strong')).toHaveText(snapCount===1 ? '2,391' : '2,571');
    await expect(page.locator('.band-result .rating-total strong')).toHaveText(snapCount===1 ? '2,391' : '2,571');
    expect(await page.locator('[id]').evaluateAll(els => new Set(els.map(el=>el.id)).size===els.length)).toBe(true);
    for (let i=0;i<3;i++) {
      const marker = rows.nth(i).getByRole('button', {name:'暫定選出の注記'});
      if (i >= snapCount && i !== 2) {
        await expect(marker).toHaveCount(0);
        continue;
      }
      const target = await marker.getAttribute('aria-describedby');
      await expect(page.locator('#'+target)).toHaveCount(1);
      await marker.scrollIntoViewIfNeeded();
      // Let scrolling finish before focus opens the tooltip (scroll dismisses it).
      await page.evaluate(()=>new Promise<void>(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
      await marker.focus(); await expect(page.locator('#'+target)).toBeVisible();
      await expect(page.locator('#'+target)).toContainText(
        i === 2 ? 'ゲーム内の選出順は未確認' : 'ゲーム内の割り当て順は未確認',
      );
      await page.keyboard.press('Escape');
    }
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
    await page.locator('input[name=rating-mode][value=potential]').check();
    await expect(page.locator('.band-result .rating-total strong')).toHaveText(snapCount===1 ? '3,576' : '3,846');
    await expect(rows).toHaveCount(3);
    expect(await bytes()).toEqual(before);
    await page.reload(); await expect(page.locator('.band-result .rating-total strong')).toHaveText(snapCount===1 ? '2,391' : '2,571');
    await chooseScreen(page, page.locator('nav [data-tab=exchange]'));
    const ownedDownload = page.waitForEvent('download'); await page.locator('#export-button').click();
    const exported = JSON.parse(await readFile((await (await ownedDownload).path())!,'utf8'));
    expect(exported.members).toHaveLength(4); expect(exported.snaps).toHaveLength(snapCount);
    await page.locator('#conversion-profile-file').setInputFiles(file(await fictionalProfile(master)));
    const externalDownload = page.waitForEvent('download'); await page.locator('#conversion-preview').click();
    const external = JSON.parse(await readFile((await (await externalDownload).path())!,'utf8'));
    expect(external.roster.map((r:{id:number})=>r.id).sort()).toEqual([8301,8302,8303,8304]);
    expect(external.supports).toHaveLength(snapCount);
    expect(await bytes()).toEqual(before);
  });
}
test('pending reasons have separate tooltip IDs for each card of the same character', async ({page}) => {
  const {master,collection} = multiMemberFixture(); collection.bandItems={};
  await page.goto('./');
  await page.evaluate(({master,collection,mk,ck})=>{
    localStorage.setItem(mk,JSON.stringify(master));localStorage.setItem(ck,JSON.stringify(collection));
  },{master,collection,mk:CATALOG_STORAGE_KEY,ck:STORAGE_KEY});
  await page.reload();
  const rows=page.locator('[data-rating-slot]');await expect(rows).toHaveCount(3);
  await expect(page.locator('.character-total')).toContainText('合計は保留');
  await expect(page.locator('.character-total small').last()).toHaveText('計算済み小計 0');
  await expect(page.locator('.character-total strong')).toHaveText('—');
  for(let i=0;i<3;i++) {
    const marker=rows.nth(i).getByRole('button',{name:'計算待ちの理由'}), target=await marker.getAttribute('aria-describedby');
    await expect(page.locator('#'+target)).toHaveCount(1);
    await marker.focus();await expect(page.locator('#'+target)).toContainText('アイテムに未設定');
    await page.keyboard.press('Escape');
  }
  expect(await page.locator('[id]').evaluateAll(els=>new Set(els.map(el=>el.id)).size===els.length)).toBe(true);
});
