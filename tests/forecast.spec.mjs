import { test, expect } from '@playwright/test'
import { readFile } from 'node:fs/promises'

const {seasons:[current,archive]}=JSON.parse(await readFile('data/league.json','utf8'))
const yugra=current.teams.find(t=>t.name==='Югра')
const url=hash=>new URL('../dist/index.html#'+hash,import.meta.url).href
const rivals=`club/${current.id}/${yugra.code}/opponents`
const forecast=`forecast/${current.id}/${yugra.code}`

test.beforeEach(async({page})=>{
  await page.route('https://**',route=>route.abort())
})

test('Группы соперников, площадки и таблица до игры',async({page})=>{
  await page.goto(url(rivals))
  const summary=page.locator('#rival-summary')
  await expect(summary.locator('tbody tr')).toHaveCount(5)
  for(const before of [false,true]) {
    await page.locator('#rank-date').selectOption({index:+before})
    for(const venue of ['all','home','away']) {
      await page.locator('#rival-venue').selectOption(venue)
      const rows=Array.from({length:6},()=>({games:0,points:0,left:0,gf:0,ga:0}))
      for(const m of [...current.matches,...current.upcoming]){
        const side=m.home===yugra.name?'home':m.away===yugra.name?'away':null
        if(!side||venue!=='all'&&venue!==side) continue
        const other=current.teams.find(t=>t.name===(side==='home'?m.away:m.home))
        const place=before&&'a' in m?other.ranks[current.days.indexOf(m.day)-1]:other.all.rank
        const index=place==null?3:place<=8?0:place<=16?1:2
        for(const row of [rows[index],rows[5],...(place<=16&&place!=null?[rows[4]]:[])]) {
          if(!('a' in m)) {row.left++;continue}
          row.games++
          const [gf,ga]=side==='home'?[m.a,m.b]:[m.b,m.a]
          row.gf+=gf
          row.ga+=ga
          row.points+=gf>ga?2:m.extra?1:0
        }
      }
      const result=await summary.locator('[data-band]').evaluateAll(trs=>trs.map(tr=>[Number(tr.dataset.band),Array.from(tr.cells,c=>c.textContent)]))
      for(const [index,cells] of result) {
        const {games,points,gf,ga,left}=rows[index]
        expect(cells[1]).toBe(String(games))
        expect(cells[2]).toBe(games?points+' из '+2*games:'—')
        expect(cells[5]).toBe(games?gf+'–'+ga:'—')
        expect(cells[7]).toBe(games?String(2*games-points):'—')
        expect(cells[8]).toBe(String(left))
      }
      expect(rows[5].points).toBe(yugra[venue].points)
      expect(result.length).toBe(rows[3].games?6:5)
    }
  }
  await page.locator('[data-band="5"] button').click()
  await page.reload()
  await expect(page.locator('#rival-venue')).toHaveValue('away')
  await expect(page.locator('#rank-date')).toHaveValue('Перед матчем')
  await expect(page.locator('#rival-band')).toHaveValue('5')
  await expect(page.locator('.rival-matches .match-line')).toHaveCount(yugra.away.games+current.upcoming.filter(m=>m.away===yugra.name).length)
  await expect(page.locator('#club')).not.toContainText(/NaN|undefined|Infinity/)
  await page.setViewportSize({width:320,height:740})
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(320)
  await page.locator('#season').selectOption('1')
  await expect(page.locator('#rival-summary .band-comparison')).toContainText('2024/25')
  await expect(page.locator('[data-band="5"] td').nth(1)).toHaveText(String(archive.teams.find(t=>t.name===yugra.name).all.games))
})

