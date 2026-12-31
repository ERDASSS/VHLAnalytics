import {readFile,writeFile} from 'node:fs/promises'
import {compileFunction} from 'node:vm'
import {load} from 'cheerio'
import {setTimeout as delay} from 'node:timers/promises'

// Bundle recent games for offline previews and the scheduled PNG export.
// The editor can also request any game directly from the public online feed.
export async function attachPeriods(season,refresh=true){
  const file='data/periods.json'
  const saved=JSON.parse(await readFile(file,'utf8').catch(e=>{
    if(e.code==='ENOENT')return '{}'
    throw e
  }))
  const games=[...(season.playoffs?.matches??[]),...season.matches].filter(m=>m.game&&!m.technical)
  for(const m of games){
    const report=saved[m.game]
    if(report?.home===m.home&&report.away===m.away&&report.data.score?.join(':')===m.a+':'+m.b)
      m.periods=report.data
  }
  const save=process.argv.includes('--save-periods')
  if(!save&&(!refresh||process.env.VHL_PERIODS!=='1'))return
  const source=await readFile('out-tsc/period-feed.js','utf8')
  const parse=compileFunction(source+'\nreturn parsePeriodFeed')()
  const latest=new Set(season.teams.map(t=>games.find(m=>m.home===t.name||m.away===t.name)))
  if(save)for(const m of games)if(saved[m.game]||m.round===4)latest.add(m)
  let failures=0,added=0
  for(const m of latest){
    if(!m||(m.periods&&!save)||!/^\d+$/.test(m.game))continue
    try{
      const response=await fetch('https://online.vhlru.ru/online/'+m.game+'.html',{signal:AbortSignal.timeout(9000),redirect:'error'})
      if(!response.ok){
        if([403,429].includes(response.status))break
        throw Error('HTTP '+response.status)
      }
      const $=load(await response.text())
      const texts=selector=>$(selector).toArray().map(node=>$(node).text())
      const tables=$('.game-stats-teams__table').toArray().map(table=>({
        tab:$(table).closest('[data-tab]').attr('data-tab')||'',
        cells:$(table).find('tr').toArray().map(row=>$(row).children().toArray().map(c=>$(c).text().trim()))
      }))
      const scoring=$('.game-event-item--go').toArray().map(item=>{
        const text=css=>$(item).find(css).first().text().trim()
        return {time:text('time'),score:text('.game-event-item__score-re__num'),kind:text('.game-event-item__score-status'),
          players:$(item).find('.game-event-item__right a').toArray().map(a=>$(a).text().trim())}
      })
      const data=parse(m,{scoring,teams:texts('.game__team-name'),score:$('.game__score').first().text(),
        status:$('.game__status').first().text(),events:texts('.game-event-item__right p'),tables})
      if(!data?.final||!data.score)throw Error('нет итоговой сводки')
      m.periods=data
      saved[m.game]={home:m.home,away:m.away,data}
      added++
    }catch(error){
      console.warn('Периоды',m.game,error.message)
      if(++failures>=4)break
    }
    await delay(350)
  }
  if(save&&added)await writeFile(file,JSON.stringify(saved,null,0)+'\n')
  console.log('Матчей со статистикой по периодам:',games.filter(m=>m.periods).length)
}
