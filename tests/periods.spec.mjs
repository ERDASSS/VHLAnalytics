import {test,expect} from '@playwright/test'
import {readFile} from 'node:fs/promises'

const league=JSON.parse(await readFile('dist/league.json','utf8'))
const [s]=league.seasons
const team=s.teams.find(t=>t.name==='Югра')
const url=(game,code=team.code,view='ice/all')=>new URL('../dist/index.html#cards/'+s.id+'/'+code+'/periods/'+game+'/'+view,import.meta.url).href
const ready=page=>expect(page.locator('#card-save')).toBeEnabled()
const field=(p,k)=>p.locator('[data-key="'+k+'"]')
const select=(p,key)=>p.locator('#card-period').selectOption(key)
const example=s.matches.find(m=>m.game==='904534')

test('Сводка и три периода «Югра» — «ХК Норильск», редактор и PNG',async({page})=>{
  test.skip(!example,'Другой сезон')
  await page.goto(new URL('../dist/index.html#club/'+s.id+'/'+team.code+'/games',import.meta.url).href)
  await page.locator('#matches a[href$="/periods/904534"]').click()
  await ready(page)
  await expect(page.locator('#card-alert')).toBeEmpty()
  await expect(page.locator('.period-feed a')).toHaveAttribute('href','https://online.vhlru.ru/online/904534.html')
  await expect(page.locator('#card-period option')).toHaveText(['1-й период','2-й период','3-й период','Весь матч'])
  const rows=[
    [[1,1],[29,19],[15,9],[10,12],[3,5],[12,9],[2,0]],
    [[2,2],[18,15],[10,10],[9,15],[2,4],[10,3],[6,6]],
    [[6,2],[16,23],[10,16],[13,9],[3,3],[4,14],[4,0]],
    [[6,2],[63,57],[35,35],[32,36],[8,12],[26,26],[12,6]]
  ]
  for(const [j,key] of ['1','2','3','all'].entries()){
    await select(page,key)
    await ready(page)
    await expect(page.locator('.edit-line')).toHaveCount(6)
    await expect(field(page,'extra'+(key==='all'?'':key))).toHaveValue(key==='all'?'Итоговый счёт':'Общий счёт')
    const actual=await page.evaluate(key=>Array.from({length:7},(_,i)=>['home','away'].map(side=>
      +document.querySelector('[data-key="'+side+key+i+'"]').value)),key)
    expect(actual).toEqual(rows[j])
  }
  await expect(field(page,'title')).toHaveValue('Статистика матча')
  await expect(field(page,'home32')).toHaveCount(0)
  await select(page,'3')
  await expect(field(page,'title3')).toHaveValue('3-й период')
  await field(page,'home32').fill('12')
  await page.locator('[data-theme=pulse]').click()
  await ready(page)
  const dl=page.waitForEvent('download')
  await page.locator('#card-save').click()
  const file=await dl
  expect(file.suggestedFilename()).toContain('3-й период')
  const png=await readFile(await file.path())
  expect([png.readUInt32BE(16),png.readUInt32BE(20)]).toEqual([1600,2000])
  await select(page,'all')
  await page.reload()
  await ready(page)
  await expect(field(page,'homeall2')).toHaveValue('35')
  await select(page,'3')
  await expect(field(page,'home32')).toHaveValue('12')
  await page.locator('[data-action=reset]').click()
  await expect(field(page,'home32')).toHaveValue('10')
  for(const width of [320,390,760,761,960,961,992,1280]){
    await page.setViewportSize({width,height:800})
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(width)
  }
})

test('Овертайм и победный буллит считаются раздельно',async({page})=>{
  const club=s.teams.find(t=>t.name==='Барс')
  test.skip(!club||!s.matches.some(m=>m.game==='904532'),'Другой сезон')
  await page.goto(url('904532',club.code))
  await ready(page)
  await expect(field(page,'homeShootout')).toHaveValue('3')
  await expect(field(page,'awayShootout')).toHaveValue('2')
  await expect(field(page,'extra')).toHaveValue('По буллитам')
  await expect(field(page,'homeall6')).toHaveValue('8')
  await select(page,'3')
  await expect(field(page,'home30')).toHaveValue('2')
  await expect(field(page,'away30')).toHaveValue('2')
  await select(page,'ot')
  await expect(field(page,'homeot0')).toHaveValue('2')
  await expect(field(page,'awayot0')).toHaveValue('2')
  // The text feed listed 0 before an official correction to 2 penalty minutes.
  await expect(field(page,'homeot6')).toHaveValue('2')
  await expect(field(page,'homeot2')).toHaveValue('7')
  await expect(field(page,'awayot2')).toHaveValue('1')
  await page.goto(url('904513',club.code,'aurora/ot'))
  await ready(page)
  await expect(field(page,'homeot0')).toHaveValue('2')
  await expect(field(page,'awayot0')).toHaveValue('3')
  await select(page,'3')
  await expect(field(page,'away30')).toHaveValue('2')
  await select(page,'all')
  await expect(field(page,'awayall2')).toHaveValue('26')
  await expect(field(page,'homeShootout')).toHaveCount(0)
})

