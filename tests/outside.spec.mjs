import {test,expect} from '@playwright/test'
import {readFile} from 'node:fs/promises'
import {parseFriendship} from '../scripts/friendship.mjs'

const {seasons}=JSON.parse(await readFile('dist/league.json','utf8'))
const s=seasons.find(y=>y.id==='1430')
const yugra=s?.teams.find(t=>t.name==='Югра')
const url=hash=>new URL('../dist/index.html#'+hash,import.meta.url).href
const ready=async page=>{
  await expect(page.locator('#card-save')).toBeEnabled()
  await expect(page.locator('#card-alert')).toBeEmpty()
}
async function toggle(page,enabled){
  await page.locator('#settings').click()
  await page.getByRole('switch',{name:'Матчи вне ВХЛ'}).setChecked(enabled)
  await page.keyboard.press('Escape')
}

test('Вне ВХЛ — фильтры, оба календаря и переход к афише без изменения официальных результатов',async({page})=>{
  test.skip(!yugra,'Другой сезон')
  await page.goto(url('calendar/1430/2026-09-10'))
  await expect(page.locator('.league-calendar')).toBeVisible()
  await expect(page.locator('#lc-stage option[value=outside]')).toHaveCount(0)
  const snapshot=()=>page.evaluate(()=>JSON.stringify([season.matches,season.upcoming,season.teams.map(t=>t.all)]))
  const before=await snapshot()
  await toggle(page,true)
  await page.locator('#lc-stage').selectOption('outside')
  await page.locator('#lc-month').selectOption('2026-07')
  await expect(page.locator('.lc-game[data-outside]').first()).toContainText('Неман')
  await page.locator('#lc-list-view').click()
  await page.reload()
  await expect(page.locator('#lc-stage')).toHaveValue('outside')
  await expect(page.locator('.lc-group')).toHaveCount(2)
  await page.locator('.lc-game[data-outside]').first().click()
  await expect(page.locator('.outside-info')).toContainText('1:2')
  await page.locator('.outside-info .map-jump').first().click()
  await ready(page)
  await expect(page.locator('[data-key=away]')).toHaveValue('Неман')
  await expect(page.locator('[data-emblem=away] img')).toHaveAttribute('src',/other-clubs\/by-/)
  await page.goto(url('club/1430/'+yugra.code+'/games/month/2026-08'))
  await page.locator('#game-stage').selectOption('outside')
  await expect(page.locator('[data-month="2026-08"] [data-outside]')).toHaveCount(3)
  await page.locator('#game-month').selectOption('2027-01')
  await page.locator('[data-day="2027-01-09"] [data-outside]').click()
  await expect(page.locator('.outside-info')).toContainText('Кубок Дружбы')
  await expect(page.locator('.outside-info a[href*="/poster/"]')).toHaveAttribute('href',new RegExp('/'+yugra.code+'/poster/'))
  await page.keyboard.press('Escape')
  expect(await snapshot()).toBe(before)
  await toggle(page,false)
  await expect(page.locator('[data-outside]')).toHaveCount(0)
  await page.reload()
  await expect(page.locator('.game-calendar')).toBeVisible()
  await expect(page.locator('[data-outside]')).toHaveCount(0)
})

test('Прямая ссылка на скрытые игры не подставляет другое событие',async({page})=>{
  test.skip(!yugra,'Другой сезон')
  await page.goto(url('cards/1430/'+yugra.code+'/results/2026-07-27-ext/aurora/league'))
  await expect(page.locator('#enable-outside')).toBeVisible()
  await expect(page.locator('#card-save')).toHaveCount(0)
  await page.locator('#enable-outside').click()
  await ready(page)
  await expect(page.locator('#card-event')).toHaveValue('2026-07-27-ext')
  await expect(page.locator('.studio')).toHaveAttribute('data-channel','league')
  await page.reload()
  await ready(page)
  await toggle(page,false)
  await expect(page.locator('#enable-outside')).toBeVisible()
  await page.getByText('Выбрать другое событие').click()
  await ready(page)
  await expect(page.locator('#card-event')).not.toHaveValue(/-ext$/)
})

