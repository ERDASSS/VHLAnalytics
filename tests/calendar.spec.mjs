import {test,expect} from '@playwright/test'
import {readFile} from 'node:fs/promises'
const {seasons}=JSON.parse(await readFile('dist/league.json','utf8'))
const url=path=>new URL('../dist/index.html#club/'+path,import.meta.url).href
const regular='1430/15540/games'
test.beforeEach(async({page})=>page.route('https://**',route=>route.abort()))

test('Календарь начинается с понедельника, ближайшая игра и граница года',async({page})=>{
  await page.goto(url(regular))
  const month=page.locator('#game-month')
  const s=seasons.find(s=>s.id==='1430')
  const next=s.upcoming.find(g=>[g.home,g.away].includes('Югра'))
  await expect(page.locator('.cal-week span')).toHaveText(['Пн','Вт','Ср','Чт','Пт','Сб','Вс'])
  if(next)await expect(page.locator('.cal-grid:visible .cal-game').filter({hasText:next.time}).first()).toBeVisible()
  await month.selectOption('2027-01')
  await expect(page.locator('.cal-grid:visible .cal-cell')).toHaveCount(31)
  await expect(page.locator('.cal-grid:visible > :nth-child(5)')).toHaveAttribute('data-day','2027-01-01')
  await page.locator('#month-prev').click()
  await expect(month).toHaveValue('2026-12')
  await expect(page).toHaveURL(url(regular+'/month/2026-12'))
  await page.reload()
  const dec=page.locator('[data-day="2026-12-29"] a')
  await expect(dec).toHaveAccessibleName(/Дома.*Норильск.*6:2.*Разбор/)
  await expect(dec.locator('.positive')).toHaveText('6:2')
  await page.locator('#month-next').click()
  await expect(month).toHaveValue('2027-01')
  await expect(dec).toBeHidden()
})

test('Плей-офф, фильтры, возврат из разбора и пустой календарь',async({page})=>{
  await page.goto(url('1374/15035/games'))
  const month=page.locator('#game-month')
  await expect(month).toHaveValue('2026-05')
  await expect(page.locator('#month-next')).toBeDisabled()
  await page.locator('#game-stage').selectOption('playoffs')
  await page.locator('#where').selectOption('away')
  await page.locator('#month-prev').click()
  await expect(month).toHaveValue('2026-04')
  await expect(page.locator('#matches .cal-game.home')).toHaveCount(0)
  const game=page.locator('.cal-game:visible').first()
  await expect(game.locator('.cal-round')).toBeVisible()
  await game.click()
  await expect(page.locator('.review-score')).toBeVisible()
  await page.locator('.back').click()
  await expect(month).toHaveValue('2026-04')
  await expect(page.locator('#game-stage')).toHaveValue('playoffs')
  await expect(page.locator('#where')).toHaveValue('away')
  await page.locator('#when').selectOption('future')
  await expect(page.locator('#matches')).toContainText('Матчей по этим условиям нет')
  await expect(month).toBeDisabled()
  await expect(page.locator('#month-prev')).toBeDisabled()
  await expect(page.locator('#month-next')).toBeDisabled()
  await page.locator('#when').selectOption('played')
  await expect(game).toBeVisible()
})

test('29 февраля в архиве и компактный календарь на телефоне',async({page})=>{
  await page.goto(url(regular+'/month/2026-12'))
  await expect(page.locator('.cal-game:visible').first()).toBeVisible()
  await page.locator('#theme').click()
  for(const width of [320,375,590,768,1280]){
    await page.setViewportSize({width,height:800})
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(width)
    expect(await page.locator('.cal-game:visible').evaluateAll(nodes=>nodes.every(x=>x.scrollWidth<=x.clientWidth+1))).toBe(true)
  }
  const key=await page.evaluate(async()=>{
    await loadSeasons([catalog.find(c=>c.id==='1230')])
    const t=loadedSeason('1230').teams.find(t=>t.name==='Югра')
    return '1230/'+t.code+'/games/month/2024-02'
  })
  await page.goto(url(key))
  await expect(page.locator('[data-day="2024-02-29"]')).toBeVisible()
  await expect(page.locator('.cal-grid:visible .cal-cell')).toHaveCount(29)
})
