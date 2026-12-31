import { test, expect } from '@playwright/test'
import { readFile } from 'node:fs/promises'

import {playoffData} from './match-data.mjs'
const {seasons}=JSON.parse(await readFile('data/league.json','utf8'))
const [current,archive]=seasons
const url=s=>new URL(`../dist/index.html#analytics/${s.id}`,import.meta.url).href
const percent=n=>n.toFixed(1).replace('.',',')+'%'
const avg=n=>n.toFixed(2).replace('.',',')

test.beforeEach(async({page})=>{
  await page.route('https://**',route=>route.abort())
  await page.goto(url(current))
  await expect(page.locator('.map-point')).toHaveCount(current.teams.length)
})

test('Карта силы — шесть режимов, выбор клуба и переход к динамике',async({page})=>{
  const team=current.teams.find(t=>t.name==='Югра')
  const {all:g,home,away,players,power}=team
  const sum=index=>players.filter(p=>p.role!==0&&p.stats).reduce((a,p)=>a+Number(p.stats[index]),0)
  const ten=current.matches.filter(m=>[m.home,m.away].includes(team.name)).slice(0,10)
  const earned=ten.reduce((a,m)=>a+((m.home===team.name)===(m.a>m.b)?2:m.extra?1:0),0)
  const values=[
    [avg(g.gf/g.games),avg(g.ga/g.games)],
    [percent(power.ppRate),percent(power.pkRate)],
    [percent(50*home.points/home.games),percent(50*away.points/away.games)],
    [avg(sum(14)/g.games),percent(100*sum(1)/sum(14))],
    [avg(g.drawn/g.games),avg(g.penalty/g.games)],
    [percent(50*g.points/g.games),percent(5*earned)]
  ]
  await expect(page.locator('.focus-yugra')).toHaveAttribute('aria-pressed','true')
  for(const [i,pair] of values.entries()) {
    await page.locator('[data-mode]').nth(i).click()
    if(i===5 && ten.length<10) continue
    await expect(page.locator('.map-stat b')).toHaveText(pair)
    await expect(page.locator('.strength')).not.toContainText(/NaN|Infinity|undefined/)
  }
  await page.locator('[data-mode]').first().click()
  const index=current.teams.findIndex(t=>t.name!==team.name)
  const other=current.teams[index]
  await page.locator(`[data-map-id="${index}"]`).click()
  await expect(page.locator('#map-club')).toHaveValue(String(index))
  await page.getByRole('link',{name:'Динамика',exact:true}).click()
  await expect(page).toHaveURL(new RegExp(`#club/${current.id}/${other.code}/analytics$`))
  await expect(page.locator('#season-trend')).toBeVisible()
  await page.getByRole('button',{name:'Аналитика лиги'}).click()
  await expect(page).toHaveURL(url(current))
})

test('Матрица совпадает с календарями обоих сезонов по парам, счёту и исходу',async({page})=>{
  for(const [i,s] of seasons.entries()) {
    if(i)await page.locator('#season').selectOption(String(i))
    await expect(page).toHaveURL(url(s))
    const po=await playoffData(s)
    const fixtures=[...po.matches,...s.matches,...s.upcoming,...po.upcoming]
    const games=[...new Set(fixtures.map(m=>m.home+'|'+m.away))].map(pair=>{
      const list=fixtures.filter(m=>m.home+'|'+m.away===pair)
      return {...list[0],more:list.length>1?'*':''}
    })
    const buttons=page.locator('#matrix [data-home]')
    await expect(buttons).toHaveCount(games.length)
    const actual=await buttons.evaluateAll(nodes=>nodes.map(b=>[+b.dataset.home,+b.dataset.away,b.textContent,b.classList[0]]))
    const index=name=>s.teams.findIndex(t=>t.name===name)
    const expected=games.map(m=>[index(m.home),index(m.away),(m.a==null?'·':m.a+':'+m.b)+m.more,
      m.a==null?'future':(m.extra?'extra':'regular')+(m.a>m.b?'-win':'-loss')])
    expect(actual.sort()).toEqual(expected.sort())
  }
  await page.locator('[data-view="clubs"]').click()
  await expect(page.locator('#listing')).toBeVisible()
  await expect(page.locator('#matrix')).toHaveCount(0)
})

test('Выбор пары, оба протокола, стрелки и снятие закрепления',async({page})=>{
  await page.locator('#season').selectOption('1')
  await expect(page).toHaveURL(url(archive))
  const [a,b]=archive.teams
  const cell=page.locator('[data-home="0"][data-away="1"]')
  await page.locator('#matrix-club').selectOption('0')
  await cell.evaluate(b=>b.scrollIntoView({block:'center',inline:'center'}))
  await cell.click()
  for(const [i,home] of [a,b].entries()) {
    const m=archive.matches.find(m=>m.home===home.name&&m.away===[b,a][i].name)
    const link=page.locator(`.matrix-game[href$="idgame=${m.game}"]`)
    await expect(link).toContainText(m.day)
    await expect(link).toHaveAttribute('href',`https://vhlru.ru/report/${archive.id}/?idgame=${m.game}`)
  }
  await cell.press('ArrowDown')
  await expect(page.locator('.matrix-selected')).toHaveAttribute('data-home','2')
  await page.keyboard.press('Escape')
  await expect(page.getByText('Открепить')).toBeHidden()
})

test('На узком экране вкладки аналитики сохраняют выбранный клуб',async({page})=>{
  test.skip(!current.upcoming.length,'Нет предстоящих игр')
  await page.setViewportSize({width:320,height:740})
  const tabs=page.locator('.section-switch')
  const index=current.teams.findIndex(t=>t.name!=='Югра')
  const code=current.teams[index].code
  await page.locator('#map-mode').selectOption({index:1})
  await expect(page.locator('[data-mode="1"]')).toHaveAttribute('aria-pressed','true')
  await page.locator('#map-club').selectOption(String(index))
  await tabs.getByRole('link',{name:'Сложность календаря'}).click()
  await expect(page.locator('#schedule-team')).toHaveValue(code)
  await expect(tabs.locator('[aria-current]')).toHaveAttribute('id','map-schedule')
  const other=current.teams.find(t=>t.code!==code)
  await page.locator('#schedule-team').selectOption(other.code)
  await tabs.getByRole('link',{name:'Прогноз таблицы'}).click()
  await expect(page.locator('#forecast-club')).toHaveValue(other.code)
  await page.locator('#forecast-club').selectOption(code)
  await tabs.getByRole('link',{name:'Карта силы клубов'}).click()
  await expect(page.locator('#map-club')).toHaveValue(String(index))
  await expect(page.locator('#map-opponents')).toHaveAttribute('href',`#club/${current.id}/${code}/opponents`)
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(320)
})

test('Узкий экран и выбор клуба касанием в тёмной теме',async({browser})=>{
  const page=await browser.newPage({viewport:{width:320,height:740},hasTouch:true})
  await page.goto(url(archive))
  await page.locator('#theme').tap()
  await page.locator('#map-club').selectOption('2')
  await page.locator('.strength .map-jump').tap()
  await expect(page.locator('#matrix-club')).toHaveValue('2')
  await page.locator('.matrix-selected').tap()
  await expect(page.getByText('Открепить')).toBeVisible()
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(320)
  await page.close()
})
