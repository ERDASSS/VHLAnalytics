import {test,expect} from '@playwright/test'
import {readFile,readdir} from 'node:fs/promises'
import {playoffData} from './match-data.mjs'
import {load} from 'cheerio'
import {playoffId,playoffCalendar} from '../scripts/playoffs.mjs'

const read=async file=>JSON.parse(await readFile(file,'utf8'))
const {seasons}=await read('data/league.json')
const regular=seasons.find(s=>s.id==='1374')
const yugra=regular.teams.find(t=>t.name==='Югра')
const po=await playoffData(regular)
const link=hash=>new URL('../dist/index.html#'+hash,import.meta.url).href
test.beforeEach(async({page})=>page.route('https://**',route=>route.abort()))

test('Архив плей-офф с 2010/11. Победитель определяется только в финале',async()=>{
  const files=await readdir('data/playoffs')
  expect(files).toHaveLength(16)
  const ids=new Set()
  for(const file of files){
    const s=regular.id+'.json'===file?regular:await read('data/archive/'+file)
    const p=await playoffData(s)
    const clubs=new Set(s.teams.map(t=>t.name))
    expect(p.teams).toHaveLength(16)
    expect(p.teams.every(t=>clubs.has(t.name)&&t.players.some(x=>x.stats?.[0]))).toBe(true)
    const final=p.matches.filter(g=>g.round===4)
    if(s.id==='872'){
      expect(final).toHaveLength(0)
      expect(p.champion).toBeUndefined()
      expect(p.matches).toHaveLength(63)
    }else{
      expect(final.filter(g=>(g.a>g.b?g.home:g.away)===p.champion)).toHaveLength(4)
      expect([1,2,3,4].map(n=>new Set(p.matches.filter(g=>g.round===n).flatMap(g=>[g.home,g.away])).size)).toEqual([16,8,4,2])
    }
    const games=new Set(s.matches.map(g=>g.game))
    expect(p.matches.every(g=>g.game&&!games.has(g.game)&&clubs.has(g.home)&&clubs.has(g.away)&&g.a!==g.b)).toBe(true)
    p.matches.forEach(g=>ids.add(g.game))
  }
  expect(ids.size).toBe(1238)
})

test('У нового плей-офф свой ID, до завершения финала нет чемпиона',()=>{
  const $=load('<select><option value="/stats/teams/1430/">26/27 | Регулярный чемпионат</option><option value="/stats/teams/1431/">26/27 | Плей-офф</option></select>')
  expect(playoffId($,'2026/27')).toBe('1431')
  expect(playoffId($,'2027/28')).toBeUndefined()
  expect(playoffCalendar($,'1431',regular).champion).toBeUndefined()
})

test('Таблица регулярки, финальные серии и игроки используют свои турниры',async({page})=>{
  await page.goto(link('standings/1374'))
  const winner=page.locator('#listing .gold')
  await expect(winner.locator('.cup-russia')).toBeVisible()
  await expect(winner.locator('.games')).toHaveText(String(yugra.all.games))
  await expect(winner.locator('.form span').last()).toHaveAttribute('title',/Плей-офф · Финал/)
  await page.locator('#stage-nav').getByText('Плей-офф').click()
  await expect(page.locator('.po-banner h2')).toHaveText('Югра')
  await expect(page.locator('.po-pair')).toHaveCount(15)
  await expect(page.locator('.po-game')).toHaveCount(84)
  await expect(page.locator('.po-game').first()).toHaveAttribute('href',/report\/1375\/\?idgame=901974$/)
  await expect(page.locator('.po-table .gold td').nth(2)).toHaveText('21')
  await page.locator('#po-team').selectOption(yugra.code)
  await expect(page.locator('.po-game')).toHaveCount(21)
  await page.locator('.po-controls').getByText('Игроки').click()
  await page.locator('#role').selectOption({index:3})
  const goalies=po.teams.find(t=>t.name===yugra.name).players.filter(p=>!p.role)
  await expect(page.locator('.all-players tbody tr')).toHaveCount(goalies.length)
  await expect(page.locator('.all-players a[href*="/stats/players/"]')).toHaveAttribute('href',/players\/1375\/all\//)
  await page.locator('#season').selectOption({label:'Сезон 2020/21'})
  await expect(page.locator('.po-banner .cup-petrov')).toBeVisible()
  await page.locator('#season').selectOption({label:'Сезон 2019/20'})
  await expect(page.locator('.po-banner')).toContainText('Кубок не разыгран')
  await expect(page.locator('.po-banner .cup')).toHaveCount(0)
})

test('Кубки в истории, раздельные итоги клуба и фильтр этапа в очных встречах',async({page})=>{
  await page.setViewportSize({width:320,height:780})
  await page.goto(link('history'))
  await expect(page.locator('#all-time .cup')).toHaveCount(15)
  await page.locator('#archive-search').fill('Югра')
  await page.locator('#archive-stage').selectOption('playoffs')
  await expect(page.locator('#all-time tbody td').nth(8)).toHaveText('2')
  await page.locator('#all-time tbody a').click()
  await expect(page.locator('#performances .gold')).toHaveCount(2)
  await expect(page.locator('#performances .cup-petrov')).toHaveCount(1)
  await expect(page.locator('#performances .cup-russia')).toHaveCount(1)
  await page.locator('#performance-stage').selectOption('playoffs')
  await expect(page.locator('#performances .gold').first()).toContainText('Чемпион')
  await expect(page.locator('#performances .gold').first().locator('td').nth(3)).toHaveText('21')
  await page.getByRole('link',{name:'Личные встречи',exact:true}).click()
  await page.locator('#series-year').selectOption('872')
  const rows=page.locator('.series-match')
  const total=await rows.count()
  await page.locator('#series-stage').selectOption('playoffs')
  await expect(rows).toHaveCount(4)
  await expect(rows.first()).toHaveAttribute('href',/report\/875\//)
  await page.locator('#series-stage').selectOption('regular')
  await expect(rows).toHaveCount(total-4)
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(320)
})

test('В последних матчах есть финал, в календаре есть переключатель этапа',async({page})=>{
  await page.goto(link('club/1374/'+yugra.code))
  await expect(page.locator('.scores .po-mark')).toHaveCount(5)
  await page.locator('.scores .box-title a').click()
  await expect(page.locator('#matches .match-line')).toHaveCount(yugra.all.games+21)
  await page.locator('#game-stage').selectOption('playoffs')
  await expect(page.locator('#matches .match-line')).toHaveCount(21)
  await expect(page.locator('#matches .preview-link')).toHaveCount(0)
  await page.locator('#game-stage').selectOption('regular')
  await expect(page.locator('#matches .match-line')).toHaveCount(yugra.all.games)
})
