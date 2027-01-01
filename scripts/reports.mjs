import {audience,readAttendance,applyAttendance} from './attendance.mjs'
import {collectGoalVideos,savedVideos} from './goal-video.mjs'
import {assignArena,collectArena} from './arenas.mjs'
import { load } from 'cheerio'
import { readFile,writeFile,rename,mkdir } from 'node:fs/promises'
import { setTimeout as delay } from 'node:timers/promises'

// The sign of the period identifies the scoring side (+ home, − away).
// A shootout decider belongs to the final score only.
export function validGoals(match,goals) {
  if(!Array.isArray(goals)||match.a===match.b||!['','Б','ОТ'].includes(match.extra)) return false
  let a=0,b=0,time=0,period=1
  for(const entry of goals) {
    if(!Array.isArray(entry)||entry.length!==3) return false
    const [side,seconds,kind]=entry
    const p=Math.abs(side)
    if(!Number.isInteger(side)||p<period||p>4||!Number.isInteger(seconds)||seconds<time||
      seconds<(p-1)*1200||seconds>Math.min(p*1200,3900)||!['eq','pp','sh','ps','other'].includes(kind)) return false
    if(p===4 && (match.extra!=='ОТ'||a!==b)) return false
    if(side>0) a++
    else b++
    time=seconds
    period=p
  }
  if(match.extra==='Б') {
    if(a!==b) return false
    if(match.a>match.b) a++
    else b++
  }
  return (period===4)===(match.extra==='ОТ') && a===match.a && b===match.b
}

export function parseReport(html,m) {
  const $=load(html)
  const count=audience($('.match-card__spectators-count').first().text())
  if(count!==undefined)m.attendance=count
  // The visible protocol date has the actual time. Its datetime attribute
  // can contain a placeholder from a different season.
  const start=$('.match-card__date').first().text().trim().match(/\b([01]\d|2[0-3]):[0-5]\d$/)?.[0]
  if(start) m.time=start
  const periods=$('.match-card__period-score').toArray().map(n=>$(n).text().trim())
  if(periods.length!==(m.extra==='Б'?5:m.extra==='ОТ'?4:3)) return
  const rows=$('table').filter((_,n)=>$(n).find('th').eq(4).text().trim()==='Сост').find('tbody tr')
  const goals=[],scores=periods.map(()=>[0,0])
  let a=0,b=0
  for(const row of rows) {
    const [,label,time,score,kind]=$(row).find('td').slice(0,5).toArray().map(n=>$(n).text().trim())
    if(label==='РБ') continue
    const p=label==='ОТ'?4:Number(label)
    const home=score===`${a+1}:${b}`
    if(!scores[p-1]||(!home&&score!==`${a}:${b+1}`)||!/^\d{1,2}:[0-5]\d$/.test(time)) return
    const [min,sec]=time.split(':').map(Number)
    const type={'рав.':'eq','бол.':'pp','мен.':'sh','бул.':'ps'}[kind]??'other'
    goals.push([home?p:-p,min*60+sec,type])
    scores[p-1][home?0:1]++
    if(home) a++
    else b++
  }
  if(m.extra==='Б') scores[4][m.a>m.b?0:1]++
  if(scores.some((pair,i)=>pair.join(':')!==periods[i])) return
  if(validGoals(m,goals)) return goals
}

const file='data/reports.json'
const defaultCache='tmp/reports.json'
const read=async path=>JSON.parse(await readFile(path,'utf8').catch(e=>{
  if(e.code==='ENOENT') return '{}'
  throw e
}))

export async function attachReports(seasons) {
  const saved=await read(file)
  const recent=await read(defaultCache)
  for(const s of seasons) for(const m of s.matches) {
    const goals=validGoals(m,saved[m.game])?saved[m.game]:recent[m.game]
    if(validGoals(m,goals)) m.goals=goals
  }
}

export async function videoIndex(){
  const recent=await read(defaultCache)
  return {...recent.videos,...savedVideos}
}

export async function collectReports(seasons,backfill=false,archiveCache,videoKeys) {
  await mkdir('tmp',{recursive:true})
  const cache=archiveCache??defaultCache
  const saved=archiveCache?{}:await read(file)
  const recent=await read(cache)
  const queue=[]
  const counts=archiveCache?{}:{...await readAttendance(),...recent.attendance}
  for(const s of seasons){
    applyAttendance(s,counts)
    for(const m of [...(s.playoffs?.matches??[]),...s.matches]){
      if(!m.game||m.technical)continue
      if(recent.starts?.[m.game])m.time=recent.starts[m.game]
      const needArena=!archiveCache&&s===seasons[0]&&!assignArena(m,recent.arenas)
      const needCount=!archiveCache&&s===seasons[0]&&m.attendance==null
      const needGoals=!m.round&&![m.goals,saved[m.game],recent[m.game]].some(goals=>validGoals(m,goals))
      if(needCount||needGoals||needArena)queue.push([m.round?s.playoffs.id:s.id,m,needGoals,needCount,needArena])
    }
  }
  // Keep the scheduled standings refresh usable even if a cache is lost.
  if(!backfill) queue.length=Math.min(120,queue.length)
  const total=queue.length
  let done=0,failed=0
  const save=async()=>{
    await writeFile(cache+'.tmp',JSON.stringify(recent))
    await rename(cache+'.tmp',cache)
  }
  console.log('Протоколов к загрузке:',total)
  async function worker() {
    while(queue.length) {
      const [id,m,needGoals,needCount,needArena]=queue.shift()
      if(needArena)try{await collectArena(m,recent.arenas??={})}
      catch(e){console.warn('Арена',m.game,e.message)}
      try {
        if(needCount||needGoals){
          const response=await fetch(`https://vhlru.ru/report/${id}/?idgame=${m.game}`,{signal:AbortSignal.timeout(15000),redirect:'error'})
          if(!response.ok) {
            if(response.status===429||response.status===403) queue.length=0
            throw Error('HTTP '+response.status)
          }
          const goals=parseReport(await response.text(),m)
          if(m.attendance!=null&&!archiveCache)(recent.attendance??={})[m.game]=m.attendance
          if(m.time) (recent.starts??={})[m.game]=m.time
          if(needGoals){
            if(!goals) throw Error('неполный протокол')
            recent[m.game]=goals
          }
        }
      } catch(e) {
        console.warn(m.game,e.message)
        if(++failed>=15) queue.length=0
      }
      if(++done%50===0) {
        console.log('Проверено',done,'из',total)
        await save()
      }
      await delay(800)
    }
  }
  await Promise.all(Array.from({length:3},worker))
  const videoChanged=!archiveCache&&await collectGoalVideos(seasons[0],videoKeys,recent)
  if(done||videoChanged) await save()
  if(archiveCache){
    for(const s of seasons) for(const m of s.matches){
      if(validGoals(m,recent[m.game])) m.goals=recent[m.game]
    }
  }else if(backfill) {
    const snapshot={}
    for(const s of seasons) for(const m of s.matches) {
      const goals=validGoals(m,saved[m.game])?saved[m.game]:recent[m.game]
      if(validGoals(m,goals)) snapshot[m.game]=goals
    }
    await writeFile(file,JSON.stringify(snapshot))
  }
  console.log('Получено',done-failed,'из',total)
}
