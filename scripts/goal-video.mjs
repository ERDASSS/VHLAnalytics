import {readFile} from 'node:fs/promises'
import {setTimeout as delay} from 'node:timers/promises'

export const savedVideos=JSON.parse(await readFile(new URL('../data/goal-videos.json',import.meta.url),'utf8'))

// The public calendar supplies a lookup key per match. Never include these keys in the site.
export function calendarVideos($,keys){
  for(const node of $('.calendar-page__match-link[data-video][data-hash]')){
    const id=$(node).attr('data-video'),hash=$(node).attr('data-hash')
    if(/^\d+$/.test(id)&&/^[a-f0-9]{32}$/i.test(hash))keys.set(id,hash)
  }
}

// Read only the public embed and its goal markers. Stream URLs expire and are never saved.
async function text(url){
  const r=await fetch(url,{signal:AbortSignal.timeout(12000),redirect:'error'})
  if(!r.ok)throw Error('HTTP '+r.status)
  return r.text()
}

export async function videoSource(m,hash){
  if(!/^\d+$/.test(m.game)||!/^[a-f0-9]{32}$/i.test(hash)||m.technical)return
  const result=JSON.parse(await text('https://vhlru.ru/api/video/?id='+m.game+'&hash='+hash))
  const id=result.data?.src?.match(/^(?:https:)?\/\/embedded\.slevel\.ru\/translations\/([A-Za-z0-9_=-]+)\/embed7$/)?.[1]
  if(!id)return
  const player=await text('https://embedded.slevel.ru/translations/'+id+'/embed7')
  const url=player.match(/"cuepointsUrl":\s*"(https:\/\/s\d+\.cdn\.ngenix\.net\/translations\/\d+\/\d+\/cuepoints)"/)?.[1]
  if(!url||!/"mode":\s*"vod"/.test(player))return
  return {id,url}
}

// Discover the official VOD once it becomes available, without loading the stream.
export async function collectGoalVideos(season,keys,cache){
  if(!keys?.size)return false
  const queue=[...season.playoffs?.matches??[],...season.matches].filter(m=>{
    if(!keys.has(m.game)||m.technical||savedVideos[m.game])return false
    const total=m.a+m.b-Number(m.extra==='Б')
    return total>0&&!cache.videos?.[m.game]
  }).slice(0,24)
  let changed=false,errors=0
  async function worker(){
    while(queue.length&&errors<5){
      const m=queue.shift()
      try{
        const video=await videoSource(m,keys.get(m.game))
        if(video){
          cache.videos??={}
          cache.videos[m.game]=video
          changed=true
        }
      }catch(e){
        errors++
        if(['HTTP 429','HTTP 403','HTTP 503'].includes(e.message))queue.length=0
        console.warn('Видеометки',m.game,e.message)
      }
      await delay(350)
    }
  }
  await Promise.all([worker(),worker()])
  return changed
}
