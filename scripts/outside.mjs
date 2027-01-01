// Refresh the independent preseason snapshot from the league's published schedules.
import {readFile, writeFile} from 'node:fs/promises'
import {load} from 'cheerio'

const pages={
  2025:'https://www.vhlru.ru/lenta/543051/',
  2026:'https://www.vhlru.ru/lenta/604609/'
}
const aliases={
  'Шахтер':'Шахтёр Солигорск','Динамо Минск':'Динамо Мн','Динамо Молодечно':'Динамо-Молодечно',
  'МХК Рязань-ВДВ':'Рязань-ВДВ','ХК Лида':'Лида','Горняк-УГКМ':'Горняк-УГМК',
  'Динамо':'Динамо СПб'
}
const {seasons}=JSON.parse(await readFile('data/league.json','utf8'))
const clubs=JSON.parse(await readFile('data/other-clubs.json','utf8'))
const known=new Set([...clubs,...seasons.flatMap(s=>s.teams)].map(t=>t.name))
const output={}
for(const season of seasons){
  const year=season.label.slice(0,4)
  const url=pages[year]
  if(!url)continue
  const response=await fetch(url,{signal:AbortSignal.timeout(25000)})
  if(!response.ok)throw Error(url+' '+response.status)
  const $=load(await response.text())
  const article=$('.content-block')
  article.find('br').replaceWith('\n')
  article.find('p,h2,h3').append('\n')
  const rows=article.text().split('\n').map(l=>l.trim().replace(/\s+/g,' ')).filter(Boolean)
  const members=new Set(season.teams.map(t=>t.name))
  const games=[],keys=new Set()
  let day='',tournament='Товарищеский матч'
  for(const row of rows){
    const cup=row.match(/^\d+[-–]\d+ [а-я]+ — (.+?)(?:, г\. .+)?$/)
    if(cup){
      tournament=cup[1][0].toUpperCase()+cup[1].slice(1)
      day=''
      continue
    }
    const date=row.match(/^(\d{1,2}) (июля|августа|сентября) (\d{4}) года$/)
    if(date){
      if(date[3]!==year)throw Error(row)
      day=date[1].padStart(2,'0')+' '+date[2]
      continue
    }
    if(!/^\d+:/.test(row))continue
    const match=row.match(/^(\d{1,2}:\d\d) (.+?) — (.+?)(?: (?:— )?(\d+):(\d+)(?: (ОТ|Б))?)?$/)
    if(!match||!day)throw Error(row)
    const [,time,h,a,left,right,extra='']=match
    const [home,away]=[h,a].map(n=>aliases[n]??n)
    if(!members.has(home)&&!members.has(away))continue
    if(!known.has(home)||!known.has(away))throw Error('Missing crest: '+row)
    const key=[day,home,away].join('|')
    if(keys.has(key))throw Error('Duplicate: '+key)
    keys.add(key)
    const score=left===undefined?{}:{a:Number(left),b:Number(right),extra}
    games.push({day,time:time.padStart(5,'0'),home,away,...score,tournament})
  }
  if(!games.length||!games.some(g=>g.tournament!=='Товарищеский матч'))throw Error('No tournaments in '+url)
  output[season.id]={url,games}
  console.log(season.label,games.length,'games,',games.filter(g=>'a' in g).length,'results')
}
await writeFile('data/outside.json',JSON.stringify(output,null,2)+'\n')
