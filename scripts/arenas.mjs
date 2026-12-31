import {readFile} from 'node:fs/promises'

const {population,venues}=JSON.parse(await readFile(new URL('../data/arenas.json',import.meta.url),'utf8'))
const locations=new Map()
for(const [name,{seats,games}] of Object.entries(venues)){
  if(!(seats>0&&population[name.split(',')[0]]>0))throw Error('Проверьте справочник арен · '+name)
  for(const id of games){
    if(locations.has(String(id)))throw Error('Две арены для матча '+id)
    locations.set(String(id),name)
  }
}

export function assignArena(game,cache={}){
  if(game.technical)return
  const name=locations.get(game.game)??cache[game.game]
  if(name&&venues[name]?.seats){
    game.arena={name,seats:venues[name].seats,population:population[name.split(',')[0]]}
  }
  return !!name
}

export async function collectArena(game,cache){
  if(assignArena(game,cache))return
  const response=await fetch('https://online.vhlru.ru/online/'+game.game+'.html',{
    headers:{Range:'bytes=0-100000','Accept-Encoding':'identity'},signal:AbortSignal.timeout(10000),redirect:'error'
  })
  if(!response.ok)throw Error('HTTP '+response.status)
  const name=(await response.text()).match(/class="game__location">([^<]+)</)?.[1].trim()
  if(!name||name===',')return
  cache[game.game]=name
  assignArena(game,cache)
  if(!game.arena)console.warn('Добавьте в справочник арен',name)
}
