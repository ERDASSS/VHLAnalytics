import {test,expect} from '@playwright/test'
import {readFile,readdir} from 'node:fs/promises'
import {validGoals} from '../scripts/reports.mjs'

import {combinedGames} from './match-data.mjs'
const read=async file=>JSON.parse(await readFile(file,'utf8'))
const {seasons}=await read('data/league.json')
const past=await Promise.all((await readdir('data/archive')).map(file=>read('data/archive/'+file)))
const all=[...seasons,...past]
const fullCalendar=await combinedGames(all)
const archiveLogos=await read('data/archive-logos.json')
const oldest=past.find(s=>s.id==='189')
const club=seasons[0].teams.find(t=>t.name==='Югра')
const rival=seasons[0].teams.find(t=>t.name==='Рубин')
const base=`${seasons[0].id}/${club.code}`
const url=hash=>new URL('../dist/index.html#'+hash,import.meta.url).href
test.beforeEach(async({page})=>{
  await page.route('https://**',r=>r.abort())
})

test('Во всех сезонах и в общей таблице загружаются эмблемы клубов',async({page})=>{
  await page.goto(url('history'))
  await expect(page.locator('#all-time')).toBeVisible()
  await expect(page.locator('#all-time .initial')).toHaveCount(0)
  const teams=await page.evaluate(()=>seasons.flatMap(s=>s.teams.map(t=>[s.id,t.name,t.logo])))
  expect(teams).toHaveLength(all.flatMap(s=>s.teams).length)
  for(const [id,name,file] of teams){
    const source=all.find(s=>s.id===id).teams.find(t=>t.name===name)
    expect(file,id+' '+name).toBe(source.logo??archiveLogos[name]?.file)
    expect(file,id+' '+name).toMatch(/^[a-z0-9-]+\.png$/)
  }
  const broken=await page.evaluate(async files=>{
    const failed=[]
    await Promise.all(files.map(async file=>{
      const img=new Image()
      img.src='logos/'+file
      try{await img.decode()}catch{failed.push(file)}
    }))
    return failed
  },[...new Set(teams.map(t=>t[2]))])
  expect(broken).toEqual([])
})

test('Архив с 2010/11 согласован с результатами, очками и календарями',async()=>{
  expect(past).toHaveLength(15)
  expect(new Set(all.map(s=>s.id)).size).toBe(17)
  for(const s of past){
    const max=s.label<'2018'?3:2
    expect(s.winPoints).toBe(max)
    expect(s.matches.every(m=>m.technical?!m.goals:validGoals(m,m.goals))).toBe(true)
    for(const t of s.teams){
      const games=s.matches.filter(g=>g.home===t.name||g.away===t.name)
      const points=games.reduce((sum,g)=>{
        const winner=g.technical??(g.a>g.b?g.home:g.away)
        return sum+(winner===t.name?(g.extra?2:max):g.extra?1:0)
      },0)
      expect([games.length,points,t.ranks.at(-1),t.players.length>0]).toEqual([t.all.games,t.all.points,t.all.rank,true])
    }
  }
})

test('История очков, периоды и группы всех клубов учитывают регламент сезона',async({page})=>{
  await page.goto(url('history'))
  await expect(page.locator('#all-time')).toBeVisible()
  const failures=await page.evaluate(()=>{
    const errors=[]
    for(const s of seasons){
      for(const team of s.teams){
        const stats=team.all
        const games=s.matches.filter(g=>g.home===team.name||g.away===team.name)
        const end=clubProgress(s,team.name).at(-1)
        const total=seasonTotals(team,games)
        const group=opponentGroups(s,team,false,'all')[5]
        const max=(s.label<'2018'?3:2)*stats.games
        const values=[end,total,group,metrics(team,'all')]
        const {periods,states}=situationStats(team,games)
        const protocols=games.filter(g=>g.goals)
        const score=protocols.reduce((sum,g)=>sum+earned(s,team.name,g),0)
        if(values.some(v=>v.points!==stats.points||v.gf!==stats.gf||v.ga!==stats.ga)
          ||total.lostPoints!==max-stats.points||Math.abs(earnedRate(group)-100*stats.points/max)>.001
          ||states.slice(5,8).reduce((sum,r)=>sum+r.points,0)!==score
          ||periods[0].w+periods[0].d+periods[0].l!==protocols.length)
          errors.push([s.label,team.name])
      }
    }
    return errors
  })
  expect(failures).toEqual([])
})

