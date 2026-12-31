import { test, expect } from '@playwright/test'
import { readFile } from 'node:fs/promises'

const {seasons:[s,previous]}=JSON.parse(await readFile('data/league.json','utf8'))
const club=s.teams.find(t=>t.name==='Югра')
const url=hash=>new URL('../dist/index.html#'+hash,import.meta.url).href
const route='club/'+s.id+'/'+club.code
const schedule='schedule/'+s.id+'/'+club.code
const byClub=(season,team)=>season.upcoming.filter(g=>g.home===team.name||g.away===team.name)
const percent=n=>n.toFixed(1).replace('.',',')+'%'

test.beforeEach(async({page})=>{
  await page.route('https://**',r=>r.abort())
})

test('Учитываются сторона площадки, полные дни отдыха и границы года и периода',async({page})=>{
  await page.goto(url(schedule))
  await expect(page.locator('#club-title h1')).toHaveText('Сложность календаря')
  const rows=await page.evaluate(()=>{
    const teams=['A','B','C'].map((name,i)=>({name,all:{games:8,points:10,rank:1+i*8},
      home:{games:4,points:6},away:{games:4,points:4}}))
    const sample={teams,label:'2026/27',matches:[{day:'28 декабря',home:'B',away:'A'}],upcoming:[
      {day:'31 декабря',home:'A',away:'B'},
      {day:'02 января',home:'C',away:'A'},
      {day:'06 января',home:'B',away:'A'},
      {day:'13 января',home:'A',away:'C'}
    ]}
    return [0,7,14,30].map(days=>remainingSchedule(sample,'2026-12-29T22:30:00Z',days).find(row=>row.team.name==='A'))
  })
  expect(rows.map(r=>r.games.length)).toEqual([4,2,3,4])
  expect(rows[0].days).toEqual([2,3,4])
  expect(rows[0].games.map(f=>f.rest)).toEqual([2,1,3,6])
  expect(rows[0].games.map(f=>f.strength)).toEqual([50,75,75,50])
  expect(rows[0]).toMatchObject({rest:3,short:1,home:2,away:2,streak:2,difficulty:62.5,overall:62.5})
  expect(rows[1].streak).toBe(1)
})

test('Календари всех клубов, сравнение, предпросмотр, архив и ссылки',async({page})=>{
  test.skip(!s.upcoming.length,'Нет предстоящих игр')
  await page.goto(url('analytics/'+s.id))
  await page.locator('#map-schedule').click()
  await expect(page).toHaveURL(url(schedule))
  const table=page.locator('#schedule-ranking tr')
  await expect(table).toHaveCount(s.teams.length)
  const rows=await table.evaluateAll(trs=>trs.map(tr=>[tr.dataset.schedule,...Array.from(tr.cells,c=>c.textContent)]))
  let last=Infinity
  for(const [code,,value,,games,home,away,top] of rows){
    const t=s.teams.find(t=>t.code===code)
    const fixtures=byClub(s,t)
    const opponents=fixtures.map(g=>s.teams.find(r=>r.name===(g.home===t.name?g.away:g.home)))
    const rates=opponents.map((r,i)=>{
      const part=fixtures[i].home===t.name?r.away:r.home
      const stats=part.games?part:r.all
      return 50*stats.points/stats.games
    }).filter(Number.isFinite)
    const expected=rates.reduce((a,b)=>a+b,0)/rates.length
    expect(value).toBe(rates.length?percent(expected):'—')
    if(rates.length){expect(expected).toBeLessThanOrEqual(last);last=expected}
    expect(+games).toBe(fixtures.length)
    expect(+home).toBe(fixtures.filter(m=>m.home===t.name).length)
    expect(+away).toBe(fixtures.length-Number(home))
    expect(+top).toBe(opponents.filter(r=>r.all.games&&r.all.rank<=8).length)
  }
  const other=s.teams.find(t=>t!==club)
  await page.locator('#schedule-other').selectOption(other.code)
  await page.locator('[data-period="14"]').click()
  await page.reload()
  await expect(page.locator('#schedule-other')).toHaveValue(other.code)
  await expect(page.locator('[data-period="14"]')).toHaveAttribute('aria-pressed','true')
  await page.locator('[data-period="0"]').click()
  await page.setViewportSize({width:320,height:760})
  await page.locator('#theme').click()
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(320)
  await expect(page.locator('#club')).not.toContainText(/NaN|undefined|Infinity/)
  const list=page.locator('.schedule-card').first()
  if(byClub(s,club).length>3) {
    await list.locator('.fixture-nav button').last().click()
    await expect.poll(()=>list.locator('.fixture-list').evaluate(e=>e.scrollLeft)).toBeGreaterThan(0)
  }
  if(byClub(s,club).length){
    await list.locator('.fixture-chip').first().click()
    await expect(page.locator('.match-preview')).toBeVisible()
    await page.locator('.back').click()
    await expect(page.locator('#matches .match-line:is(.elite,.middle,.outside,.unrated)')).toHaveCount(byClub(s,club).length)
    await page.getByText('Сложность календаря →').click()
  }
  await page.locator('#season').selectOption('1')
  await expect(page.locator('#club')).toContainText('нет предстоящих игр')
})

