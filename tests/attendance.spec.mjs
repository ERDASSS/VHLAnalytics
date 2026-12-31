import {test,expect} from '@playwright/test'
import {readFile} from 'node:fs/promises'
import {audience,applyAttendance} from '../scripts/attendance.mjs'
import {parseReport} from '../scripts/reports.mjs'

const url=hash=>new URL('../dist/index.html#'+hash,import.meta.url).href
const {seasons}=JSON.parse(await readFile('dist/league.json','utf8'))
const regular=seasons.find(s=>s.id==='1430')
const clean=async locator=>(await locator.allTextContents()).map(s=>s.replace(/\s/g,''))
const average=list=>list.reduce((sum,g)=>sum+g.attendance,0)/list.length
test.beforeEach(async({page})=>page.route('https://**',r=>r.abort()))

test('Ноль в протоколе, пропуски и технические результаты различаются',()=>{
  expect(audience('2 950 зрителей')).toBe(2950)
  expect(audience('0 зрителей')).toBe(0)
  expect(audience('—')).toBeUndefined()
  expect(audience('')).toBeUndefined()
  expect(audience('3 зрителя')).toBe(3)
  const game={game:'1'}
  parseReport('<p class="match-card__spectators-count">2 950 зрителей</p>',game)
  expect(game.attendance).toBe(2950)
  const season={matches:[{game:'1'},{game:'2',technical:'A'},{game:'3'}],playoffs:{matches:[{game:'4'}]}}
  applyAttendance(season,{1:0,2:4200,4:1221})
  expect(season.matches.map(m=>m.attendance)).toEqual([0,undefined,undefined])
  expect(season.playoffs.matches[0].attendance).toBe(1221)
})

test('Посещаемость в архиве сохранена у каждой сыгранной встречи до 2025/26',async({page})=>{
  const counts=JSON.parse(await readFile('data/attendance.json','utf8'))
  await page.goto(url('history'))
  await expect(page.locator('#all-time')).toBeVisible()
  const games=await page.evaluate(()=>seasons.filter(s=>s.label<='2025/26').flatMap(s=>
    allGames(s).map(g=>[g.game,!!g.technical,g.attendance??null])))
  expect(games.length).toBeGreaterThan(12000)
  const invalid=games.filter(([id,technical,n])=>technical?n!==null:!Number.isInteger(n)||n<0||counts[id]!==n)
  expect(invalid.slice(0,10)).toEqual([])
  expect(games.some(([,technical,n])=>!technical&&n===0)).toBe(true)
})

test('Посещаемость лиги, сортировка, месяц, поиск и CSV',async({page})=>{
  await page.goto(url('standings/1430'))
  await page.locator('#attendance-tab').click()
  await expect(page).toHaveURL(url('attendance/1430'))
  await expect(page.locator('#listing tbody tr')).toHaveCount(regular.teams.length)
  await expect(page.locator('#venue')).toBeHidden()
  const avgs=regular.teams.map(t=>average(regular.matches.filter(g=>g.home===t.name&&g.attendance!=null))).sort((a,b)=>b-a).map(n=>String(Math.round(n)))
  expect(await clean(page.locator('#listing td.avg'))).toEqual(avgs)
  await page.locator('[data-crowd=avg]').click()
  expect(await clean(page.locator('#listing td.avg'))).toEqual(avgs.reverse())
  await page.locator('#attendance-filter select').selectOption('2026-12')
  await page.locator('#query').fill('югра')
  const rows=page.locator('#listing tbody tr')
  await expect(rows).toHaveCount(1)
  expect(await clean(rows.locator('td.avg,td.change,td.percent,td.previous,td.current,td.min,td.max,td.total,td.count')))
    .toEqual(['3214','-435','-11,9%','3649','3214','2950','3459','16072','5/5'])
  const download=page.waitForEvent('download')
  await page.locator('#csv').click()
  const csv=await readFile(await (await download).path(),'utf8')
  expect(csv).toContain('"Югра";"3214";"-435";"-11,9"')
  await page.locator('#legend').click()
  await expect(page.locator('dialog')).toContainText('предыдущий календарный месяц')
  await page.keyboard.press('Escape')
  await rows.locator('td.avg').click()
  await expect(page).toHaveURL(url('club/1430/15540/attendance/regular/2026-12'))
  await expect(page.locator('.crowd-fixtures a')).toHaveCount(5)
  await page.locator('.crowd-panel .box-title a').click()
  await expect(page.locator('#attendance-filter select')).toHaveValue('2026-12')
  await page.locator('#tabs [data-category="0"]').click()
  await expect(page.locator('#venue')).toBeVisible()
  await expect(page.locator('#listing td.points').first()).toBeVisible()
})

test('График домашних игр и переход между разбором и профилем клуба',async({page})=>{
  await page.goto(url('club/1430/15540/games/904534'))
  await expect(page.locator('.review-crowd')).toHaveText('2 950 зрителей')
  await page.locator('.review-crowd').click()
  await expect(page.locator('.crowd-fixtures a').first()).toBeVisible()
  const games=regular.matches.filter(g=>g.home==='Югра'&&g.attendance!=null)
  const totals=games.map(g=>g.attendance)
  expect(await clean(page.locator('.crowd-panel .crowd-kpis b'))).toEqual([
    Math.round(average(games)),Math.min(...totals),Math.max(...totals),totals.reduce((a,b)=>a+b,0)
  ].map(String))
  const slider=page.locator('#crowd-trend input')
  await expect(slider).toHaveAttribute('max',String(games.length-1))
  await slider.press('Home')
  await expect(page.locator('#crowd-trend .trend-foot')).toContainText(games.at(-1).away)
  await page.locator('#theme').click()
  for(const width of [320,390,768,1280]){
    await page.setViewportSize({width,height:800})
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(width)
  }
  await page.locator('.crowd-fixtures a[href$="/904534"]').click()
  await expect(page.locator('.review-score>b')).toHaveText('6:2')
})

test('Отдельный плей-офф, пустой этап и сравнение января с декабрём',async({page})=>{
  await page.setViewportSize({width:320,height:780})
  await page.goto(url('attendance/1430/playoffs'))
  await expect(page.locator('#empty')).toContainText('Нет сыгранных')
  await page.locator('#season').selectOption({label:'Сезон 2025/26'})
  await expect(page).toHaveURL(url('attendance/1374/playoffs'))
  await expect(page.locator('#listing tbody tr')).toHaveCount(16)
  await expect(page.locator('#attendance-tab')).toBeInViewport()
  await page.locator('#listing .yugra td.name a').click()
  await expect(page.locator('.crowd-fixtures a').first()).toHaveAttribute('href',/901974$/)
  await expect(page.locator('.crowd-fixtures strong').first()).toHaveText('5 500')
  await page.goto(url('attendance/1374/regular/2026-01'))
  await expect(page.locator('[data-crowd=previous]')).toHaveText('Декабрь')
  await expect(page.locator('[data-crowd=current]')).toHaveText('Январь')
  const result=await page.evaluate(()=>{
    const games=[{attendance:0},{},{attendance:100}]
    const {avg,total,count,min}=crowdStats(games)
    return {avg,total,count,min,prev:previousMonth('2026-01')}
  })
  expect(result).toEqual({avg:50,total:100,count:2,min:0,prev:'2025-12'})
  await page.locator('#attendance-filter select').selectOption('2025-09')
  await expect(page.locator('#listing .yugra td.change')).toHaveText('—')
  await expect(page.locator('#listing tbody')).not.toContainText(/NaN|undefined|Infinity/)
})
