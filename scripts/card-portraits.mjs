// Package the club photographs already referenced by data/portraits.json.
// Re-run after updating the roster images, outside the half-hour refresh.
import {mkdir,readFile,writeFile} from 'node:fs/promises'
import {setTimeout as delay} from 'node:timers/promises'
import {chromium} from '@playwright/test'

const {season,clubs}=JSON.parse(await readFile('data/portraits.json','utf8'))
const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||'chrome'})
await mkdir('data/player-faces',{recursive:true})
const queue=Object.entries(clubs).filter(([code])=>/^\d+$/.test(code)&&(!process.argv[2]||process.argv[2]===code))
queue.sort(([a],[b])=>Number(b==='15540')-Number(a==='15540'))
async function collect(){
  const page=await browser.newPage()
  while(queue.length){
    const [code,club]=queue.shift()
    const file='data/player-faces/'+code+'.json'
    const old=JSON.parse(await readFile(file,'utf8').catch(()=>'{}'))
    const saved={season,images:{}}
    let errors=0
    for(const [id,url] of Object.entries(club.images)){
      if(!/^\d+$/.test(id)||!url.startsWith('https://'))continue
      if(old.images?.[id]?.url===url){saved.images[id]=old.images[id];continue}
      if(errors>=4)continue
      try{
        const r=await fetch(url,{signal:AbortSignal.timeout(9000),redirect:'error'})
        if(!r.ok||!/^image\/(?:png|jpeg|webp)/.test(r.headers.get('content-type')||'')||Number(r.headers.get('content-length'))>8e6){
          await r.body?.cancel()
          if([403,429].includes(r.status))errors=4
          throw Error('HTTP '+r.status)
        }
        const bytes=Buffer.from(await r.arrayBuffer())
        if(bytes.length>8e6)throw Error('Size')
        const src=await page.evaluate(async data=>{
          const img=new Image()
          img.src='data:image/png;base64,'+data
          await img.decode()
          const scale=Math.min(1,520/img.width,640/img.height)
          const canvas=document.createElement('canvas')
          canvas.width=Math.round(img.width*scale)
          canvas.height=Math.round(img.height*scale)
          const ctx=canvas.getContext('2d')
          ctx.imageSmoothingQuality='high'
          ctx.drawImage(img,0,0,canvas.width,canvas.height)
          return canvas.toDataURL('image/webp',.9)
        },bytes.toString('base64'))
        saved.images[id]={url,src}
        errors=0
      }catch(e){errors++; console.warn(code,id,e.message.slice(0,60))}
      await delay(350)
    }
    await writeFile(file,JSON.stringify(saved))
    console.log(code,Object.keys(saved.images).length,'/',Object.keys(club.images).length)
  }
}
try{await Promise.all(Array.from({length:6},collect))}finally{await browser.close()}
