import {test,expect} from '@playwright/test'
import {load} from 'cheerio'
import {calendarVideos,collectGoalVideos} from '../scripts/goal-video.mjs'

const game=key=>new URL('../dist/index.html#club/'+key,import.meta.url).href
const yugra='1430/15540/games'
const review=game(yugra+'/904534')
test.beforeEach(async({page})=>page.route('https://**',r=>r.abort()))

test('Календарь связывает видео с игрой только при наличии ключа ВХЛ',()=>{
  const keys=new Map(),key='a'.repeat(32)
  calendarVideos(load(`<a class="calendar-page__match-link" data-video="42" data-hash="${key}"></a>
    <a class="calendar-page__match-link" data-video="43" data-hash=""></a>`),keys)
  expect([...keys]).toEqual([['42',key]])
})

test('Обновление находит новую запись и сохраняет только адрес меток и идентификатор',async()=>{
  const original=globalThis.fetch
  const calls=[]
  const url='https://s1.cdn.ngenix.net/translations/1/1/cuepoints'
  const source='//embedded.slevel.ru/translations/player_42/embed7'
  const key='b'.repeat(32)
  const keys=new Map([['42',key],['43',key]])
  const season={matches:[{game:'43',a:1,b:0,technical:'+'}],playoffs:{matches:[{game:'42',a:2,b:0}]}}
  const cache={}
  try{
    globalThis.fetch=async target=>{
      calls.push(target)
      if(target==='https:'+source)return new Response(JSON.stringify({cuepointsUrl:url,mode:'vod',playlist:'temporary'}))
      return Response.json({data:{src:source}})
    }
    expect(await collectGoalVideos(season,keys,cache)).toBe(true)
    expect(await collectGoalVideos(season,keys,cache)).toBe(false)
    expect(cache.videos).toEqual({42:{id:'player_42',url}})
    expect(calls).toEqual(['https://vhlru.ru/api/video/?id=42&hash='+key,'https:'+source])
  }finally{globalThis.fetch=original}
})

test('Плеер загружается по нажатию, перематывает запись и закрывается по Escape',async({page})=>{
  await page.route('https://embedded.slevel.ru/**',r=>r.fulfill({contentType:'text/html',body:`<script>
    addEventListener('message',e=>{
      if(e.data.action==='SEND_CURRENT_TIME')parent.postMessage({type:'CURRENT_PLAYER_TIME',seconds:0},'*')
      else document.body.append(e.data.action+' '+(e.data.seconds||'')+' ')
    })
    parent.postMessage({eventId:'canplay'},'*')
    </script><body></body>`}))
  await page.goto(review)
  const links=page.locator('.goal-replay'),frame=page.locator('.replay-screen iframe')
  await expect(links).toHaveCount(8)
  await expect(frame).toHaveCount(0)
  await expect(links.first()).toHaveAttribute('href',/\/embed7\?t=1215$/)
  await links.first().click()
  await expect(page.locator('#modal-title')).toHaveText('Гол · 0:1')
  await expect(page.locator('.replay-info')).toContainText('Шалагин Михаил')
  await expect(page.frameLocator('.replay-screen iframe').locator('body')).toContainText('SET_TIMER 1215 PLAY_VIDEO SET_TIMER 1215')
  await page.locator('[data-replay="3"]').click()
  await expect(page.locator('#modal-title')).toHaveText('Гол · 2:2')
  await expect(frame).toHaveAttribute('src',/\/embed7\?t=6231$/)
  await expect(page.locator('.replay-panel time')).toHaveText('1:43:51')
  await expect(page.locator('.replay-controls a')).toHaveAttribute('href',await links.nth(3).getAttribute('href'))
  await page.keyboard.press('Escape')
  await expect(frame).toHaveCount(0)
  await page.setViewportSize({width:320,height:680})
  await page.locator('[data-part="3"]').click()
  await expect(links).toHaveCount(4)
  await links.last().click()
  await expect(frame).toHaveAttribute('src',/\/embed7\?t=9455$/)
  await expect(page.locator('[data-replay]')).toHaveText(['3:2','4:2','5:2','6:2'])
  expect(await page.locator('dialog').evaluate(d=>d.scrollWidth<=d.clientWidth)).toBe(true)
  await page.goto(game(yugra))
  await expect(frame).toHaveCount(0)
})

test('Время, счёт и команда должны однозначно определить гол',async({page})=>{
  await page.goto(review)
  const cases=await page.evaluate(()=>{
    const m={a:3,b:2,extra:'Б',goalVideo:{id:'test'}}
    const cue={EventCode:'GOAL',Position:1234,ScoreHome:0,ScoreAway:1,Playtime:208000,GamePeriod:1,TeamNumber:2}
    const link=(...cues)=>{
      m.goalVideo.markers=videoMarkers(cues,m)
      return goalReplay(m,0,1,-1,208)
    }
    return [link(cue,{...cue,Playtime:320000}),link({...cue,Playtime:213000}),link({...cue,Playtime:214000}),
      link({...cue,TeamNumber:1}),link({...cue,ScoreHome:1}),link({...cue,GamePeriod:5}),link(cue,{...cue,Position:1333})]
  })
  const expected='https://embedded.slevel.ru/translations/test/embed7?t=1234'
  expect(cases).toEqual([expected,expected,'','','','',''])
})

test('Отложенные метки сохраняют выбранный период, ошибка сервиса не скрывает голы',async({page})=>{
  const url='https://s1.cdn.ngenix.net/translations/1/1/cuepoints'
  await page.goto(game(yugra))
  await page.locator('#game-month').waitFor()
  await page.evaluate(url=>{
    const game=window.leagueSnapshot.seasons.find(s=>s.id==='1430').matches.find(m=>m.game==='904534')
    game.goalVideo={id:'test',url}
  },url)
  for(const status of [503,200]){
    const pending=page.waitForEvent('request',req=>req.url()===url)
    let release
    const gate=new Promise(resolve=>release=resolve)
    await page.route(url,async route=>{
      await gate
      await route.fulfill({status,headers:{'access-control-allow-origin':'*'},json:[
        {EventCode:'GOAL',Position:1215,ScoreHome:0,ScoreAway:1,Playtime:208000,GamePeriod:1,TeamNumber:2},
        {EventCode:'GOAL',Position:9455,ScoreHome:6,ScoreAway:2,Playtime:3427000,GamePeriod:3,TeamNumber:1}
      ]})
    },{times:1})
    await page.goto(review)
    await pending
    await page.locator('[data-part="3"]').click()
    const received=page.waitForResponse(url)
    release()
    await received
    await expect(page.locator('.goal-event')).toHaveCount(4)
    await expect(page.locator('.goal-replay')).toHaveCount(status===200?1:0)
    if(status===200)await expect(page.locator('.goal-replay')).toHaveAttribute('data-score','6:2')
    await page.goto(game(yugra))
  }
})

test('Голы в овертайме и плей-офф доступны, решающий буллит без ссылки',async({page})=>{
  await page.goto(game('1430/15511/games/904532'))
  await expect(page.locator('.goal-replay')).toHaveCount(4)
  await expect(page.locator('.goal-event').last().locator('a')).toHaveCount(0)
  await page.goto(game('1430/15531/games/904513'))
  await page.locator('[data-part=ot]').click()
  await expect(page.locator('.goal-replay')).toHaveAttribute('href',/t=8963$/)
  await page.goto(game('1374/15035/games/901974'))
  await expect(page.locator('.goal-replay')).toHaveCount(4)
})
