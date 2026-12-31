import {test,expect} from '@playwright/test'
import {readFile} from 'node:fs/promises'
const {seasons}=JSON.parse(await readFile('dist/league.json','utf8'))
const game=key=>new URL('../dist/index.html#club/'+key,import.meta.url).href
test.beforeEach(async({page})=>page.route('https://**',r=>r.abort()))

test('Из календаря открывается разбор, отрезок меняет и цифры, и ход матча',async({page})=>{
  const path='1430/15540/games'
  await page.goto(game(path))
  await expect(page.locator('#matches .review-link').first()).toBeVisible()
  await expect(page.locator('[data-view=cards],a[href^="#cards"]')).toHaveCount(0)
  await page.locator('#matches .review-link[href$="/904534"]').click()
  await expect(page).toHaveURL(game(path+'/904534'))
  await expect(page.locator('.match-team strong')).toHaveText(['Югра','ХК Норильск'])
  await expect(page.locator('.review-score>b')).toHaveText('6:2')
  await expect(page.locator('#review-parts b')).toHaveText(['6:2','1:1','1:1','4:0'])
  await expect(page.locator('#club-title a[target]')).toHaveAttribute('href',/report\/1430\/\?idgame=904534$/)
  await expect(page.locator('.goal-event')).toHaveCount(8)
  await expect(page.locator('.review-leaders .leader-line').first()).toContainText('Попов Артём')
  await expect(page.locator('.goal-event').first()).toContainText('03:28')
  await expect(page.locator('.goal-event').first()).toContainText('Шалагин Михаил')
  await expect(page.locator('.goal-event').first()).toContainText('Авраменко Илья')
  await expect(page.locator('a[href^="#cards"]')).toHaveCount(0)
  const shots=page.locator('.review-stats .match-stat').filter({hasText:'Броски в створ'})
  await expect(shots.locator('b')).toHaveText(['35','35'])
  await expect(shots.locator('i')).toHaveAttribute('style','width:50%')
  await page.locator('[data-part="3"]').click()
  await expect(shots.locator('b')).toHaveText(['10','16'])
  await expect(page.locator('.goal-event>b')).toHaveText(['3:2','4:2','5:2','6:2'])
  await expect(page.locator('.goal-event').nth(2)).toContainText('В меньшинстве')
  await expect(page.locator('.review-stats .split-stat').first().locator('b')).toHaveText(['4','0'])
  await expect(page.locator('.past-game[href$="/904534"]')).toHaveCount(0)
  const s=seasons.find(s=>s.id==='1430')
  const before=s.matches.slice(s.matches.findIndex(m=>m.game==='904534')+1).filter(g=>g.day!=='29 декабря')
  const totals=['Югра','ХК Норильск'].map(n=>String(before.filter(g=>g.home===n||g.away===n).length))
  await expect(page.locator('.review-before .split-stat').filter({hasText:'Сыграно матчей'}).locator('b')).toHaveText(totals)
  await page.locator('#theme').click()
  for(const width of [320,390,760,761,960,1280]){
    await page.setViewportSize({width,height:800})
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(width)
  }
  await page.locator('.back').click()
  await expect(page).toHaveURL(game(path))
})

test('Овертайм, серия буллитов и финал плей-офф',async({page})=>{
  await page.goto(game('1430/15511/games/904532'))
  await expect(page.locator('#review-parts b')).toHaveText(['3:2','1:0','1:1','0:1','0:0'])
  await expect(page.locator('.goal-event').last()).toContainText('Дарьин Александр')
  await expect(page.locator('.review-stats .match-stat').first().locator('b')).toHaveText(['2','2'])
  await page.locator('[data-part=ot]').click()
  await expect(page.locator('.goal-timeline')).toContainText('Без голов')
  await expect(page.locator('.goal-event')).toHaveCount(0)
  await page.goto(game('1430/15531/games/904513'))
  await expect(page.locator('.review-score>b')).toHaveText('2:3')
  await page.locator('[data-part=ot]').click()
  await expect(page.locator('.goal-event time')).toHaveText('63:26')
  await expect(page.locator('.goal-event>b')).toHaveText('2:3')
  await page.goto(game('1374/15035/games/901974'))
  await expect(page.locator('#club-title')).toContainText('Плей-офф · Финал')
  await expect(page.locator('#source')).toHaveAttribute('href',/report\/1375\/\?idgame=901974$/)
  await expect(page.locator('.goal-event')).toHaveCount(4)
  await expect(page.locator('.review-stats .match-stat').nth(1).locator('b')).toHaveText(['55','48'])
  await expect(page.locator('.review-before')).not.toContainText('Очки')
})

test('Без трансляции остаются голы протокола, данные с неверным счётом не попадают в разбор',async({page})=>{
  await page.addInitScript(()=>{window.fetch=async()=>{throw new TypeError('Offline')}})
  await page.goto(game('1430/15540/games/904475'))
  await expect(page.locator('.review-message')).toContainText('недоступна')
  await expect(page.locator('.goal-event')).toHaveCount(7)
  await expect(page.locator('.review-stats .match-stat').nth(1).locator('b')).toHaveText(['—','—'])
  await expect(page.locator('.review')).not.toContainText(/NaN|undefined|Infinity/)
  const parsed=await page.evaluate(()=>{
    const event={time:'05:15',score:'0-1',kind:'БОЛ',players:['15. Игрок']}
    return [parseScoring([event],[0,1],''),parseScoring([event],[2,1],'')??null]
  })
  expect(parsed).toEqual([{scoring:[{goal:[-1,315,'pp'],players:['Игрок']}],shootout:undefined},null])
})