test('Локально распаковывается только выбранный сезон, в 2010/11 действует трёхочковая система',async({page})=>{
  await page.goto(url(''))
  await expect(page.locator('#season option')).toHaveCount(17)
  expect(await page.evaluate(()=>seasons.length)).toBe(2)
  await page.locator('#season').selectOption({label:'Сезон 2010/11'})
  await expect(page.locator('#listing tbody tr')).toHaveCount(20)
  expect(await page.evaluate(()=>seasons.map(s=>s.id))).toEqual([...seasons.map(s=>s.id),'189'])
  await expect(page.locator('#listing tbody tr').first().locator('.lostPoints')).toHaveText('44')
  await page.reload()
  await expect(page.locator('#season')).toHaveValue('16')
  await page.locator('#listing tbody tr').first().locator('td.name a').click()
  await page.locator('.club-tabs a').getByText('Аналитика',{exact:true}).click()
  await expect(page.locator('#season-trend .trend-values b').first()).toHaveText('124')
  await page.goto(url('advanced/189/skaters'))
  await expect(page.locator('#advanced-key')).toHaveValue('points')
  await expect(page.locator('.advanced')).not.toHaveCount(0)
})

test('Выбор сезона отличает доступные годы клуба и игрока и сбрасывает ограничения в лиге',async({page})=>{
  const picker=page.locator('#season')
  const year=label=>picker.locator('option').filter({hasText:label})
  const years=picker.locator('option:enabled')
  await page.goto(url('club/704/9074'))
  await expect(page.locator('.club-id h1')).toContainText('ХК Саров')
  await expect(year('2019/20')).toBeDisabled()
  await expect(year('2019/20')).toContainText('Вне ВХЛ')
  await expect(year('2017/18')).toBeEnabled()
  await expect(years).toHaveCount(9)
  const colors=await picker.evaluate(node=>[':enabled',':disabled'].map(state=>
    getComputedStyle(node.querySelector('option'+state)).color))
  expect(colors[0]).not.toBe(colors[1])
  await picker.selectOption({label:'Сезон 2017/18'})
  await expect(page).toHaveURL(url('club/492/6888'))

  await page.setViewportSize({width:320,height:780})
  await page.goto(url('player/1051/21097/playoffs'))
  await expect(page.locator('.bio')).toBeVisible()
  await expect(year('2021/22')).toBeDisabled()
  await expect(year('2021/22')).toContainText('Нет в плей-офф')
  await expect(year('2022/23')).toBeEnabled()
  await expect(year('2026/27')).toContainText('Не начался')
  await page.locator('#club-title').getByText('Регулярный чемпионат').click()
  await expect(year('2021/22')).toBeEnabled()
  await expect(year('2021/22')).toHaveText('Сезон 2021/22')
  await expect(year('2010/11')).toContainText('Нет данных')
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(320)

  await page.getByRole('button',{name:'Лидеры лиги'}).click()
  await expect(years).toHaveCount(17)
  await expect(picker.locator('option span')).toHaveCount(0)
})