test('У всех соперников есть эмблемы, внешние игры не попадают в периоды, посещаемость и рейтинг',async({page})=>{
  await page.goto(url('cards'))
  await ready(page)
  const result=await page.evaluate(async()=>{
    const missing=[]
    const all=seasons.filter(y=>y.outside)
    for(const s of all){
      const team=s.teams.find(t=>t.name==='Югра')
      const baseline=['standings','attendance'].map(mode=>postGroups(s,mode)[0].games.length)
      showOutside=true
      const members=new Set(s.teams.map(t=>t.name))
      for(const m of outsideGames(s)){
        if(!members.has(m.home)&&!members.has(m.away))missing.push(m.home)
        for(const n of [m.home,m.away])if(!crestPath(s,n))missing.push(n)
      }
      if(cardGroups(s,team,'periods').some(g=>g.games.some(m=>m.tournament)))missing.push('periods')
      if(['standings','attendance'].some((mode,i)=>postGroups(s,mode)[0].games.length!==baseline[i]))missing.push('official')
      for(const mode of ['results','fixtures']){
        const groups=postGroups(s,mode).filter(g=>g.id.endsWith('-ext'))
        for(const group of groups){
          const d=postDefaults(s,team,mode,group,0)
          if(d.words.subtitle==='Регулярный чемпионат')missing.push(group.id)
          if(group.games.some(g=>!g.tournament))missing.push('mixed')
        }
      }
      showOutside=false
    }
    await prepareCardArt()
    for(const {name} of window.otherClubs){
      const image=await cardPicture(crestPath(seasons[0],name))
      if(!image.naturalWidth)missing.push(name)
    }
    return {missing,total:window.otherClubs.length}
  })
  expect(result.missing).toEqual([])
  expect(result.total).toBeGreaterThanOrEqual(70)
})

test('Выбор эмблемы без включения доп. игр, поиск, сохранение, отмена и экспорт',async({page})=>{
  test.skip(!yugra,'Другой сезон')
  await page.goto(url('cards/1430/'+yugra.code+'/poster'))
  await ready(page)
  const away=page.locator('[data-emblem=away]')
  const name=page.locator('[data-key=away]')
  const original=await name.inputValue()
  await away.click()
  await page.locator('#crest-search').fill('мамонты')
  await page.locator('[data-name="Мамонты Югры"]').click()
  await ready(page)
  await expect(name).toHaveValue('Мамонты Югры')
  await page.locator('[data-action=undo]').click()
  await expect(name).toHaveValue(original)
  await away.click()
  await page.locator('#crest-league').selectOption({label:'КХЛ'})
  await page.locator('#crest-rename').uncheck()
  await page.locator('[data-name="Ак Барс"]').click()
  await ready(page)
  await page.reload()
  await ready(page)
  await expect(name).toHaveValue(original)
  await expect(away).toContainText('Ак Барс')
  const download=page.waitForEvent('download')
  await page.locator('#card-save').click()
  const file=await download
  const png=await readFile(await file.path())
  expect(png.readUInt32BE(16)).toBe(1600)
  expect('data:image/png;base64,'+png.toString('base64')===await page.locator('#card-canvas').evaluate(c=>c.toDataURL())).toBe(true)
})

test('Югра — квадратная таблица в две колонки и две выгрузки без потерянных клубов',async({page})=>{
  for(const s of seasons){
    const t=s.teams.find(t=>t.name==='Югра')
    await page.goto(url('cards/'+s.id+'/'+t.code+'/standings/all/ice/yugra'))
    await ready(page)
    const canvas=page.locator('#card-canvas')
    const range=page.locator('#post-range')
    await expect(range.locator('option:checked')).toHaveText('Все клубы · две колонки')
    await expect(canvas).toHaveAttribute('width','1600')
    await expect(canvas).toHaveAttribute('height','1600')
    const {width}=await canvas.boundingBox()
    const order=s.teams.slice().sort((a,b)=>a.all.rank-b.all.rank)
    for(const [rank,x,y] of [[16,362,720],[17,748,169],[order.length,748,169+(order.length-17)*36.69]]){
      await canvas.click({position:{x:x*width/800,y:y*width/800}})
      await expect(page.locator('[data-key="r'+order[rank-1].code+'c5"]')).toBeFocused()
    }
    await range.selectOption('detail')
    await ready(page)
    expect(Number(await canvas.getAttribute('height'))).toBeGreaterThan(1600)
    await range.selectOption('full')
    await ready(page)
    await expect(canvas).toHaveAttribute('height','1600')
    const caption=page.locator('.post-caption textarea')
    await expect(caption).toHaveValue(/Зона плей-офф\n1\.[\s\S]*Вне зоны плей-офф\n17\./)
    const rows=()=>page.locator('[id^="edit-row-"]').evaluateAll(items=>items.map(r=>r.id))
    const all=await rows()
    await page.locator('#post-range').selectOption('zone')
    await ready(page)
    const first=await rows()
    expect(first).toHaveLength(16)
    await expect(caption).not.toHaveValue(/Вне зоны/)
    await page.locator('#post-range').selectOption('outside')
    await ready(page)
    await expect(caption).toHaveValue(/Вне зоны плей-офф\n17\./)
    expect(first.concat(await rows())).toEqual(all)
    await page.goto(url('cards/'+s.id+'/'+t.code+'/attendance/season/aurora/yugra'))
    await expect(page.locator('[data-key=title]')).toHaveValue('Посещаемость')
    await ready(page)
    if((await rows()).length>16){
      await expect(range.locator('option:checked')).toHaveText('Все клубы · две колонки')
      await expect(canvas).toHaveAttribute('height','1600')
    }
  }
})

