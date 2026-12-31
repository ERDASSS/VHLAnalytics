// Render club cards and league posts in an isolated browser. No personal drafts,
// Telegram access or connection to the deployed site is needed.
import {chromium} from '@playwright/test'
import {mkdir,readFile,writeFile} from 'node:fs/promises'
import {pathToFileURL} from 'node:url'

const {updated,seasons:[season]}=JSON.parse(await readFile('dist/league.json','utf8'))
const team=season.teams.find(t=>t.name==='Югра')
const output='dist/cards/'
await mkdir(output,{recursive:true})
const manifest={updated,season:season.id,club:team?.code,cards:[]}
async function save(file,{png,...info}){
  const bytes=Buffer.from(png,'base64')
  if(bytes.toString('hex',0,8)!=='89504e470d0a1a0a')throw Error('PNG: '+file)
  await writeFile(output+file,bytes)
  manifest.cards.push({file,...info})
  console.log(file,info.label)
}
if(team){
  const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||'chrome'})
  try{
    const page=await browser.newPage()
    await page.route(/^https?:/,route=>route.abort())
    await page.goto(pathToFileURL('dist/index.html').href)
    await page.waitForSelector('#listing tbody tr')
    for(const mode of ['home','away','stats','poster','periods']){
      const periods=mode==='periods'
      const variants=periods?['1','2','3','ot','all']:['home','away'].includes(mode)?['ticket']:await page.evaluate(()=>Object.keys(cardThemes))
      for(const variant of variants){
        const record=await page.evaluate(async({code,mode,variant})=>{
          const team=season.teams.find(t=>t.code===code)
          const periods=mode==='periods'
          const group=cardGroups(season,team,mode).find(g=>g.past===periods)
          if(!group)return null
          const design=cardDefaults(season,team,mode,group,2)
          let label=group.label,editor=cardsHref(team,mode,group.id)
          if(periods){
            const report=group.games[0].periods
            if(!report?.final||!report.rows[variant])return null
            design.period=variant
            label+=' · '+periodNames[variant]
            editor+='/ice/'+variant
          }else if(!cardIsSeries(mode)){
            design.theme=variant
            editor+='/'+variant
          }
          const {surface,missing}=await makeCard(mode,design,season)
          return {event:group.id,label,editor:editor+'/yugra',channel:'yugra',missing,png:surface.toDataURL('image/png').split(',')[1]}
        },{code:team.code,mode,variant})
        if(!record)continue
        const primary=periods?'all':variants[0]
        const file=mode+(variant!==primary?'-'+variant:'')+'.png'
        await save(file,record)
      }
    }
    for(const channel of ['yugra','league'])for(const mode of ['standings','attendance','results','fixtures']){
      const record=await page.evaluate(async({code,mode,channel})=>{
        const team=season.teams.find(t=>t.code===code)
        const group=postGroups(season,mode)[0]
        if(!group)return null
        const design=forChannel(postDefaults(season,team,mode,group,channel==='league'?0:2),channel)
        if(!design.post.rows.length)return null
        const {surface,missing}=await makeCard(mode,design,season)
        return {event:group.id,channel,label:design.words.title+' · '+group.label,
          editor:cardsHref(team,mode,group.id)+'/ice/'+channel,missing,png:surface.toDataURL('image/png').split(',')[1]}
      },{code:team.code,mode,channel})
      if(record)await save(channel+'-'+mode+'.png',record)
    }
  }finally{await browser.close()}
}
await writeFile(output+'index.json',JSON.stringify(manifest,null,2))
console.log('Готовых карточек:',manifest.cards.length)