test('Прогноз, прямые ссылки, сценарии и финальная таблица',async({page})=>{
  test.skip(!current.upcoming.length,'Регулярный сезон завершён')
  await page.goto(url('analytics/'+current.id))
  await expect(page.locator('#map-opponents')).toHaveAttribute('href','#'+rivals)
  await page.evaluate(()=>{
    window.simulateSeason=()=>{throw Error('Для готового снимка повторная симуляция не нужна')}
  })
  await page.locator('#map-forecast').click()
  await expect(page).toHaveURL(url(forecast))
  await expect(page.locator('.forecast-table .box-title')).toContainText('100 000 симуляций')
  const table=page.locator('.forecast-table tbody')
  await expect(table.locator('tr')).toHaveCount(current.teams.length)
  const first=await table.textContent()
  const n=current.upcoming.filter(g=>[g.home,g.away].includes(yugra.name)).length
  if(n){
    const w=page.locator('#scenario-wins'),extra=page.locator('#scenario-extra')
    const result=page.locator('.scenario-total b')
    await page.locator('#target-points').press('End')
    await w.press('End')
    await expect(extra).toHaveValue('0')
    await expect(result).toContainText('Итог · '+(yugra.all.points+2*n)+' ')
    await expect(page.locator('#points-needed')).toContainText('100,0%')
    await w.press('Home')
    await extra.press('End')
    await expect(result).toContainText('Итог · '+(yugra.all.points+n)+' ')
    await extra.press('Home')
    await expect(result).toContainText('Итог · '+yugra.all.points+' ')
    await page.locator('#reset-points').click()
    expect(await table.textContent()).toBe(first)
  }
  await page.getByLabel('Итоговое место').press('End')
  await expect(page.locator('#place-readout')).toContainText(current.teams.length+'-е место')
  const other=current.teams.find(t=>t.name!=='Югра')
  await page.locator(`[data-forecast="${other.code}"] button`).click()
  await expect(page.locator('#forecast-club')).toHaveValue(other.code)
  await page.reload()
  await expect(page.locator('.forecast-team h2')).toHaveText(other.name)
  expect(await table.textContent()).toBe(first)
  await page.setViewportSize({width:320,height:740})
  await page.locator('#theme').click()
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(320)
  await page.locator('#forecast-club').selectOption(yugra.code)
  await page.locator('.forecast-team a').click()
  await expect(page).toHaveURL(url(rivals))
  await page.locator('.rivals .box-title a').click()
  await page.locator('#season').selectOption('1')
  await expect(page.locator('#club-title h1')).toHaveText('Итоги сезона')
  await expect(page.locator('#club tbody tr')).toHaveCount(archive.teams.length)
  await expect(page.locator('#club tbody tr').first().locator('td').last()).toHaveText(String(archive.teams[0].all.points))
})

test('Каждое место занято одним клубом, сумма очков и очные встречи при равенстве',async({page})=>{
  await page.goto(url(forecast))
  await expect(page.locator('.analysis-table')).toBeVisible()
  const data=await page.evaluate(()=>{
    const s=window.leagueSnapshot.seasons[0]
    const projection=forecastCache.get(s)
    const teams=['A','B','C'].map(name=>({name}))
    // B wins the tie with A by the head-to-head result, despite A's goal difference.
    const matches=[{home:'B',away:'A',a:1,b:0,extra:''},{home:'A',away:'C',a:7,b:1,extra:''}]
    const tie=simulateSeason({teams,matches,upcoming:[]})
    const extra=simulateSeason({teams,matches:[{...matches[0],extra:'Б'}],upcoming:[{home:'C',away:'B'}]})
    return {runs:simulations,places:projection?.rows.map(r=>Array.from(r.places)),stats:projection?.rows.map(r=>[r.team.name,r.total,r.remaining]),
      tie:tie.rows.map(r=>r.team.name),sum:extra.rows.reduce((a,r)=>a+r.total,0)}
  })
  expect(data.tie).toEqual(['B','A','C'])
  expect(data.runs).toBe(100_000)
  expect(data.sum).toBe(6*data.runs)
  if(current.upcoming.length) {
    const snapshot=JSON.parse(await readFile('dist/league.json','utf8')).seasons[0].forecast
    expect(snapshot.runs).toBe(data.runs)
    expect(snapshot.rows.map(r=>r.places)).toEqual(data.places)
    expect(snapshot.rows).toHaveLength(current.teams.length)
    expect(snapshot.rows[0]).not.toHaveProperty('team')
    for(const [i,places] of data.places.entries()) {
      expect(places.reduce((a,b)=>a+b)).toBe(data.runs)
      expect(data.places.reduce((a,row)=>a+row[i],0)).toBe(data.runs)
    }
    for(const [name,total,left] of data.stats) {
      const t=current.teams.find(t=>t.name===name)
      expect(left).toBe(current.upcoming.filter(m=>[m.home,m.away].includes(name)).length)
      expect(total/data.runs).toBeGreaterThanOrEqual(t.all.points)
      expect(total/data.runs).toBeLessThanOrEqual(t.all.points+2*left)
    }
  }
})