test('История ВХЛ открывается из шапки и имеет отдельную подсветку во всех разделах архива',async({page})=>{
  await page.goto(url('analytics/'+seasons[0].id))
  const active=page.locator('header [data-view][aria-pressed=true]')
  const history=page.getByRole('button',{name:'История ВХЛ'})
  await expect(active).toHaveAttribute('data-view','analytics')
  await history.click()
  await expect(page).toHaveURL(/#history$/)
  await expect(active).toHaveAttribute('data-view','history')
  await expect(page).toHaveTitle('История ВХЛ · Хоккейная Югра')
  for(const width of [320,360,768,1061,1161,1366]){
    await page.setViewportSize({width,height:800})
    await expect(history).toBeInViewport({ratio:0.99})
    expect(await page.locator('.bar').evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThanOrEqual(1)
  }
  await page.getByRole('link',{name:'История и рекорды'}).click()
  await expect(page.locator('#club-timeline')).toBeVisible()
  await expect(active).toHaveAttribute('data-view','history')
  await page.getByRole('link',{name:'Личные встречи',exact:true}).click()
  await expect(page.locator('.series-match').first()).toBeVisible()
  await expect(active).toHaveAttribute('data-view','history')
  await history.click()
  await expect(page.locator('#all-time')).toBeVisible()
  await page.getByRole('button',{name:'Аналитика лиги'}).click()
  await expect(active).toHaveAttribute('data-view','analytics')
  await page.goBack()
  await expect(active).toHaveAttribute('data-view','history')
})

test('Сводная таблица, рекорды, история и все игры пары',async({page})=>{
  const games=fullCalendar.filter(g=>[g.home,g.away].includes(club.name)&&[g.home,g.away].includes(rival.name))
  await page.goto(url('history'))
  await expect(page.locator('#all-time')).toBeVisible()
  await page.locator('#archive-search').fill('Журиков')
  await expect(page.locator('.career-link[href$="/4670"]')).toContainText('2010/11')
  await page.locator('#archive-search').fill('Югра')
  await expect(page.locator('#all-time tbody tr')).toHaveCount(1)
  await expect(page.locator('#all-time tbody td').nth(1)).toHaveText('9')
  await page.locator('#all-time tbody a').click()
  await expect(page.locator('#club-timeline input')).toHaveAttribute('max','8')
  await page.locator('#history-field').selectOption('rank')
  await page.locator('#club-timeline input').press('Home')
  await expect(page.locator('#club-timeline .trend-foot')).toContainText('2018/19')
  await expect(page.locator('.archive-kpi strong')).toHaveCount(5)
  await page.getByRole('link',{name:'Личные встречи',exact:true}).click()
  await expect(page.locator('.series-match')).toHaveCount(games.length)
  await page.locator('#series-venue').selectOption('away')
  await expect(page.locator('.series-match')).toHaveCount(games.filter(g=>g.away===club.name).length)
  await page.locator('#series-year').selectOption('704')
  await expect(page.locator('.series-match')).toHaveCount(1)
  await page.locator('[data-view="clubs"]').click()
  await expect(page.locator('#season')).toBeVisible()
})

test('Полоски личных встреч учитывают порядок команд, сезон и площадку',async({page})=>{
  const pair=seasons[0].id+'/'+rival.code
  await page.setViewportSize({width:320,height:740})
  const rows=page.locator('.series-metric')
  async function check(values){
    await expect(rows.locator('b')).toHaveText(values.flat().map(String))
    for(const [i,[left,right]] of values.entries()){
      const bar=rows.nth(i).locator('.series-bar')
      if(left+right===0)await expect(bar.locator('i')).toHaveCount(0)
      else expect(await bar.evaluate(el=>parseFloat(el.firstElementChild.style.width))).toBeCloseTo(100*left/(left+right),3)
    }
  }
  await page.goto(url('history/'+base+'/'+pair))
  const games=fullCalendar.filter(g=>[g.home,g.away].every(n=>n===club.name||n===rival.name))
  const totals=[club,rival].map(t=>{
    const wins=games.filter(g=>(g.technical??(g.a>g.b?g.home:g.away))===t.name)
    return [wins.length,games.reduce((sum,g)=>sum+(g.home===t.name?g.a:g.b),0),
      wins.filter(g=>g.extra==='ОТ').length,wins.filter(g=>g.extra==='Б').length]
  })
  await check(totals[0].map((n,i)=>[n,totals[1][i]]))
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(320)
  await page.locator('#series-year').selectOption('704')
  await page.locator('#series-venue').selectOption('away')
  await check([[0,1],[3,4],[0,0],[0,1]])
  await page.locator('#series-venue').selectOption('home')
  await check([[0,1],[1,4],[0,0],[0,0]])
  await page.goto(url('history/'+pair+'/'+base))
  await expect(page.locator('.series-teams strong').first()).toHaveText(rival.name)
  await check(totals[1].map((n,i)=>[n,totals[0][i]]))
})

test('Сравнение любых двух сезонов, ссылка и исторический профиль',async({page})=>{
  await page.goto(url('club/'+base+'/seasons'))
  await page.locator('#other-season').selectOption('704')
  await expect(page.locator('.season-table th').nth(2)).toHaveText('2018/19')
  await page.locator('#compare-length').selectOption('full')
  await expect(page.locator('[data-total=points] td').nth(2)).toHaveText('75')
  await expect(page.locator('.season-range')).toBeHidden()
  await page.locator('#season').selectOption({label:'Сезон 2021/22'})
  await expect(page.locator('.season-table th').nth(1)).toHaveText('2021/22')
  await page.reload()
  await expect(page.locator('#compare-length')).toHaveValue('full')
  await expect(page.locator('.season-table th').nth(2)).toHaveText('2018/19')
  await page.goto(url('club/189/'+oldest.teams[0].code+'/seasons/all-0-704'))
  await expect(page.locator('[data-total=points] td').nth(1)).toHaveText('124')
  await expect(page.locator('[data-total=efficiency] td').nth(1)).toHaveText('73,8%')
  const oldestClub=oldest.teams[0]
  const p=oldestClub.players.find(p=>p.role&&p.stats[0]&&past.some(s=>s!==oldest&&s.teams.some(t=>t.players.some(x=>x.id===p.id&&x.stats[0]))))
  await page.goto(url('player/189/'+p.id))
  await expect(page.locator('.history-players')).toContainText('2010/11')
  await expect(page.locator('.history-players tbody tr').nth(1)).toBeVisible()
  await expect(page.locator('#club')).not.toContainText(/NaN|undefined|Infinity/)
})
