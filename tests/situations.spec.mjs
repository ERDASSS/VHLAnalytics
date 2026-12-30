import {test,expect} from '@playwright/test'
import {readFile} from 'node:fs/promises'
import {parseReport,validGoals} from '../scripts/reports.mjs'

const {seasons}=JSON.parse(await readFile('dist/league.json','utf8'))
const [s,archive]=seasons
const t=s.teams.find(team=>team.name==='Югра')??s.teams[0]
const url=(suffix='')=>new URL(`../dist/index.html#club/${s.id}/${t.code}${suffix}`,import.meta.url).href
const games=s.matches.filter(g=>[g.home,g.away].includes(t.name))
const points=list=>list.reduce((v,g)=>v+((g.home===t.name)===(g.a>g.b)?2:g.extra?1:0),0)

test('Протокол ВХЛ проверяется по периодам и финальному счёту, без решающего буллита',()=>{
  const html=`${['1:0','0:1','0:0','0:0','0:1'].map(pair=>`<span class="match-card__period-score">${pair}</span>`).join('')}
    <table><thead><tr><th>Ш</th><th>Пер</th><th>Вр</th><th>Счет</th><th>Сост</th></tr></thead>
    <tbody><tr><td>1</td><td>1</td><td>00:09</td><td>1:0</td><td>бол.</td></tr>
    <tr><td>2</td><td>2</td><td>30:02</td><td>1:1</td><td>мен.</td></tr>
    <tr><td>3</td><td>РБ</td><td>65:00</td><td>1:2</td><td></td></tr></tbody></table>`
  const m={a:1,b:2,extra:'Б'}
  expect(parseReport(html,m)).toEqual([[1,9,'pp'],[-2,1802,'sh']])
  expect(parseReport(html.replace('1:0','0:1'),m)).toBeUndefined()
  expect(parseReport(html.replace('30:02','50:02'),m)).toBeUndefined()
  expect(parseReport(html,{...m,b:3})).toBeUndefined()
  expect(validGoals({a:1,b:0,extra:'Б'},[])).toBe(true)
  expect(validGoals({a:1,b:0,extra:'ОТ'},[[4,3601,'eq']])).toBe(true)
  expect(validGoals({a:1,b:0,extra:'ОТ'},[[3,3560,'eq']])).toBe(false)
})

test('По всем клубам очки, шайбы и исходы совпадают с календарём',async({page})=>{
  await page.route('https://**',r=>r.abort())
  await page.goto(url('/analytics/periods'))
  await expect(page.locator('#report-count')).toBeVisible()
  const check=await page.evaluate(()=>seasons.flatMap(s=>s.teams.map(t=>{
    const all=s.matches.filter(g=>[g.home,g.away].includes(t.name))
    const {periods,states,strengths,n}=situationStats(t,all)
    const total=(arr,field)=>arr.reduce((v,r)=>v+r[field],0)
    return [t.name,n,total(periods,'gf'),total(periods,'ga'),total(strengths,'gf'),total(strengths,'ga'),
      total(states.slice(2,5),'points'),total(states.slice(5,8),'points'),
      ...periods.slice(0,3).map(p=>p.w+p.d+p.l),states[8].wins,states[9].wins]
  })))
  expect(check).toEqual(seasons.flatMap(s=>s.teams.map(t=>{
    const list=s.matches.filter(g=>g.goals&&[g.home,g.away].includes(t.name))
    const n=list.length
    let gf=0,ga=0,pts=0,ot=0,so=0
    for(const g of list){
      const home=g.home===t.name,win=home===(g.a>g.b)
      gf+=(home?g.a:g.b)-Number(win&&g.extra==='Б')
      ga+=(home?g.b:g.a)-Number(!win&&g.extra==='Б')
      pts+=win?2:g.extra?1:0
      ot+=Number(win&&g.extra==='ОТ')
      so+=Number(win&&g.extra==='Б')
    }
    return [t.name,n,gf,ga,gf,ga,pts,pts,n,n,n,ot,so]
  })))
})

test('Первый гол, преимущество, спецбригады и концовка со стороны гостей',async({page})=>{
  await page.route('https://**',r=>r.abort())
  await page.goto(url('/analytics/periods'))
  await expect(page.locator('#report-count')).toBeVisible()
  const {periods,states,strengths,late,n}=await page.evaluate(()=>situationStats({name:'Б'},[
    {home:'А',away:'Б',a:3,b:2,extra:'ОТ',goals:[[-1,62,'pp'],[-2,1400,'sh'],[3,3299,'sh'],[3,3300,'eq'],[4,3650,'pp']]},
    {home:'А',away:'Б',a:0,b:1,extra:'Б',goals:[]},
    {home:'А',away:'Б',a:0,b:4,extra:''}
  ]))
  expect(n).toBe(2)
  expect(periods[3]).toMatchObject({d:1,l:1,w:0})
  expect(states[0]).toMatchObject({points:1,wins:0})
  expect(states[0].games).toHaveLength(1)
  expect(states[5].points).toBe(1)
  expect(states[6].wins).toBe(1)
  expect(strengths[1]).toMatchObject({gf:1,ga:1})
  expect(strengths[2]).toMatchObject({gf:1,ga:1})
  expect(late).toEqual({gf:0,ga:1})
})

