import {readFile,writeFile,rename,mkdir,readdir} from 'node:fs/promises'
import {setTimeout as delay} from 'node:timers/promises'
import {pathToFileURL} from 'node:url'

const file='data/attendance.json'
const read=async path=>JSON.parse(await readFile(path,'utf8').catch(e=>{
  if(e.code==='ENOENT')return '{}'
  throw e
}))

export function audience(text){
  const value=text.replace(/&nbsp;|&#160;|\s/gi,'').match(/^(\d{1,5})(?:зрител[ья]|зрителей|чел\.?)?$/i)
  return value?Number(value[1]):undefined
}

export const readAttendance=()=>read(file)
export function applyAttendance(season,counts){
  for(const game of [...season.matches,...(season.playoffs?.matches??[])]){
    if(game.technical||!game.game)continue
    const n=counts[game.game]
    if(Number.isInteger(n)&&n>=0)game.attendance=n
  }
}

async function fromArena(game,id){
  // The spectator count is in the scoreboard above the event feed.
  const r=await fetch('https://online.vhlru.ru/online/'+game+'.html',{
    headers:{Range:'bytes=0-100000','Accept-Encoding':'identity'},
    signal:AbortSignal.timeout(12000),redirect:'error'
  })
  if(!r.ok)throw Error(String(r.status))
  const html=await r.text()
  const label=html.match(/class="game__audience">([^<]*)</)?.[1]
  const count=audience(label??'')
  if(count!==undefined)return count
  // In older seasons even a recorded zero is sometimes only in the official protocol.
  const report=await fetch('https://vhlru.ru/report/'+id+'/?idgame='+game,{
    signal:AbortSignal.timeout(15000),redirect:'error'
  })
  if(!report.ok)throw Error(String(report.status))
  return audience((await report.text()).match(/class="match-card__spectators-count">([^<]*)</)?.[1]??'')
}

async function backfill(){
  await mkdir('tmp',{recursive:true})
  const cache='tmp/attendance.json'
  const counts={...await read(cache),...await read(file)}
  const seasons=(await read('data/league.json')).seasons
  for(const name of await readdir('data/archive'))if(/^\d+\.json$/.test(name))seasons.push(await read('data/archive/'+name))
  const queue=[]
  for(const s of seasons.sort((a,b)=>b.label.localeCompare(a.label))){
    const po=s.playoffs??await read('data/playoffs/'+s.id+'.json')
    for(const m of [...(po.matches??[]),...s.matches]){
      if(!m.technical&&/^\d+$/.test(m.game)&&counts[m.game]===undefined)queue.push([m.game,m.round?po.id:s.id])
    }
  }
  let done=0,empty=0,errors=0,stopped=false,saving=Promise.resolve()
  const save=()=>saving=saving.then(async()=>{
    await writeFile(cache+'.tmp',JSON.stringify(counts))
    await rename(cache+'.tmp',cache)
  })
  const total=queue.length
  console.log('Матчей к проверке',total)
  async function worker(){
    while(queue.length&&!stopped){
      const [game,id]=queue.shift()
      try{
        const value=await fromArena(game,id)
        if(value!==undefined)counts[game]=value
        else empty++
      }catch(e){
        if(++errors<=5)console.warn(game,e.message)
        if(['429','403'].includes(e.message)||errors>=30)stopped=true
      }
      done++
      if(done%200===0||done===30){
        await save()
        console.log(new Date().toISOString(),done,'из',total,'нет данных',empty,'ошибок',errors)
        if(done===30&&empty>25)stopped=true
      }
      await delay(165)
    }
  }
  await Promise.all(Array.from({length:5},worker))
  await save()
  console.log('Итого',Object.keys(counts).length,'нет данных',empty,'ошибок',errors)
  if(stopped)throw Error('Сбор приостановлен. Прогресс сохранён в '+cache)
  await writeFile(file,JSON.stringify(counts)+'\n')
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)await backfill()
