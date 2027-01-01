import {load} from 'cheerio'

// The host lists start times until a game is finished, then replaces them with scores.
const url='https://voshimik.ru/games/calendar/45/'
const members=new Set(['Югра','Химик'])
const guests=new Set(['Юность','Металлург Жлобин'])
export function parseFriendship(html,previous=[]){
  const $=load(html)
  const games=[]
  let medalSlot=0
  for(const node of $('.hk_games-list__row')){
    const row=$(node)
    const day=row.find('.hk_games-list__row-day').text().trim().match(/^0?(9|10) января(?:,|\s|$)/u)?.[1]
    if(!day)continue
    const position=day==='9'?0:++medalSlot
    const names=row.find('.hk_games-list__row-team-name').toArray().map(n=>$(n).text().trim())
    const [home,away]=names.map(n=>n==='Металлург'?'Металлург Жлобин':n)
    // Skip the Belarusian semifinal and unassigned medal games.
    if(!away||home===away||![home,away].some(n=>members.has(n)))continue
    if(day==='9'?!members.has(home)||!members.has(away):![home,away].some(n=>guests.has(n)))continue
    const result=row.find('.hk_games-list__row-score-value').text().trim()
    const score=result.match(/^(\d{1,2}):(\d{1,2})(?:,\s*(ОТ|Б))?$/)
    if(!score)continue
    const scheduled=/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(result)
    const old=previous.find(g=>g.home===home&&g.away===away)
    // The host may list the final before both pairs have been assigned.
    const kickoff=scheduled?result:old?.time
    const slot=day==='9'?0:kickoff==='17:00'?2:kickoff==='12:30'?1:position
    const title=['Полуфинал','За 3-е место','Финал'][slot]
    if(!title)continue
    const time=kickoff??['17:00','12:30','17:00'][slot]
    const stats=scheduled?{}:{a:+score[1],b:+score[2],extra:score[3]??''}
    const tournament=old?.tournament??'Кубок Дружбы · '+title
    if(games.some(g=>g.tournament===tournament))throw Error('Повторная стадия Кубка Дружбы')
    games.push({day:day.padStart(2,'0')+' января',time,home,away,...stats,tournament,source:url})
  }
  if(!games.some(g=>g.day==='09 января'))throw Error('Не найден полуфинал')
  return games
}
export async function friendshipGames(previous=[]){
  if(previous.length===3&&previous.every(m=>'a' in m))return previous
  try{
    const response=await fetch(url,{signal:AbortSignal.timeout(9000)})
    if(!response.ok)throw Error('HTTP '+response.status)
    const games=parseFriendship(await response.text(),previous)
    if(previous.some(old=>!games.some(g=>g.day===old.day&&g.home===old.home&&g.away===old.away&&(!('a' in old)||'a' in g))))
      throw Error('Неполное расписание')
    return games
  }catch(e){
    console.warn('Кубок Дружбы, оставлено сохранённое расписание:',e.message)
    return previous
  }
}