test('Кубок Дружбы — участники ВХЛ получают прогноз только по лиге, гостям не приписывается рейтинг',async({page})=>{
  test.skip(!yugra,'Другой сезон')
  await page.goto(url('cards/1430/'+yugra.code+'/poster'))
  await ready(page)
  const result=await page.evaluate(()=>{
    showOutside=true
    const design=(home,away,day)=>{
      const t=season.teams.find(t=>t.name===home)
      const g=cardGroups(season,t,'stats').find(g=>g.games[0].tournament&&g.games[0].away===away&&g.games[0].day===day)
      return cardDefaults(season,t,'stats',g,0)
    }
    const cup=design('Химик','Югра','09 января')
    const friendly=design('ХК Калуга','Неман','27 июля')
    const rank=season.teams.find(t=>t.name==='Югра').all.games
    return {games:+cup.words.away1,rank,odds:cup.chance,guest:friendly.words.away0,guestOdds:friendly.chance}
  })
  expect(result.games).toBeLessThanOrEqual(result.rank)
  expect(result.odds).toBeGreaterThan(0)
  expect(result.odds).toBeLessThan(100)
  expect(result.guest).toBe('—')
  expect(result.guestOdds).toBeNull()
})

test('Кубок Дружбы — не подставляем неизвестные пары и различаем результат и время',()=>{
  const row=(day,home,away,score)=>'<div class="hk_games-list__row"><span class="hk_games-list__row-day">'+day+' января, сб</span>'+
    [home,away].filter(Boolean).map(t=>'<span class="hk_games-list__row-team-name">'+t+'</span>').join('')+
    '<span class="hk_games-list__row-score-value">'+score+'</span></div>'
  const semi=row(9,'Металлург','Юность','12:30')+row(9,'Химик','Югра','17:00')
  const first=parseFriendship(semi+row(10,'Матч за 3-е место','','12:30')+row(10,'Финал','','17:00'))
  expect(first).toHaveLength(1)
  expect(first[0]).toMatchObject({home:'Химик',away:'Югра',time:'17:00'})
  expect(first[0]).not.toHaveProperty('a')
  const updated=parseFriendship(row(9,'Химик','Югра','1:2, ОТ')+row(10,'Юность','Химик','12:30')+
    row(10,'Металлург','Югра','17:00'),first)
  expect(updated[0]).toMatchObject({time:'17:00',a:1,b:2,extra:'ОТ'})
  expect(updated[2]).toMatchObject({home:'Металлург Жлобин',tournament:'Кубок Дружбы · Финал'})
  const highScore=row(9,'Химик','Югра','1:10')
  const partial=parseFriendship(highScore+row(10,'Юность','Югра','17:00'),first)
  expect(partial[0]).toMatchObject({time:'17:00',a:1,b:10})
  expect(partial[1].tournament).toBe('Кубок Дружбы · Финал')
  const final=row(10,'Юность','Югра','2:3')
  expect(parseFriendship(highScore+final,partial)[1]).toMatchObject({time:'17:00',a:2,b:3,tournament:'Кубок Дружбы · Финал'})
  expect(()=>parseFriendship(semi+final+final,partial)).toThrow('Повторная стадия')
})
