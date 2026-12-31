import {test,expect} from '@playwright/test'
import {assignArena} from '../scripts/arenas.mjs'

const url=hash=>new URL('../dist/index.html#'+hash,import.meta.url).href
test.beforeEach(async({page})=>page.route('https://**',r=>r.abort()))

test('Рекорды ВХЛ, суммы за карьеру, профиль и отдельный плей-офф',async({page})=>{
  await page.goto(url('history'))
  await page.getByRole('link',{name:'Рекорды лиги'}).click()
  await expect(page.locator('.record-grid')).toHaveCount(5)
  await expect(page.locator('.record-holder').first()).toContainText('325:43')
  await page.locator('#record-group').selectOption('1')
  const points=page.locator('[data-book="1"] .record-card').first()
  await expect(points).toContainText('Очки полевых игроков')
  const max=await page.evaluate(()=>{
    const totals={}
    for(const s of seasons)for(const t of s.teams)for(const p of t.players)
      if(p.role&&p.stats?.[0])totals[p.id]=(totals[p.id]||0)+(p.stats[3]||0)
    return Math.max(...Object.values(totals))
  })
  await expect(points.locator('strong')).toHaveText(String(max))
  await points.locator('summary').click()
  expect(await points.locator('details a').count()).toBeGreaterThanOrEqual(5)
  await points.locator('.record-holder').click()
  await expect(page).toHaveURL(/#player\//)
  await page.goto(url('history/records/playoffs'))
  await expect(page.locator('.record-page')).toBeVisible()
  await expect(page.locator('.record-page')).not.toContainText('мин:сек')
  const career=page.locator('[data-book="1"] .record-holder')
  await expect(career.first()).toHaveAttribute('href',/playoffs$/)
  for(const width of [320,390,768,1280]){
    await page.setViewportSize({width,height:820})
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(width)
  }
  await page.locator('.record-holder').first().click()
  await expect(page.locator('.review-score')).toBeVisible()
})

test('Суммарные рекорды объединяют матчи и результаты игрока до выбора лидеров',async({page})=>{
  await page.goto(url('history/records'))
  const stages=page.locator('.record-page .stage-switch')
  await expect(stages.locator('a')).toHaveCount(3)
  await stages.getByRole('link',{name:'Суммарно'}).click()
  await expect(page).toHaveURL(url('history/records/total'))
  await expect(stages.locator('[aria-current]')).toHaveText('Суммарно')
  await expect(page.locator('.record-grid')).toHaveCount(5)
  const expected=await page.evaluate(()=>{
    const career=new Map(),year=new Map(),teams=new Map()
    for(const s of seasons){
      for(const [stage,tournament] of [s,s.playoffs].entries()){
        if(!tournament)continue
        for(const t of tournament.teams){
          for(const p of t.players){
            if(!p.role||!p.stats?.[0])continue
            const sum=career.get(p.id)??[0,0]
            sum[stage]+=p.stats[3]??0
            career.set(p.id,sum)
            const key=s.id+'-'+p.id
            year.set(key,(year.get(key)??0)+(p.stats[3]??0))
          }
        }
        for(const g of tournament.matches)for(const name of [g.home,g.away]){
          const key=s.id+'-'+name
          teams.set(key,(teams.get(key)??0)+1)
        }
      }
    }
    const best=[...career.values()].sort(([a,b],[c,d])=>c+d-a-b)[0]
    return {best,season:Math.max(...year.values()),games:Math.max(...teams.values())}
  })
  const career=page.locator('[data-book="1"] .record-holder').first()
  await expect(career.locator('strong')).toHaveText(String(expected.best[0]+expected.best[1]))
  await expect(career.locator('small')).toContainText(expected.best.join(' + '))
  await expect(page.locator('[data-book="2"] .record-holder strong').first()).toHaveText(String(expected.season))
  await expect(page.locator('[data-book="3"] .record-holder strong').first()).toHaveText(String(expected.games))
  await expect(page.locator('.record-card h3')).not.toContainText(['Очки клуба'])
  for(const width of [320,390,768,1280]){
    await page.setViewportSize({width,height:820})
    const tops=await stages.locator('a').evaluateAll(links=>links.map(a=>a.offsetTop))
    expect(new Set(tops).size).toBe(1)
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(width)
  }
  await stages.getByRole('link',{name:'Плей-офф'}).click()
  await expect(stages.locator('[aria-current]')).toHaveText('Плей-офф')
  await page.goBack()
  await expect(stages.locator('[aria-current]')).toHaveText('Суммарно')
  await expect(career.locator('small')).toContainText(expected.best.join(' + '))
})

test('Сухая серия учитывает неполные периоды, буллиты, ОТ и обрывается при техническом результате',async({page})=>{
  await page.goto(url('history/records'))
  await expect(page.locator('.record-holder').first()).toBeVisible()
  const records=await page.evaluate(()=>{
    const s=seasons[0],t=s.teams[0],book=new Map()
    const game={home:t.name,away:s.teams[1].name,a:1,b:0,day:'01 октября',extra:'',goals:[[1,300,'eq']]}
    teamStreaks(book,s,t,[
      {...game,game:'1',a:0,b:1,goals:[[-3,3500,'eq']]},
      {...game,game:'2',extra:'Б',a:0,b:1,goals:[]},
      {...game,game:'3',extra:'ОТ',goals:[[4,3670,'eq']]},
      {...game,game:'4',a:0,b:1,goals:[[-1,100,'eq']]},
      {...game,game:'5',technical:t.name},
      {...game,game:'6'}],true)
    return [book.get(dryTitle)[0].value,book.get('Сухие матчи подряд')[0].value]
  })
  expect(records).toEqual([100+3900+3670+100,2])
})

test('Индекс привязан к фактической арене и базе всей лиги, поиск не меняет базу',async({page})=>{
  await page.goto(url('attendance/1430'))
  const row=page.locator('#listing .yugra')
  await expect(row.locator('td.fill')).toBeVisible()
  await expect(row.locator('td.population')).toHaveText('107 473')
  await expect(row.locator('td.seats')).toHaveText('5 500')
  const before=await row.locator('td.index').innerText()
  await page.locator('[data-crowd=index]').click()
  const scores=(await page.locator('td.index').allInnerTexts()).map(Number)
  expect(scores).toEqual([...scores].sort((a,b)=>b-a))
  await page.locator('#query').fill('югра')
  await expect(row.locator('td.index')).toHaveText(before)
  const check=await page.evaluate(()=>{
    const stats=arenaStats([{attendance:1000,arena:{seats:2000,population:100000}},
      {attendance:1000,arena:{seats:1000,population:200000}}])
    return [stats.fill,stats.reach,arenaIndex(stats,stats),arenaIndex(stats,{fill:25,reach:2.5}),
      Number.isNaN(arenaIndex(stats,arenaStats([])))]
  })
  expect(check).toEqual([75,7.5,100,300,true])
  await row.locator('td.index').click()
  await expect(page.locator('.arena-metrics b').first()).toHaveText(before)
  await expect(page.locator('.arena-row')).toContainText('Арена Югра')
  await page.goto(url('club/1430/15540/games/904534'))
  await expect(page.locator('.review-arena')).toContainText('53,6%')
})

test('Справочник арен, архив и неизвестная площадка',async({page})=>{
  const game={game:'999999999'}
  assignArena(game,{[game.game]:'Неизвестная арена'})
  expect(game.arena).toBeUndefined()
  assignArena(game,{[game.game]:'Ханты-Мансийск, КРК «Арена Югра»'})
  expect(game.arena.seats).toBe(5500)
  await page.goto(url('history'))
  await expect(page.locator('#all-time')).toBeVisible()
  const missing=await page.evaluate(()=>seasons.filter(s=>s.label>='2021/22'&&s.label<='2025/26')
    .flatMap(s=>allGames(s).filter(g=>!g.technical&&!(g.arena?.seats>0&&g.arena.population>0)).map(g=>g.game)))
  expect(missing.slice(0,10)).toEqual([])
  await page.goto(url('attendance/189'))
  await expect(page.locator('#listing td.avg').first()).toBeVisible()
  await expect(page.locator('[data-crowd=index]')).toHaveCount(0)
  await expect(page.locator('.hint')).toContainText('Нет данных об аренах')
})
