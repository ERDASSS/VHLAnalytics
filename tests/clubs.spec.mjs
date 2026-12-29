import { test, expect } from '@playwright/test'
import { readFile } from 'node:fs/promises'

const {seasons} = JSON.parse(await readFile('data/league.json','utf8'))
const current = seasons[0]
const first = current.teams[0]
test.beforeEach(async ({page}) => {
  await page.goto(new URL('../dist/index.html', import.meta.url).href)
  await expect(page.locator('tbody tr')).toHaveCount(current.teams.length)
})

test('Таблица, календарь и детализация', async ({page}) => {
  await expect(page.locator('.card')).toHaveCount(3)
  expect(await page.locator('img').evaluateAll(images => images.every(img => img.naturalWidth))).toBe(true)
  await expect(page.locator('tbody .points').first()).toHaveText(String(first.all.points))
  await page.locator('th.points button').click()
  await expect(page.locator('tbody .points').first()).toHaveText(String(Math.min(...current.teams.map(t => t.all.points))))
  await page.getByPlaceholder('Поиск клуба').fill(first.name)
  await expect(page.locator('tbody tr')).toHaveCount(1)
  await page.getByText('Дома',{exact:true}).click()
  await expect(page.locator('tbody .points')).toHaveText(String(first.home.points))
  await page.getByText('На выезде',{exact:true}).click()
  await expect(page.locator('tbody .points')).toHaveText(String(first.away.points))
  await expect(page.locator('.form span')).toHaveCount(Math.min(5,first.away.games))
  await page.locator('tbody .name button').click()
  await expect(page.locator('dialog')).toContainText(first.name)
  await expect(page.locator('dialog .game')).toHaveCount(Math.min(5, first.all.games))
  await page.getByText('Сравнить с другим клубом').click()
  await expect(page.getByLabel('Клуб 1')).toHaveValue('0')
  await page.getByLabel('Клуб 2').selectOption('2')
  await expect(page.locator('.versus').first()).toContainText(String(current.teams[2].all.rank))
})

test('Сезоны, показатели и выгрузка', async ({page}) => {
  for (const [index, season] of seasons.entries()) {
    await page.locator('#season').selectOption(String(index))
    await expect(page.locator('tbody tr')).toHaveCount(season.teams.length)
    for (const tab of ['Атака и оборона','Дисциплина','Спецбригады']) {
      await page.getByText(tab,{exact:true}).click()
      await expect(page.locator('tbody')).not.toContainText(/undefined|NaN|Infinity/)
      await page.locator('#legend').click()
      await expect(page.locator('dialog dt').first()).toBeVisible()
      await page.keyboard.press('Escape')
    }
    await expect(page.locator('#venue')).toBeHidden()
    const download = page.waitForEvent('download')
    await page.locator('#csv').click()
    const csv = await readFile(await (await download).path(),'utf8')
    expect(csv.split('\r\n')).toHaveLength(season.teams.length + 1)
    expect(csv).toContain('Реализация большинства')
  }
})

test('Сохранение избранного и темы', async ({page}) => {
  await page.locator('.star').first().click()
  await page.locator('#theme').click()
  await page.reload()
  await expect(page.locator('html')).toHaveClass('dark')
  await page.getByText('Избранное',{exact:true}).click()
  await expect(page.locator('tbody tr')).toHaveCount(1)
  await page.locator('.star').click()
  await expect(page.locator('#empty')).toBeVisible()
  await expect(page.locator('#csv')).toBeDisabled()
})

test('Узкий экран и прокрутка таблицы', async ({page}) => {
  for (const width of [320,390,768,1280]) {
    await page.setViewportSize({width,height:800})
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
    if (width <= 390) {
      const points = await page.locator('tbody .points').first().boundingBox()
      expect(points.x + points.width).toBeLessThan(width)
    }
  }
})
