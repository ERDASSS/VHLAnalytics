import { test, expect } from '@playwright/test'
import { readFile } from 'node:fs/promises'

const {seasons}=JSON.parse(await readFile('data/league.json','utf8'))
const [s,previous]=seasons
const team=s.teams.find(t=>t.name==='Югра')
const url=hash=>new URL('../dist/index.html#'+hash,import.meta.url).href
const advanced=goalie=>'advanced/'+s.id+'/'+(goalie?'goalies':'skaters')
const seconds=v=>v?v.split(':').reduce((n,x)=>60*n+Number(x),0):0

test.beforeEach(async({page})=>{
  await page.route('https://**',route=>route.abort())
})

test('Полевые за 60 минут, переходы и взвешенный средний процент вратарей',async({page})=>{
  await page.goto(url(advanced(false)))
  await expect(page.locator('.advanced-table')).toBeVisible()
  const result=await page.evaluate(()=>seasons.map(season=>{
    const data=advancedStats(season)
    return {
      average:data.average,
      rows:data.rows.map(({p,values})=>[p.id,values]),
      shares:season.teams.map(t=>[...data.clubRows.get(t).values()].filter(r=>!r.p.role).map(r=>r.values.share))
    }
  }))
  for(const [i,season] of seasons.entries()) {
    const all=season.teams.flatMap(t=>t.players).filter(p=>p.stats?.[0])
    const keepers=all.filter(p=>!p.role)
    const average=keepers.reduce((v,p)=>v+p.stats[6],0)/keepers.reduce((v,p)=>v+p.stats[4],0)
    expect(result[i].average).toBeCloseTo(average,10)
    const groups=Map.groupBy(all,p=>p.id)
    expect(result[i].rows).toHaveLength(groups.size)
    let gsaa=0
    const mismatches=[]
    for(const [id,v] of result[i].rows){
      const parts=groups.get(id),field=!!parts[0].role
      const sum=k=>parts.reduce((n,x)=>n+x.stats[k],0)
      const times=parts.map(p=>field?seconds(p.stats[20])*p.stats[0]:seconds(p.stats[13]))
      const time=times.every(Boolean)?times.reduce((a,b)=>a+b):NaN
      const check=(key,expected)=>{
        if(Number.isFinite(expected)?!Number.isFinite(v[key])||Math.abs(v[key]-expected)>1e-8:Number.isFinite(v[key]))
          mismatches.push([id,key,v[key],expected])
      }
      check('time',time)
      if(field) {
        const keys={goals60:1,assists60:2,points60:3,penalty60:7,shots60:14,hits60:22,blocks60:23}
        for(const [k,j] of Object.entries(keys)) check(k,sum(j)*3600/time)
      } else {
        check('gsaa',sum(4)?sum(6)-average*sum(4):NaN)
        check('gap',100*(sum(6)/sum(4)-average))
        check('load',3600*sum(4)/time)
        check('shutouts',100*sum(11)/sum(0))
        check('gaa',3600*sum(5)/time)
        gsaa+=v.gsaa||0
        if(parts.length>1) check('share',NaN)
      }
    }
    expect(mismatches).toEqual([])
    expect(gsaa).toBeCloseTo(0,7)
    for(const shares of result[i].shares) {
      if(shares.length&&shares.every(Number.isFinite)) expect(shares.reduce((a,b)=>a+b)).toBeCloseTo(100,8)
    }
  }
})

test('Вкладки рейтинга на телефоне сохраняют клуб и помещаются в строку',async({page})=>{
  await page.setViewportSize({width:320,height:740})
  const ratings=url(`club/${s.id}/${team.code}/players`)
  await page.goto(ratings)
  const tabs=page.getByRole('navigation',{name:'Статистика игроков'})
  await expect(tabs.locator('[aria-current]')).toHaveAccessibleName('Рейтинг игроков')
  await expect(tabs.locator('a')).toHaveCount(3)
  const positions=await tabs.locator('a').evaluateAll(links=>links.map(a=>a.offsetTop))
  expect(new Set(positions).size).toBe(1)
  await tabs.getByRole('link',{name:'Полевые за 60 минут'}).click()
  await expect(page).toHaveURL(url(advanced(false)+'/'+team.code))
  await tabs.getByRole('link',{name:'Аналитика вратарей'}).click()
  await expect(tabs.locator('[aria-current]')).toHaveAccessibleName('Аналитика вратарей')
  await tabs.getByRole('link',{name:'Рейтинг игроков'}).click()
  await expect(page).toHaveURL(ratings)
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(320)
})

