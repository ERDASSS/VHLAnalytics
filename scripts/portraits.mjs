import { readFile,writeFile } from 'node:fs/promises'
import { load } from 'cheerio'
import { setTimeout as delay } from 'node:timers/promises'

const rosters = JSON.parse(await readFile('scripts/rosters.json','utf8'))
const {seasons:[season]} = JSON.parse(await readFile('data/league.json','utf8'))
const file = 'data/portraits.json'
const old = JSON.parse(await readFile(file,'utf8').catch(()=> '{}'))
const photos = old.season === season.id ? old : {season:season.id,clubs:{}}

function words(str) {
  return str.toLowerCase().replaceAll('ё','е').match(/[а-я-]+/g) ?? []
}
function lookup(html,url,players) {
  const $ = load(html)
  $('script,style,noscript').remove()
  const base = new URL($('base').attr('href') || url,url)
  const images = {}
  for(const node of $('img,[style*=url]')) {
    const img = $(node)
    const src = img.attr('data-original') || img.attr('data-src') || img.attr('src') ||
      img.attr('style')?.match(/url\(['"]?([^'")]+)/)?.[1]
    if(!src || /svg|flags|empty|logo|no[_-]?photo|^data:|sponsor|default|placeholder/i.test(src)) continue
    const link = new URL(src,base)
    if(link.protocol !== 'https:' || link.hostname === 'img.khl.ru') continue
    let box = img
    for(let i=0;i<6 && box.length;i++,box=box.parent()) {
      if(box.find('img,[style*=url]').length>3) break
      const text = i===0 ? img.attr('alt')||'' : box.html()?.replace(/<[^>]*>/g,' ')||''
      const parts = words(text)
      if(parts.length>55) break
      const matches = players.filter(p=>{
        const [last,first] = words(p.name)
        return parts.some((v,j)=>v===last && (parts[j-1]===first || parts[j+1]===first))
      })
      if(matches.length!==1)continue
      const id = matches[0].id
      images[id] ??= link.href
      break
    }
  }
  for(const [id,url] of Object.entries(images)) {
    if(Object.values(images).filter(v=>v===url).length>1) {
      for(const key in images) if(images[key]===url) delete images[key]
    }
  }
  return images
}

for(const t of season.teams) {
  const url = rosters[t.name]
  if(!url || process.argv[2] && !process.argv[2].startsWith('--') && t.name!==process.argv[2])continue
  try {
    let html
    if(process.argv.includes('--offline')) html=await readFile(`tmp/rosters/${t.name}.html`,'utf8')
    else {
      const response=await fetch(url,{signal:AbortSignal.timeout(10000)})
      if(!response.ok)throw Error(String(response.status))
      const bytes=await response.arrayBuffer()
      const encoding=/1251/i.test(response.headers.get('content-type')+new TextDecoder().decode(bytes.slice(0,2000)))?'windows-1251':'utf-8'
      html=new TextDecoder(encoding).decode(bytes)
    }
    const images = lookup(html,url,t.players)
    if(t.name==='Металлург' && !process.argv.includes('--offline')) {
      const $=load(html)
      for (const a of $('.table_stat_name_player a')) {
        const path=$(a).attr('href')
        if(!/^\/khl-team\/roster\/[\w-]+\/$/.test(path))continue
        await delay(400)
        const page=await fetch(new URL(path,url),{signal:AbortSignal.timeout(10000)})
        if (page.ok) Object.assign(images,lookup(await page.text(),url,t.players))
      }
    }
    console.log(t.name,Object.keys(images).length, Object.values(images)[0]?.slice(0,85)??'')
    if(Object.keys(images).length) photos.clubs[t.code]={url,images:{...photos.clubs[t.code]?.images,...images}}
  } catch(e) {console.warn(t.name,e.message)}
}
await writeFile(file,JSON.stringify(photos,null,2))
