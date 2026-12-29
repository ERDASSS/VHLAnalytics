import { test, expect } from '@playwright/test'
import { readFile } from 'node:fs/promises'

const {seasons} = JSON.parse(await readFile('data/league.json','utf8'))
const current = seasons[0]
const first = current.teams[0]
test.beforeEach(async ({page}) => {
  await page.route('https://**', route=>route.abort())
  await page.goto(new URL('../dist/index.html', import.meta.url).href)
  await expect(page.locator('tbody tr')).toHaveCount(current.teams.length)
})

test('Оформление «Хоккейная Югра»', async ({page}) => {
  await expect(page).toHaveTitle(/Хоккейная Югра/)
  const brand = page.getByRole('link', {name:'Хоккейная Югра'})
  await expect(brand).toBeVisible()
  await expect(brand.locator('img')).toHaveAttribute('src','yugra-ornament.svg')
  await expect(page.locator('link[rel=icon]')).toHaveAttribute('href','yugra-ornament.svg')
  await expect(page.locator('footer')).toContainText('Хоккейная Югра')
})

test('Выделение Югры сохраняется при смене сезона, сортировке и фильтрации', async ({page}) => {
  const row = page.locator('tbody .yugra')
  for (const [index, season] of seasons.entries()) {
    const yugra = season.teams.find(t => t.name === 'Югра')
    await page.locator('#season').selectOption(String(index))
    await expect(row).toHaveCount(yugra ? 1 : 0)
    if (!yugra) continue
    await expect(row.locator('.name')).toHaveText('Югра')
    await expect(row.locator('.rank')).toHaveText(String(yugra.all.rank))
    await page.locator('th.points button').click()
    await page.locator('#query').fill('югра')
    await expect(row.locator('.rank')).toHaveText(String(yugra.all.rank))
  }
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
  await page.locator('tbody .name a').click()
  await expect(page.locator('#club-title h1')).toHaveText(first.name)
  await expect(page.locator('.scores .match-line b:is(.positive,.negative)')).toHaveCount(Math.min(5,first.all.games))
  await page.getByText('Сравнить с другим клубом').click()
  await expect(page.getByLabel('Клуб 1')).toHaveValue('0')
  await page.getByLabel('Клуб 2').selectOption('2')
  await expect(page.locator('.versus').first()).toContainText(String(current.teams[2].all.rank))
})

test('Потерянные очки по каждому клубу, месту игры и сезону', async ({page}) => {
  for (const [i, season] of seasons.entries()) {
    await page.locator('#season').selectOption(String(i))
    for (const venue of ['all','home','away']) {
      await page.locator(`[data-venue="${venue}"]`).click()
      const expected = season.teams.map(team => {
        const s = team[venue]
        return String(2 * s.l + s.otl + s.sl)
      })
      const values = await page.locator('tbody tr').evaluateAll(rows => rows.map(row =>
        [Number(row.dataset.team), row.querySelector('.lostPoints').textContent]))
      expect(values.sort((a,b) => a[0]-b[0]).map(row => row[1])).toEqual(expected)
    }
  }
  await page.locator('th.lostPoints button').click()
  const sorted = (await page.locator('tbody .lostPoints').allTextContents()).map(Number)
  expect(sorted).toEqual([...sorted].sort((a,b) => a-b))
  const download = page.waitForEvent('download')
  await page.locator('#csv').click()
  const [header, firstRow] = (await readFile(await (await download).path(),'utf8')).split('\r\n')
  expect(header).toContain('"Очки";"Потерянные очки"')
  expect(firstRow.split(';').at(-1)).toBe(`"${sorted[0]}"`)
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
      const points = await page.locator('tbody .lostPoints').first().boundingBox()
      expect(points.x + points.width).toBeLessThan(width)
    }
  }
})

test('Профиль, график, календарь и прямая ссылка', async ({page})=>{
  await page.locator('#listing td.name a').first().click()
  await expect(page.locator('.trace')).toBeVisible()
  await page.locator('.trace input').focus()
  await page.keyboard.press('Home')
  await expect(page.locator('#readout')).toContainText(current.days[first.ranks.findIndex(Boolean)])
  await page.keyboard.press('End')
  await expect(page.locator('#readout')).toHaveText(current.days.at(-1)+' · '+first.all.rank+'-е место')
  await page.locator('.club-tabs a').nth(1).click()
  await expect(page.locator('#matches')).toBeVisible()
  await page.reload()
  await page.locator('#when').selectOption({index:1})
  await expect(page.locator('#matches .match-line')).toHaveCount(first.all.games)
  await page.locator('#where').selectOption({index:1})
  await expect(page.locator('#matches .match-line')).toHaveCount(first.home.games)
  await page.locator('.back').click()
  await expect(page.locator('#listing')).toBeVisible()
})
test('Игроки, статистика, фильтры по амплуа и новости',async({page})=>{
  const team=current.teams.find(t=>t.name==='Югра')??first
  await page.goto(new URL(`../dist/index.html#club/${current.id}/${team.code}/roster`,import.meta.url).href)
  await expect(page.locator('.athlete')).toHaveCount(team.players.filter(p=>p.active).length)
  await page.locator('#roster-search').fill('неттакогоигрока')
  await expect(page.locator('#squad')).toHaveText('Игрок не найден.')
  await page.locator('.club-tabs a').nth(3).click()
  await page.locator('#role').selectOption({index:3})
  await expect(page.locator('.all-players tbody tr')).toHaveCount(team.players.filter(p=>p.stats&&!p.role).length)
  await page.locator('#minimum').selectOption('1')
  await page.locator('#metric').selectOption('8')
  await expect(page.locator('#ratings')).toContainText('меньше')
  await page.locator('#role').selectOption({index:2})
  await page.locator('#metric').selectOption('1')
  const goals=team.players.filter(p=>p.stats&&p.role===2&&p.stats[0]>0).map(p=>p.stats[1])
  if (new Set(goals).size>1) {
    await expect(page.locator('.rank-group h3').first()).toContainText('· '+Math.max(...goals))
    await expect(page.locator('.rank-group h3').last()).toContainText('· '+Math.min(...goals))
  }
  await page.locator('[data-player-sort="1"]').click()
  await expect(page.locator('.all-players th[aria-sort]')).toHaveAttribute('aria-sort','ascending')
  await page.setViewportSize({width:360,height:800})
  await expect(page.locator('.all-players th[aria-sort]')).toContainText('Ш')
  await page.locator('.club-tabs a').last().click()
  await expect(page.locator('.news .article').first()).toHaveAttribute('href',/^https:\/\/vhlru.ru\/lenta\/\d+\/$/)
})