test('Все типы исходов и сухие матчи согласованы с официальными таблицами',async({page})=>{
  await page.goto(url(route+'/seasons'))
  await expect(page.locator('.season-table')).toBeVisible()
  const values=await page.evaluate(()=>seasons.flatMap(season=>season.teams.map(t=>{
    const g=seasonTotals(t,season.matches.filter(m=>m.home===t.name||m.away===t.name))
    return [t.name,g.points,g.w,g.otw,g.sw,g.sl,g.otl,g.l,g.gf,g.ga,g.clean,g.blank]
  })))
  expect(values).toEqual([s,previous].flatMap(season=>season.teams.map(({name,all:g})=>
    [name,g.points,g.w,g.otw,g.sw,g.sl,g.otl,g.l,g.gf,g.ga,g.clean,g.blank])))
})

test('Из динамики в сравнение, отрезки дома и в гостях, смена сезона',async({page})=>{
  await page.goto(url(route+'/analytics'))
  await page.locator('#season-trend input').press('Home')
  await page.locator('.season-comparison a').click()
  await expect(page.locator('#season-distance')).toHaveValue('1')
  for(const venue of ['home','away','all']) {
    await page.locator('#season-venue').selectOption(venue)
    const pair=[s,previous].map(x=>x.matches.filter(m=>venue==='all'?[m.home,m.away].includes(club.name):m[venue]===club.name).reverse())
    const n=Math.min(...pair.map(g=>g.length))
    if(!n) continue
    await expect(page.locator('#season-distance')).toHaveValue(String(n))
    const scores=pair.map(games=>games.slice(0,n).reduce((p,g)=>p+((g.home===club.name)===(g.a>g.b)?2:g.extra?1:0),0))
    const delta=scores[0]-scores[1]
    await expect(page.locator('[data-total="points"] td')).toHaveText(['Очки',...scores.map(String),(delta>0?'+':'')+delta])
    const fill=page.locator('[data-total="points"] .series-bar i')
    if(scores[0]+scores[1]) expect(await fill.evaluate(i=>parseFloat(i.style.width))).toBeCloseTo(100*scores[0]/(scores[0]+scores[1]),3)
    else await expect(fill).toHaveCount(0)
    await expect(page.locator('[data-total="diff"] .series-bar')).toHaveCount(0)
    await expect(page.locator('.season-insights')).not.toContainText(/NaN|undefined|Infinity/)
  }
  await page.locator('#season-distance').press('Home')
  await page.reload()
  await expect(page.locator('#season-distance')).toHaveValue('1')
  const original=await page.locator('[data-total="points"] td').allTextContents()
  await page.locator('#season').selectOption('1')
  await expect(page.locator('.season-table th').nth(1)).toHaveText(previous.label)
  await expect(page.locator('#season-distance')).toHaveValue('1')
  await expect(page.locator('[data-total="points"] td').nth(1)).toHaveText(original[2])
  await page.locator('#season-max').click()
  for(const width of [320,390,768,1280]){
    await page.setViewportSize({width,height:800})
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(width)
  }
})