test('Отсутствие протоколов не превращается в нулевой счёт',async({page})=>{
  await page.route('https://**',r=>r.abort())
  await page.goto(url('/analytics/periods'))
  await expect(page.locator('#report-count')).toBeVisible()
  await page.evaluate(()=>{
    season.matches=[{home:activeTeam.name,away:'Тест',a:1,b:0,extra:''}]
    periodsPage(activeTeam,el('#club-content'))
  })
  await expect(page.locator('#report-count')).toContainText('0 из 1')
  await expect(page.locator('#report-content')).toContainText('пока недоступны')
  await expect(page.locator('.game-states')).toBeHidden()
  await page.locator('#report-venue').selectOption('away')
  await expect(page.locator('#report-content')).toContainText('пока нет матчей')
})

test('Отклонения от средних отсортированы, из вывода открывается нужная группа игр',async({page})=>{
  await page.route('https://**',r=>r.abort())
  await page.goto(url('/analytics/insights'))
  await expect(page.locator('.season-findings')).toBeVisible()
  const rows=await page.evaluate(()=>benchmarks(season,activeTeam))
  const deltas=rows.map(row=>Math.abs(row.value-row.base))
  expect(deltas).toEqual([...deltas].sort((a,b)=>b-a))
  const pp=rows.find(row=>row.title==='Большинство')
  if(t.power.pp>=20){
    const total=key=>s.teams.reduce((sum,c)=>sum+c.power[key],0)
    expect(pp.value).toBeCloseTo(100*t.power.ppGoals/t.power.pp)
    expect(pp.base).toBeCloseTo(100*total('ppGoals')/total('pp'))
  }
  const row=rows.find(r=>r.state!==undefined)
  if(!row) return
  if(rows.indexOf(row)>=4) await page.locator('.season-findings summary').first().click()
  await page.getByRole('link',{name:row.title,exact:true}).click()
  await expect(page.locator('.state-row[open]')).toHaveAttribute('data-state',String(row.state))
  await expect(page.locator('.state-row[open] .report-game').first()).toBeVisible()
})

test('От обзора к выводам, фильтрам и протоколам, включая узкие экраны',async({page})=>{
  test.skip(games.length<10||!games.some(g=>g.goals),'Нужны завершённые матчи и протоколы')
  await page.route('https://**',r=>r.abort())
  await page.goto(url())
  await page.locator('.club-insight').click()
  await expect(page).toHaveURL(url('/analytics/insights'))
  const insight=page.locator('#insight-form')
  for(const n of [5,10,15].filter(n=>games.length>=2*n)){
    if(games.length>=20) await page.locator('#insight-window').selectOption(String(n))
    const a=points(games.slice(0,n)),b=points(games.slice(n,n*2))
    await expect(insight.locator('.form-strip b')).toHaveText([b+' из '+2*n,a+' из '+2*n])
    await expect(insight.locator('strong')).toContainText(String(a-b))
  }
  await expect(page.locator('.season-findings')).not.toContainText(/NaN|undefined|Infinity/)
  const widths=[320,360,768,1280]
  for(const w of widths) {
    await page.setViewportSize({width:w,height:820})
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(w)
  }
  await page.getByRole('link',{name:'Периоды и игровые ситуации'}).click()
  await page.locator('#report-venue').selectOption('away')
  await page.locator('#report-limit').selectOption('5')
  const away=games.filter(g=>g.away===t.name).slice(0,5)
  await expect(page.locator('#report-count')).toContainText(away.filter(g=>g.goals).length+' из '+away.length)
  await page.locator('#report-venue').selectOption('all')
  await page.locator('#report-limit').selectOption('0')
  await page.locator('.state-row summary').first().click()
  const game=page.locator('.report-game').first()
  await expect(game).toContainText('По периодам')
  await expect(game.locator('a').last()).toHaveAttribute('href',/^https:\/\/vhlru.ru\/report\//)
  for(const w of widths) {
    await page.setViewportSize({width:w,height:820})
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(w)
  }
  const old=archive.teams.find(team=>team.name===t.name)
  if(old){
    await page.locator('#season').selectOption('1')
    await expect(page).toHaveURL(new RegExp(`#club/${archive.id}/${old.code}/analytics/periods$`))
  }
})
