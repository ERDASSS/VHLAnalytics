import { readFile, writeFile, copyFile, cp, readdir, mkdir } from 'node:fs/promises'
import { gzipSync } from 'node:zlib'
import { compileFunction } from 'node:vm'
import { readAttendance,applyAttendance } from './attendance.mjs'
import { assignArena } from './arenas.mjs'
import { attachReports,videoIndex } from './reports.mjs'
import { attachPeriods } from './periods.mjs'
const font = 'node_modules/@fontsource-variable/inter/'
const data = JSON.parse(await readFile('data/league.json', 'utf8'))
const friendship=JSON.parse(await readFile('data/friendship.json','utf8'))
const outside=JSON.parse(await readFile('data/outside.json','utf8'))
const otherClubs=JSON.parse(await readFile('data/other-clubs.json','utf8'))
const archiveLogos = JSON.parse(await readFile('data/archive-logos.json','utf8'))
// Use the original team name before any cross-season club grouping.
function withLogos(season) {
  for (const team of season.teams) {
    team.logo ??= archiveLogos[team.name]?.file
  }
  return season
}
const attendance=await readAttendance()
const videos=await videoIndex()
async function attachSeasonData(s){
  if(!s.playoffs){
    try{s.playoffs=JSON.parse(await readFile('data/playoffs/'+s.id+'.json','utf8'))}
    catch(e){if(e.code!=='ENOENT')throw e}
  }
  applyAttendance(s,attendance)
  for(const game of [...s.matches,...s.playoffs?.matches??[]]){
    assignArena(game)
    if(!game.technical&&videos[game.game])game.goalVideo=videos[game.game]
  }
}
await attachReports(data.seasons)
const portraits = JSON.parse(await readFile('data/portraits.json','utf8'))
// The browser uses classic scripts. Load the same compiled model here for every data refresh.
const model = await readFile('out-tsc/simulation.js','utf8')
const forecastSnapshot = compileFunction(model+'\nreturn forecastSnapshot', [], {filename:'simulation.js'})()
for (const season of data.seasons) {
  withLogos(season)
  const cup=season.friendship?.length?season.friendship:friendship[season.id]??[]
  const preseason=outside[season.id]
  if(preseason||cup.length)season.outside={url:preseason?.url,games:[...preseason?.games??[],...cup]}
  delete season.friendship
  await attachSeasonData(season)
  await attachPeriods(season,season===data.seasons[0])
  if (season.matches.length && season.upcoming.length) season.forecast = forecastSnapshot(season)
  if (season.id !== portraits.season) continue
  for (const team of season.teams) {
    const source = portraits.clubs[team.code]
    if (!source) continue
    team.photoSource = source.url
    for (const p of team.players) p.photo = source.images[p.id]
  }
}
await cp('data/logos', 'dist/logos', { recursive: true })
// Load the selected player's club only, including from file://. Put only
// validated image data in the bundles so exported canvases remain readable.
const faceIndex={}
const cardArt={}
const otherArt={}
await cp('data/other-clubs','dist/other-clubs',{recursive:true})
for(const {file} of otherClubs){
  const path='other-clubs/'+file
  otherArt[path]='data:image/webp;base64,'+await readFile('data/'+path,'base64')
}
Object.assign(cardArt,otherArt)
for(const name of await readdir('data/player-faces')){
  if(!/^\d+\.json$/.test(name))continue
  const {images}=JSON.parse(await readFile('data/player-faces/'+name,'utf8'))
  const code=name.split('.')[0], photos={}
  for(const [id,item] of Object.entries(images)){
    if(!/^\d+$/.test(id)||!/^data:image\/webp;base64,[A-Za-z0-9+/=]+$/.test(item.src))continue
    photos[id]=item.src
    cardArt[code+'/'+id]=item.src
    ;(faceIndex[id]??=[]).push(code)
  }
  await writeFile('dist/faces-'+code+'.js','window.clubPortraits['+JSON.stringify(code)+']='+JSON.stringify(photos))
}
// Keep the deployed scripts at the same two object keys.
await copyFile('out-tsc/index.js','dist/index.js')
// Place independent gzip blocks before the changing league data. ASCII keeps
// the byte offsets equal to string indices even for Cyrillic season data.
let pack='window.archivePack={'
const catalog=[]
for(const file of (await readdir('data/archive')).sort()){
  if(!/^\d+\.json$/.test(file)) continue
  const season=withLogos(JSON.parse(await readFile('data/archive/'+file,'utf8')))
  await attachSeasonData(season)
  const {id,label,teams}=season
  const block=gzipSync(JSON.stringify(season),{level:9}).toString('base64')
  pack+=(catalog.length?',':'')+JSON.stringify(id)+':"'
  const start=pack.length
  pack+=block+'"'
  const rosters=[...teams,...(season.playoffs?.teams??[])]
  catalog.push({id,label,start,end:start+block.length-1,clubs:teams.map(t=>t.name),ids:[...new Set(rosters.flatMap(t=>t.players.map(p=>Number(p.id))))]})
}
const clubScripts = await Promise.all(['outside','dynamics','league','preview','goal-video','review','calendar','league-calendar','attendance','opponents','forecast','schedule','seasons','players','profile','situations','archive','records','playoffs','period-feed','card-data','card-draw','card-series','card-portrait','card-publication','card-info','card-periods','card-channels','card-posts','crest-picker','cards','club'].map(file=>readFile(`out-tsc/${file}.js`,'utf8')))
// Embed the supplied vector mark so offline canvas exports stay readable.
clubScripts.unshift('window.leagueMark="data:image/svg+xml;base64,'+await readFile('logo/luchshaya-liga-mira.svg','base64')+'"')
const clubJS=[model,'window.otherClubs='+JSON.stringify(otherClubs.map(({name,league,file})=>({name,league,file}))),'window.archiveIndex='+JSON.stringify(catalog),'window.faceIndex='+JSON.stringify(faceIndex),...clubScripts].join('\n;\n')
await writeFile('dist/club.js',clubJS)
for (const name of ['style.css', 'weave.svg']) await copyFile('src/' + name, 'dist/' + name)
const clubStyles = await Promise.all(['club','league','preview','review','calendar','attendance','forecast','schedule','players','situations','archive','records','playoffs','cards'].map(file=>readFile(`src/${file}.css`,'utf8')))
for(const cup of ['petrov','russia']){
  const src=await readFile('src/'+cup+'.svg','base64')
  clubStyles.push('.cup-'+cup+'{background-image:url(data:image/svg+xml;base64,'+src+')}')
}
await writeFile('dist/club.css',clubStyles.join('\n'))
await copyFile('logo/yugra-ornament.svg', 'dist/yugra-ornament.svg')
for (const lang of ['latin', 'cyrillic']) {
  await copyFile(font + `files/inter-${lang}-wght-normal.woff2`, `dist/${lang}.woff2`)
  await copyFile(`node_modules/@fontsource/russo-one/files/russo-one-${lang}-400-normal.woff2`, `dist/russo-${lang}.woff2`)
}
await copyFile('node_modules/@fontsource/russo-one/LICENSE', 'dist/Russo-LICENSE.txt')
await copyFile('src/arena.png','dist/arena.png')
// A file:// canvas using a sibling PNG is tainted in Chromium. Only offline
// editors need this script. HTTP clients load individual images normally.
const embedded={...otherArt}
for(const name of ['arena.png',...(await readdir('data/logos')).filter(n=>/^[a-z0-9-]+\.png$/.test(n)).map(n=>'logos/'+n)]) {
  embedded[name]='data:image/png;base64,'+(await readFile('dist/'+name)).toString('base64')
}
await writeFile('dist/cards-local.js','window.localCardArt='+JSON.stringify(embedded))
await copyFile(font + 'LICENSE', 'dist/Inter-LICENSE.txt')
const json = JSON.stringify(data, (key, val) => key === 'image' ? undefined : val)
await writeFile('dist/league.json', json)
// Local file:// previews cannot fetch JSON. Only load this copy offline or on an HTTP error.
const archive=pack+'};\n'
await writeFile('dist/snapshot.js', archive+'window.leagueSnapshot = ' + json + ';\n')

