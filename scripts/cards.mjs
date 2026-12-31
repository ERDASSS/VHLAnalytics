// Render the next Yugra cards in an isolated browser. No personal drafts,
// Telegram access or connection to the deployed site is needed.
import {chromium} from '@playwright/test'
import {mkdir,readFile,writeFile} from 'node:fs/promises'
import {pathToFileURL} from 'node:url'

const {updated,seasons:[season]}=JSON.parse(await readFile('dist/league.json','utf8'))
const team=season.teams.find(t=>t.name==='Югра')
const output='dist/cards/'
await mkdir(output,{recursive:true})
const manifest={updated,season:season.id,club:team?.code,cards:[]}
if(team&&season.upcoming.some(m=>m.home===team.name||m.away===team.name)){
  const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||'chrome'})
  try{
    const page=await browser.newPage()
    await page.route(/^https?:/,route=>route.abort())
    await page.goto(pathToFileURL('dist/index.html').href)
    await page.waitForSelector('#listing tbody tr')
    for(const mode of ['home','away','stats','poster']){
      const themes=['home','away'].includes(mode)?['ticket']:await page.evaluate(()=>Object.keys(cardThemes))
      for(const theme of themes){
        const record=await page.evaluate(async({code,mode,theme})=>{
          const team=season.teams.find(t=>t.code===code)
          const group=cardGroups(season,team,mode).find(g=>!g.past)
          if(!group)return null
          const design=cardDefaults(season,team,mode,group,2)
          if(!cardIsSeries(mode))design.theme=theme
          const {surface,missing}=await makeCard(mode,design,season)
          return {event:group.id,label:group.label,editor:cardsHref(team,mode,group.id)+(cardIsSeries(mode)?'':'/'+theme),
            missing,png:surface.toDataURL('image/png').split(',')[1]}
        },{code:team.code,mode,theme})
        if(!record)continue
        const {png,...info}=record
        const file=mode+(theme!==themes[0]?'-'+theme:'')+'.png'
        const bytes=Buffer.from(png,'base64')
        if(bytes.toString('hex',0,8)!=='89504e470d0a1a0a')throw Error('PNG: '+file)
        await writeFile(output+file,bytes)
        manifest.cards.push({file,...info})
        console.log(file,info.label)
      }
    }
  }finally{await browser.close()}
}
await writeFile(output+'index.json',JSON.stringify(manifest,null,2))
console.log('Карточек «Югры»:',manifest.cards.length)
