import { test, expect } from '@playwright/test'
import { readFile } from 'node:fs/promises'

const {seasons}=JSON.parse(await readFile('data/league.json','utf8'))
const [current,archive]=seasons
const team=current.teams.find(t=>t.name==='Югра')??current.teams[0]
const url=(s,t)=>new URL(`../dist/index.html#club/${s.id}/${t.code}/analytics`,import.meta.url).href
const percent=n=>n.toFixed(1).replace('.',',')+'%'
test.beforeEach(async({page})=>{
  await page.route('https://**',route=>route.abort())
  await page.goto(url(current,team))
  await expect(page.locator('.club-tabs [aria-current]')).toHaveText('Аналитика')
})

test('Конечные точки графиков совпадают с таблицами всех клубов',async({page})=>{
  const result=await page.evaluate(()=>seasons.flatMap(s=>s.teams.map(t=>{
    const game=clubProgress(s,t.name).at(-1)
    const race=leagueMargins(s,t.name).at(-1)
    return [t.name,game?.n,game?.points,game?.lostPoints,game?.gf,game?.ga,game?.diff,race?.played,race?.leader,race?.cutoff]
  })))
  expect(result).toEqual(seasons.flatMap(s=>{
    const points=s.teams.map(t=>t.all.points).sort((a,b)=>b-a)
    return s.teams.map(({name,all:g})=>[name,g.games,g.points,g.games*2-g.points,g.gf,g.ga,g.gf-g.ga,g.games,g.points-points[0],g.points-points[15]])
  }))
})

test('Сравнение на одинаковой дистанции и выбор показателей без потери матча',async({page})=>{
  const chart=page.locator('#season-trend')
  const labels=chart.locator('.trend-values b')
  const slider=chart.locator('input')
  const g=team.all
  await expect(labels.first()).toHaveText(String(g.points))
  const previous=archive.matches.filter(m=>[m.home,m.away].includes(team.name)).reverse().slice(0,g.games)
  if(previous.length===g.games) {
    const total=previous.reduce((a,m)=>a+((m.home===team.name)===(m.a>m.b)?2:m.extra?1:0),0)
    await expect(labels.last()).toHaveText(String(total))
    await expect(page.locator('.season-comparison')).toContainText(archive.label)
  }
  await page.locator('[data-trend="lostPoints"]').click()
  await expect(labels.first()).toHaveText(String(2*g.games-g.points))
  await slider.press('Home')
  await expect(page.locator('.season-comparison strong')).toContainText('1 матч')
  await page.locator('[data-trend="diff"]').click()
  await expect(slider).toHaveValue('0')
  await expect(chart.locator('.trend-foot')).toContainText('№ 1 ·')
  await chart.locator('button').click()
  await expect(labels.first()).toHaveText((g.gf>g.ga?'+':'')+(g.gf-g.ga))
  await page.locator('[data-trend="efficiency"]').click()
  await expect(labels.first()).toHaveText(percent(50*g.points/g.games))
  await page.locator('.club-tabs a').first().click()
  await page.locator('.club-tabs a').filter({hasText:'Аналитика'}).click()
  await expect(chart).toBeVisible()
})

test('Скользящие отрезки, день без матча, смена сезона и узкие экраны',async({page})=>{
  for (const n of [5,10,15]) {
    const button=page.locator(`[data-window="${n}"]`)
    if(team.all.games<n) { await expect(button).toBeDisabled(); continue }
    await button.click()
    const games=current.matches.filter(m=>[m.home,m.away].includes(team.name)).slice(0,n)
    const points=games.reduce((a,m)=>a+((m.home===team.name)===(m.a>m.b)?2:m.extra?1:0),0)
    await expect(page.locator('#form-trend .trend-values b')).toHaveText(percent(50*points/n))
    await expect(page.locator('#form-trend input')).toHaveAttribute('max',String(team.all.games-n))
  }
  const margins=await page.evaluate(()=>{
    const teams=Array.from({length:16},(_,i)=>({name:String(i)}))
    return leagueMargins({teams,days:['a','b','c'],matches:[
      {day:'c',home:'2',away:'1',a:1,b:2,extra:'Б'},
      {day:'b',home:'3',away:'2',a:2,b:0},
      {day:'a',home:'1',away:'3',a:1,b:2,extra:'ОТ'}
    ]},'1')
  })
  expect(margins.map(d=>[d.played,d.leader,d.cutoff])).toEqual([[1,-1,1],[1,-3,1],[2,-1,3]])
  for(const width of [320,390,768,1280]){
    await page.setViewportSize({width,height:800})
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(width)
  }
  if(archive.teams.some(t=>t.name===team.name)){
    await page.locator('#season').selectOption('1')
    await expect(page).toHaveURL(new RegExp('#club/'+archive.id+'/[0-9]+/analytics$'))
    await expect(page.locator('.dynamics')).not.toContainText(/undefined|NaN|Infinity/)
  }
  const solo=current.teams.find(t=>!archive.teams.some(other=>other.name===t.name))
  if(solo){
    await page.goto(url(current,solo))
    await expect(page.locator('.season-comparison')).toContainText('Нет данных клуба за другой сезон')
    await expect(page.locator('#season-trend polyline')).toHaveCount(1)
  }
})
