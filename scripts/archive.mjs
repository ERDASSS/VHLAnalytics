// Build immutable historical seasons separately from the half-hourly update.
import {load} from 'cheerio'
import assert from 'node:assert/strict'
import {readFile,writeFile,mkdir} from 'node:fs/promises'
import {gzipSync,gunzipSync} from 'node:zlib'
import {setTimeout as delay} from 'node:timers/promises'
import {positions} from './positions.mjs'
import {players} from './club-data.mjs'
import {validGoals,collectReports} from './reports.mjs'

const ids=[189,208,227,250,269,311,425,492,704,872,1051,1103,1166,1230,1306]
const alias={'Динамо-Алтай Б':'Динамо-Алтай','Сокол Кр':'Сокол','Металлург Нк':'Металлург','Юнисон-Москва':'ХК Юнисон-Москва',
  'ХК Кристалл С':'Кристалл','Кристалл С':'Кристалл','Химик Вс':'Химик','Буран Вр':'Буран','Нефтяник Ал':'Нефтяник',
  'Звезда М':'Звезда','Звезда Ч':'Звезда','Спутник НТ':'Спутник','Динамо Бш':'Динамо Бшх','Звезда-ВДВ Дм':'Звезда-ВДВ',
  'Локомотив-ВХЛ':'Локомотив','Юность Мн':'Юность-Минск'}
const clean=s=>s.replace(/\s+/g,' ').trim()
async function get(path) {
  const file='tmp/raw/'+path.replaceAll('/','-')+'.gz'
  try {return load(gunzipSync(await readFile(file)))}
  catch(e){if(e.code!=='ENOENT') throw e}
  await delay(400)
  const r=await fetch('https://vhlru.ru'+path,{signal:AbortSignal.timeout(30000),redirect:'error'})
  if(!r.ok) throw Error(path+' HTTP '+r.status)
  const body=await r.text()
  await writeFile(file,gzipSync(body))
  return load(body)
}
const main=JSON.parse(await readFile('data/league.json','utf8'))
const clubs=new Map(main.seasons.flatMap(s=>s.teams.map(t=>[t.name,t])))
const cache='tmp/historical.json'
const events=JSON.parse(await readFile(cache,'utf8').catch(e=>{
  if(e.code==='ENOENT') return '{}'
  throw e
}))
async function season(id) {
  const year=2010+ids.indexOf(id)
  const winPoints=year<2018?3:2
  const label=year+'/'+String(year+1).slice(-2)
  const previous=await readFile('data/archive/'+id+'.json','utf8').catch(e=>{
    if(e.code!=='ENOENT') throw e
  })
  if(previous) for(const m of JSON.parse(previous).matches) if(m.goals)events[m.game]??=m.goals
  const teams=new Map()
  for(const [path,key] of [['standings','all'],['home','home'],['road','away'],['powerplay-gf','power']]){
    const $=await get(`/stats/teams/${id}/${path}/`)
    for(const tr of $('.table-teams tbody tr')){
      const [place,name,...rest]=$(tr).children().toArray().map(td=>clean($(td).text()))
      if(key==='all')teams.set(name,{name})
      const t=teams.get(name)
      const values=rest.map(n=>Number(n.replace(',','.')))
      assert(values.every(Number.isFinite),[id,name,path,rest].join(' '))
      if(key==='power'){
        const [games,pp,ppGoals,ppRate,ppLost,pk,pkLost,pkRate,pkGoals]=values
        assert.equal(games,t.all.games,name)
        t.power={pp,ppGoals,ppRate,ppLost,pk,pkLost,pkRate,pkGoals}
      }else{
        const [games,w,otw,sw,sl,otl,l,points,blank,clean,gf,ga,penalty,drawn]=values
        assert.equal(points,winPoints*w+2*(otw+sw)+sl+otl,name)
        t[key]={rank:+place,games,w,otw,sw,sl,otl,l,points,blank,clean,gf,ga,penalty,drawn}
      }
    }
  }
  const $=await get(`/calendar/${id}/0/`)
  for(const option of $('option')){
    const code=$(option).attr('value')?.match(/^\/calendar\/\d+\/0\/(\d+)\/$/)?.[1]
    if(code) teams.get(clean($(option).text())).code=code
  }
  const matches=[]
  for(const node of $('.calendar-page__match')){
    const field=key=>clean($(node).find('.calendar-page__match-'+key).text())
    const day=clean($(node).closest('.calendar-page__day').find('.calendar-page__day-date').text()).toLowerCase()
    const [home,away]=$(node).find('.calendar-page__match-team-name').toArray().map(el=>{
      const name=clean($(el).text())
      return id===872&&name==='Динамо Тв'?'Динамо МО':alias[name]??name
    })
    assert(teams.has(home)&&teams.has(away),home+' '+away)
    const game=$(node).find('.calendar-page__match-detail-link').attr('href')?.match(/idgame=(\d+)/)?.[1]
    const score=field('score_total').replace(/\s/g,'')
    const technical=score==='+:-'?home:score==='-:+'?away:undefined
    const [a,b]=technical?[0,0]:score.split(':').map(Number)
    const extra=technical?'':field('score_type')
    assert(technical||Number.isFinite(a+b)&&a!==b,score)
    const m={day,home,away,game,a,b,extra,technical}
    if(validGoals(m,events[game]))m.goals=events[game]
    matches.push(m)
    teams.get(home).city ||= field('city')
  }
  const rows=[...teams.values()]
  const days=positions(rows,matches,winPoints)
  for(const t of rows){
    assert(t.power&&t.code&&t.home&&t.away,t.name)
    t.logo=clubs.get(t.name)?.logo
    if(process.argv.includes('--tables')) continue
    const page=await get(`/stats/players/${id}/all/${t.code}/`)
    t.players=[...players(page,t.name).values()]
  }
  return {id:String(id),label,winPoints,teams:rows,days,matches,upcoming:[]}
}
await mkdir('data/archive',{recursive:true})
await mkdir('tmp/raw',{recursive:true})
const seasons=[]
for(const id of ids){
  try{
    const s=await season(id)
    console.log(id,s.label,s.teams.length,s.matches.length,s.matches.filter(m=>m.goals).length)
    seasons.push(s)
  }catch(e){console.error(id,e.message.slice(0,200),e.stack.split('\n').find(l=>l.includes('.mjs:')));process.exitCode=1}
}
if(!process.exitCode&&!process.argv.includes('--tables')){
  if(process.argv.includes('--reports')) await collectReports(seasons,true,cache)
  for(const s of seasons) await writeFile('data/archive/'+s.id+'.json',JSON.stringify(s))
}
