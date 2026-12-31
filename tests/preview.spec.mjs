import { test, expect } from '@playwright/test'
import { readFile } from 'node:fs/promises'

import {combinedGames} from './match-data.mjs'
const {seasons}=JSON.parse(await readFile('data/league.json','utf8'))
const [s]=seasons
const url=hash=>new URL('../dist/index.html#'+hash,import.meta.url).href
const club=name=>s.teams.find(t=>t.name===name)
test.beforeEach(async({page})=>{
  await page.route('https://**',route=>route.abort())
})

test('Превью из календаря гостей, форма, прямой адрес и возврат',async({page})=>{
  const m=s.upcoming.find(g=>g.game)
  test.skip(!m,'Нет предстоящих матчей с ID')
  const path=`club/${s.id}/${club(m.away).code}/games`
  await page.goto(url(path))
  await page.locator('#where').selectOption({index:2})
  const link=page.locator(`#matches .preview-link[href$="/${m.game}"]`)
  await link.click()
  await expect(page).toHaveURL(url(path+'/'+m.game))
  await page.reload()
  await expect(page.locator('.match-team strong')).toHaveText([m.home,m.away])
  await expect(page.locator('#club-title a[target="_blank"]')).toHaveAttribute('href',`https://online.vhlru.ru/online/${m.game}.html`)
  const teams=[m.home,m.away]
  for(const [i,name] of teams.entries()){
    const last=s.matches.filter(g=>g.home===name||g.away===name).slice(0,10)
    const form=page.locator('.match-form .form').nth(i)
    for(const n of [5,10]){
      const points=last.slice(0,n).reduce((total,g)=>total+((g.home===name)===(g.a>g.b)?2:g.extra?1:0),0)
      await expect(form.locator('xpath=following-sibling::small')).toContainText('За '+n+' игр · '+(last.length<n?'—':points+' из '+2*n))
    }
  }
  const h2h=(await combinedGames(seasons)).filter(g=>teams.includes(g.home)&&teams.includes(g.away))
  await expect(page.locator('.past-game')).toHaveCount(h2h.length)
  if(teams.every(name=>club(name).all.games>=10)) {
    const [a,b]=await page.locator('.odds b').allTextContents()
    expect(parseInt(a)+parseInt(b)).toBe(100)
    await page.locator('.odds summary').click()
  }
  await page.setViewportSize({width:320,height:740})
  await page.locator('#theme').click()
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(320)
  await expect(page.locator('.match-preview')).not.toContainText(/NaN|undefined|Infinity/)
  await page.locator('.back').click()
  await expect(page).toHaveURL(url(path))
  await expect(link).toBeVisible()
})

test('Ближайшая игра без ID, отдых через Новый год и ссылка после завершения',async({page})=>{
  const [a,b]=s.teams
  await page.goto(url(''))
  await expect(page.locator('#listing tbody tr')).toHaveCount(s.teams.length)
  // Simulate the opening schedule and later updates to the offline snapshot.
  await page.evaluate(()=>{
    const season=window.leagueSnapshot.seasons[0]
    const [a,b,c]=season.teams.map(t=>t.name)
    season.matches=[{home:b,away:c,day:'28 декабря',a:1,b:0,extra:''}]
    season.upcoming=[{home:c,away:a,day:'31 декабря',time:'18:00'},{home:a,away:b,day:'02 января',time:''}]
  })
  await page.goto(url(`club/${s.id}/${b.code}`))
  await page.locator('.scores .preview-link').click()
  await expect(page.locator('.match-banner')).toContainText('после 10 матчей')
  await expect(page.locator('.match-stat').filter({hasText:'Дней отдыха'}).locator('b')).toHaveText(['1','4'])
  await expect(page.locator('.match-stat').filter({hasText:'Дней отдыха'}).locator('.series-bar i')).toHaveAttribute('style','width:20%')
  await expect(page.locator('.match-team strong')).toHaveText([a.name,b.name])
  await expect(page.locator('#club-title')).toContainText('Время не указано')
  const address=page.url()
  await page.locator('.back').click()
  await expect(page.locator('#matches')).toBeVisible()
  await page.evaluate(()=>{
    const season=window.leagueSnapshot.seasons[0]
    season.matches.unshift({...season.upcoming.pop(),game:'123',a:2,b:1,extra:'Б'})
  })
  await page.goto(address)
  await expect(page.locator('#club-title h1')).toHaveText('Аналитика матча')
  await expect(page.locator('.review-score>b')).toHaveText('2:1')
  await expect(page.locator('.review-score')).toContainText('Победа по буллитам')
  await expect(page.locator('.odds')).toHaveCount(0)
})

test('Переход из матрицы и смена сезона',async({page})=>{
  const m=s.upcoming.find(g=>seasons[1].teams.some(t=>t.name===g.home))
  test.skip(!m,'Нет подходящего матча')
  await page.goto(url('analytics/'+s.id))
  const i=s.teams.indexOf(club(m.home)), j=s.teams.indexOf(club(m.away))
  await page.locator(`[data-home="${i}"][data-away="${j}"]`).click()
  await page.locator('#meetings-detail .preview-link').first().click()
  await expect(page.locator('.match-team strong')).toHaveText([m.home,m.away])
  await page.locator('#season').selectOption('1')
  await expect(page.locator('#matches')).toBeVisible()
  await expect(page.locator('.match-preview')).toHaveCount(0)
})
