import {readFile} from 'node:fs/promises'

export async function playoffData(s){
  if(s.playoffs)return s.playoffs
  try{return JSON.parse(await readFile('data/playoffs/'+s.id+'.json','utf8'))}
  catch(e){if(e.code==='ENOENT')return {matches:[],upcoming:[]};throw e}
}
export async function combinedGames(seasons){
  const editions=await Promise.all(seasons.map(async s=>[...(await playoffData(s)).matches,...s.matches]))
  return editions.flat()
}