// The public bucket serves the original set of site files only. Like seasons,
// each image has its own byte range, so no gallery is fetched at startup.
await mkdir('dist/web',{recursive:true})
cardArt['arena.png']=embedded['arena.png']
const artIndex={}
const artHeader=archive+'window.cardArt={'
let web=artHeader
for(const [key,src] of Object.entries(cardArt)){
  web+=(web.length===artHeader.length?'':',')+JSON.stringify(key)+':"'
  const start=web.length
  web+=src+'"'
  artIndex[key]=[start,start+src.length-1]
}
web+='};\nwindow.leagueSnapshot = '
const leagueRange=[web.length,web.length+Buffer.byteLength(json)-1]
await writeFile('dist/web/snapshot.js',web+json+';\n')
await writeFile('dist/web/club.js','"use strict";\nwindow.cardArtIndex='+JSON.stringify(artIndex)+
  ';\nwindow.leagueRange='+JSON.stringify(leagueRange)+';\n'+clubJS)
let css=clubStyles.join('\n')
for(const lang of ['latin','cyrillic']){
  const file='russo-'+lang+'.woff2'
  css=css.replace('url('+file+')','url(data:font/woff2;base64,'+await readFile('dist/'+file,'base64')+')')
}
const license=await readFile('dist/Russo-LICENSE.txt','utf8')
await writeFile('dist/web/club.css',css+'\n/*! '+license.replaceAll('*/','* /')+' */\n')
await copyFile('src/index.html','dist/index.html')
await writeFile('dist/cards.html','<!doctype html><html lang="ru"><meta charset="utf-8"><title>Карточки</title><meta http-equiv="refresh" content="0;url=index.html#cards"><a href="index.html#cards">Открыть редактор</a></html>')
console.log('Готово: dist/index.html')