test('Расширенные рейтинги лиги и клуба, поиск и фильтр по времени',async({page})=>{
  await page.goto(url('leaders/'+s.id))
  await page.getByRole('link',{name:'Полевые за 60 минут'}).click()
  await expect(page).toHaveURL(url(advanced(false)))
  await page.locator('#advanced-min').selectOption('0')
  await page.locator('#advanced-role').selectOption('1')
  const rows=page.locator('.advanced-table tbody tr')
  await expect(rows).toHaveCount(50)
  await page.locator('.advanced .player-count button').click()
  await expect(rows).toHaveCount(100)
  await expect(rows.first()).toContainText('Защитник')
  await page.locator('#advanced-key').selectOption('penalty60')
  await expect(page.locator('.advanced-table th[aria-sort]')).toHaveAttribute('aria-sort','ascending')
  await page.locator('[data-advanced="penalty60"]').click()
  await expect(page.locator('.advanced-table th[aria-sort]')).toHaveAttribute('aria-sort','descending')
  await page.locator('#advanced-team').selectOption(team.code)
  await expect(page).toHaveURL(url(advanced(false)+'/'+team.code))
  await page.locator('#advanced-min').selectOption('200')
  const selected=team.players.filter(p=>p.role&&p.stats?.[0]&&seconds(p.stats[20])*p.stats[0]>=12000)
  await expect(rows).toHaveCount(selected.length)
  await page.locator('#advanced-min').selectOption('0')
  const p=team.players.find(p=>p.role&&p.stats?.[0])
  await page.locator('#advanced-search').fill(p.name)
  await expect(rows.first()).toContainText(p.name)
  await page.getByRole('link',{name:'Аналитика вратарей'}).click()
  await expect(page).toHaveURL(url(advanced(true)+'/'+team.code))
  await expect(page.locator('.advanced-table th[aria-sort]')).toHaveText('GSAA')
  await page.locator('#advanced-min').selectOption('0')
  await expect(rows).toHaveCount(team.players.filter(p=>!p.role&&p.stats?.[0]).length)
  await page.locator('#season').selectOption('1')
  const old=previous.teams.find(t=>t.name===team.name)
  await expect(page.locator('#advanced-team')).toHaveValue(old.code)
  await expect(page.locator('#club')).not.toContainText(/NaN|undefined|Infinity/)
})

test('Профиль из заявки, сравнение, история по ID и ссылка ВХЛ',async({page})=>{
  const players=team.players.filter(p=>p.active&&p.role&&p.stats?.[0])
  const player=players.find(p=>previous.teams.some(t=>t.players.some(x=>x.id===p.id&&x.stats?.[0])))
  const rival=players.find(p=>p!==player)
  await page.goto(url('club/'+s.id+'/'+team.code+'/roster'))
  await page.locator('.athlete').filter({hasText:player.name}).first().click()
  await expect(page).toHaveURL(url('player/'+s.id+'/'+player.id))
  await expect(page.locator('.bio a.source-player')).toHaveAttribute('href','https://vhlru.ru/players/'+player.id+'/')
  await expect(page.locator('.history-players')).toContainText(previous.label)
  await page.locator('#compare-query').fill(rival.name)
  await page.locator('#compare-player').selectOption(rival.id)
  await expect(page).toHaveURL(url('player/'+s.id+'/'+player.id+'/'+rival.id))
  await page.reload()
  await page.locator('#profile-min').selectOption('0')
  await expect(page.locator('.bio')).toHaveCount(2)
  await expect(page.locator('.radar-line')).toHaveCount(2)
  await expect(page.locator('[data-player-metric="points60"] .percentile')).toHaveCount(2)
  await expect(page.locator('[data-player-metric="points60"] .series-bar')).toBeVisible()
  for(const width of [320,390,768,1280]){
    await page.setViewportSize({width,height:800})
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(width)
  }
  await page.getByText('Снять сравнение').click()
  await expect(page.locator('.bio')).toHaveCount(1)
  await expect(page.locator('.profile-table .series-bar')).toHaveCount(0)
  await page.locator('#season').selectOption('1')
  await expect(page).toHaveURL(url('player/'+previous.id+'/'+player.id))
  await expect(page.locator('.profile-table')).not.toContainText(/NaN|undefined|Infinity/)
})

test('Рейтинг вратарей, ничьи в процентилях и направление КН',async({page})=>{
  const [a,b]=team.players.filter(p=>p.role===0&&p.stats?.[0])
  await page.goto(url('player/'+s.id+'/'+a.id+'/'+b.id))
  await expect(page.locator('[data-player-metric="gsaa"] td')).toHaveCount(3)
  await expect(page.locator('[data-player-metric="gsaa"] .series-bar,[data-player-metric="gap"] .series-bar')).toHaveCount(0)
  await expect(page.locator('[data-player-metric="games"] .series-bar')).toBeVisible()
  await page.locator('#profile-min').selectOption('0')
  const ranks=await page.evaluate(()=>{
    const players=[1,2,2,4].map(gaa=>({p:{role:0},values:{time:600,gaa}}))
    return players.map(r=>playerStanding(r,'gaa',players,0))
  })
  expect(ranks.map(r=>r.rank)).toEqual([1,2,2,4])
  expect(ranks.map(r=>r.percentile)).toEqual([100,50,50,0])
  await page.locator('#theme').click()
  await page.setViewportSize({width:320,height:780})
  await expect(page.locator('.profile-layout')).not.toContainText(/NaN|undefined|Infinity/)
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(320)
})