test('Итоговая таблица уточняет сводку без потери общего числа бросков',async({page})=>{
  test.skip(!example,'Другой сезон')
  await page.goto(url(example.game))
  await ready(page)
  const parsed=await page.evaluate(()=>parsePeriodFeed({home:'А',away:'Б'},{
    teams:['А','Б'],status:'матч завершен',score:'2:1',
    events:['Статистика 1-го периода: Броски: 10-7 ; Блокированные броски: 3-5 ; Штраф: 2-0'],
    tables:[{tab:'stats-teams-period-1',cells:[['Команда','БлБ','Штр'],['А','3','2'],['Б','4','']]}]
  }))
  expect(parsed.rows['1'][1]).toEqual([10,7])
  expect(parsed.rows['1'][4]).toEqual([3,4])
  expect(parsed.rows['1'][6]).toEqual([2,0])
  expect(parsed.rows['1'][5]).toBeNull()
})

test('Автообновление не смешивает периоды с промежуточным итогом и сохраняет правки',async({page})=>{
  test.skip(!example,'Другой сезон')
  const live=structuredClone(league)
  const current=live.seasons[0]
  current.matches=current.matches.filter(m=>m.game!==example.game)
  current.upcoming.unshift({game:example.game,home:example.home,away:example.away,day:example.day,time:'15:00'})
  await page.clock.install({time:new Date('2026-12-29T13:00:00Z')})
  await page.route('https://vhl.test/**',route=>{
    const file=new URL(route.request().url()).pathname.slice(1)
    return file==='league.json'?route.fulfill({json:live}):route.fulfill({path:'dist/'+file})
  })
  let calls=0
  await page.route('https://online.vhlru.ru/online/904534.html',route=>{
    calls++
    if(calls===3)return route.abort()
    const lines=['Статистика 1-го периода: Голы: 1-1 ; Броски в створ: 15-9 ; Штраф: 2-0']
    if(calls===2)lines.unshift('Статистика матча по итогам двух периодов: Голы: 2-2 ; Броски в створ: 25-19',
      'Статистика 2-го периода: Голы: 1-1 ; Броски в створ: 10-10 ; Штраф: 6-6')
    return route.fulfill({headers:{'Access-Control-Allow-Origin':'*'},contentType:'text/html; charset=utf-8',
      body:'<div class="game__team-name">Югра</div><div class="game__team-name">ХК Норильск</div>'+
        '<div class="game-event-item__right">'+lines.map(line=>'<p>'+line+'</p>').join('')+'</div>'})
  })
  await page.goto('https://vhl.test/index.html#cards/'+s.id+'/'+team.code+'/periods/904534')
  await expect(field(page,'homeall2')).toHaveValue('15')
  await expect(field(page,'awayall6')).toHaveValue('0')
  await expect(field(page,'homeall0')).toHaveValue('1')
  await field(page,'title').fill('Наш матч')
  await select(page,'2')
  await expect(field(page,'away26')).toHaveValue('—')
  await expect(field(page,'home20')).toHaveValue('—')
  await page.clock.fastForward(61000)
  await expect(field(page,'away22')).toHaveValue('10')
  await expect(field(page,'home20')).toHaveValue('2')
  await expect(field(page,'away20')).toHaveValue('2')
  await select(page,'all')
  await expect(field(page,'homeall0')).toHaveValue('2')
  await expect(field(page,'homeall2')).toHaveValue('25')
  await expect(field(page,'awayall2')).toHaveValue('19')
  await expect(field(page,'homeall1')).toHaveValue('—')
  await expect(field(page,'title')).toHaveValue('Наш матч')
  await page.locator('#period-refresh').click()
  await expect(page.locator('#period-status')).toContainText('сохранённые данные')
  await expect(field(page,'awayall2')).toHaveValue('19')
  expect(calls).toBe(3)
})
