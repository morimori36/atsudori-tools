import { test, expect } from '@playwright/test';
import type { Page } from '@playwright/test';
import { starBudgetReviewFixture } from '../helpers/star-budget-review';
import { CATALOG_STORAGE_KEY, STORAGE_KEY } from '../../src/storage/local';

test.use({hasTouch:true});
async function seed(page: Page, fixture = starBudgetReviewFixture()) {
  await page.goto('./');
  await page.evaluate(({master,collection,ck,sk}) => {
    localStorage.setItem(ck,JSON.stringify(master)); localStorage.setItem(sk,JSON.stringify(collection));
  }, {...fixture,ck:CATALOG_STORAGE_KEY,sk:STORAGE_KEY});
  await page.goto('./#star-budget'); await page.reload();
  await page.locator('[data-key=weekly] > summary').click();
  await page.locator('[data-controls=economy] summary').click();
}
const premium = (page: Page) => page.locator('[data-budget-balance=premium]');
for (const width of [320,375,390,1280]) for (const theme of ['light','dark'] as const) {
  test(`populated hierarchy, controls and comparison at ${width}px ${theme}`, async ({page}) => {
    await page.setViewportSize({width,height:900}); await seed(page);
    await page.getByLabel('表示テーマ').selectOption(theme);
    await expect(premium(page)).toHaveText('+106.17');
    const table=page.locator('[data-key=weekly] table');
    await expect(table.locator('tbody th')).toHaveText(['なし','Lite','Standard','Premium']);
    await expect(table.locator('tbody td:nth-child(2)')).toHaveText(['1,316.17','1,479.5','1,806.17','2,296.17']);
    await expect(table.locator('tbody td:nth-child(3)')).toHaveText(Array(4).fill('2,190'));
    await expect(table.locator('[data-budget-balance]')).toHaveText(['-873.83','-710.5','-383.83','+106.17']);
    await expect(page.locator('[data-plan]')).toHaveCount(4);
    await page.locator('[data-plan=premium]').tap();
    await expect(page.locator('[data-plan=premium]')).toHaveAttribute('aria-pressed','true');
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  });
}
test('unknown supply preserves known subtotals, reasons and expanded evidence across recalculation', async ({page}) => {
  await page.setViewportSize({width:320,height:812});
  const fixture = starBudgetReviewFixture();
  fixture.master.starBudgetDefinition!.loginDaily = {value:null,status:'unconfirmed',basis:''};
  await seed(page,fixture);
  await expect(premium(page)).toHaveText('算出不可');
  await expect(page.locator('[data-week] tbody td').first()).toContainText('保留（既知');
  const issues = page.locator('[data-key=weekly]');
  await expect(issues).toHaveJSProperty('open',true); await expect(issues).toContainText('通常ログイン');
  const supply = page.locator('[data-key=evidence]'); await supply.locator('summary').click();
  await expect(supply).toContainText('通常ログイン');
  await page.locator('[name=rank]').fill('12');
  await expect(supply).toHaveJSProperty('open',true); await expect(issues).toHaveJSProperty('open',true);
});

test('unknown reference yen does not claim that known star balances are pending', async ({page}) => {
  const fixture=starBudgetReviewFixture();
  fixture.master.starBudgetDefinition!.passes.premium.priceYen={value:null,status:'unconfirmed',basis:''};
  await seed(page,fixture); await expect(premium(page)).toHaveText('+106.17');
  await expect(page.locator('[data-week] tr:last-child td:last-child')).toContainText('保留');
  await expect(page.locator('[data-key=weekly]')).toBeVisible();
});

test('protected collection keeps original bytes and disables all condition controls', async ({page}) => {
  await seed(page); await page.evaluate(k => localStorage.setItem(k,'fictional damaged collection'),STORAGE_KEY); await page.reload();
  await expect(page.locator('.resource-message')).toContainText('保存データを保護');
  await expect(page.locator('.save-state')).toContainText('保護中');
  for (const control of await page.locator('.resource-controls input').all()) await expect(control).toBeDisabled();
  await expect(premium(page)).toHaveCount(0);
  expect(await page.evaluate(k => localStorage.getItem(k),STORAGE_KEY)).toBe('fictional damaged collection');
});

test('imported product labels and evidence are rendered as text', async ({page}) => {
  await page.setViewportSize({width:320,height:812});
  const fixture=starBudgetReviewFixture();
  fixture.master.starBudgetDefinition!.products[1]!.name='X'.repeat(180);
  const name='<img src=x onerror="document.body.remove()">';
  fixture.master.starBudgetDefinition!.products[0]!.name=name;
  fixture.master.starBudgetDefinition!.loginDaily.basis='<svg onload="alert(1)">';
  await seed(page,fixture);
  await expect(page.locator('label:has([name=star-crystal-luck])')).toContainText(name);
  await page.locator('[data-key=evidence] summary').click();
  await expect(page.locator('[data-key=evidence]')).toContainText('<svg');
  await expect(page.locator('.resource-layout img, .resource-layout svg')).toHaveCount(0);
  await expect(premium(page)).toHaveText('+106.17');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});
