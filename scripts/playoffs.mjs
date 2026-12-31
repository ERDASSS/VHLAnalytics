import {load} from 'cheerio'
import {gunzipSync,gzipSync} from 'node:zlib'
import {readFile,writeFile,mkdir} from 'node:fs/promises'
import {setTimeout as delay} from 'node:timers/promises'
import assert from 'node:assert/strict'
import {players} from './club-data.mjs'

const aliases={'Металлург Нк':'Металлург','Химик Вс':'Химик','Нефтяник Ал':'Нефтяник','Сокол Кр':'Сокол',
  'Буран Вр':'Буран','Звезда М':'Звезда','Звезда Ч':'Звезда','Спутник НТ':'Спутник','Динамо Бш':'Динамо Бшх',
  'Локомотив-ВХЛ':'Локомотив','Кристалл С':'Кристалл'}
const clean=s=>s.replace(/\s+/g,' ').trim()
export function playoffCalendar($,id,season){
  const teams=new Map()
  for(const opt of $('option')){
    const code=$(opt).val()?.match(/^\/calendar\/\d+\/0\/(\d+)\/$/)?.[1]
    if(code)teams.set(clean($(opt).text()),code)
  }
  const matches=[],upcoming=[],ids=new Set()
  for(const node of $('.calendar-page__match')){
    const field=key=>clean($(node).find('.calendar-page__match-'+key).text())
    const day=clean($(node).closest('.calendar-page__day').find('.calendar-page__day-date').text()).toLowerCase()
    const [home,away]=$(node).find('.calendar-page__match-team-name').toArray().map(el=>{
      const name=clean($(el).text())
      return teams.has(name)?name:aliases[name]
    })
    for(const name of [home,away])assert(teams.has(name)&&season.teams.some(t=>t.name===name),id+' '+name)
    const link=$(node).find('.calendar-page__match-detail-link').attr('href')
    const game=link?.match(/(?:idgame=|online\/)(\d+)/)?.[1]
    if($(node).closest('.calendar-page__group--code-future').length){
      upcoming.push({day,home,away,game,time:field('date-time')})
      continue
    }
    const score=field('score_total').match(/^(\d+)\s*:\s*(\d+)$/)
    if(!score||score[1]===score[2])continue
    assert(game&&!ids.has(game),id+' '+game)
    ids.add(game)
    matches.push({day,home,away,game,a:+score[1],b:+score[2],extra:field('score_type')})
  }
  // Each pair meets in one series. Count rounds per participant, irrespective of conference or reseeding.
  const rounds=new Map(),series=new Map()
  for(const g of [...matches].reverse().concat(upcoming)){
    const key=[g.home,g.away].sort().join('|')
    if(!series.has(key)){
      const round=(rounds.get(g.home)??0)+1
      assert.equal(round,(rounds.get(g.away)??0)+1,key)
      for(const name of [g.home,g.away])rounds.set(name,round)
      series.set(key,{round,wins:new Map()})
    }
    const row=series.get(key)
    g.round=row.round
    if('a' in g){
      const name=g.a>g.b?g.home:g.away
      row.wins.set(name,(row.wins.get(name)??0)+1)
    }
  }
  const final=[...series.values()].find(s=>s.round===4)
  const champion=final&&[...final.wins].find(([,w])=>w===4)?.[0]
  return {id,matches,upcoming,champion,teams:[...teams].filter(([name])=>rounds.has(name)).map(([name,code])=>({name,code}))}
}

export async function collectPlayoffs(get,id,s){
  const stage=playoffCalendar(await get('/calendar/'+id+'/0/'),id,s)
  for(const t of stage.teams){
    t.players=[]
    if(!stage.matches.some(g=>g.home===t.name||g.away===t.name))continue
    const page=await get('/stats/players/'+id+'/all/'+t.code+'/')
    t.players=[...players(page,t.name).values()]
  }
  return stage
}

export function playoffId($,label){
  for(const el of $('option')){
    if(clean($(el).text())===label.slice(2)+' | Плей-офф')return $(el).val().match(/^\/(?:stats\/teams|calendar)\/(\d+)\/$/)?.[1]
  }
}

async function archive(){
  await mkdir('tmp/raw',{recursive:true})
  await mkdir('data/playoffs',{recursive:true})
  const get=async path=>{
    const file='tmp/raw/'+path.replaceAll('/','-')+'.gz'
    try{return load(gunzipSync(await readFile(file)))}catch(e){if(e.code!=='ENOENT')throw e}
    await delay(350)
    const r=await fetch('https://vhlru.ru'+path,{signal:AbortSignal.timeout(30000),redirect:'error'})
    if(!r.ok)throw Error(path+' HTTP '+r.status)
    const body=await r.text()
    await writeFile(file,gzipSync(body))
    return load(body)
  }
  const $=await get('/calendar/1375/0/')
  const {seasons}=JSON.parse(await readFile('data/league.json'))
  for(const el of $('option')){
    const id=$(el).val().match(/^\/calendar\/(\d+)\/$/)?.[1]
    if(!id||!clean($(el).text()).endsWith('| Регулярный чемпионат'))continue
    const label='20'+clean($(el).text()).slice(0,5),po=playoffId($,label)
    if(!po||Number(label.slice(0,4))>2025)continue
    const s=seasons.find(s=>s.id===id)??JSON.parse(await readFile('data/archive/'+id+'.json'))
    const stage=await collectPlayoffs(get,po,s)
    assert.equal(stage.teams.length,16)
    assert.equal(!!stage.champion,s.label!=='2019/20')
    assert(!stage.upcoming.length)
    console.log(id,po,s.label,stage.matches.length,stage.champion)
    await writeFile('data/playoffs/'+id+'.json',JSON.stringify(stage))
  }
}
if(process.argv.includes('--archive-playoffs'))await archive()
