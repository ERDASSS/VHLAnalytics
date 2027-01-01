interface Window {
  localCardArt?:Record<string,string>
  cardArtIndex?:Record<string,[number,number]>
}
const cardPictures=new Map<string,Promise<HTMLImageElement>>()
let offlineArt:Promise<void>|undefined
function prepareCardArt(){
  if(location.protocol!=='file:')return Promise.resolve()
  return offlineArt??=new Promise<void>((resolve,reject)=>{
    const script=document.createElement('script')
    script.src='cards-local.js'
    script.onload=()=>resolve()
    script.onerror=()=>reject(Error('Нет файла cards-local.js'))
    document.head.append(script)
  })
}
let lastCardPhoto:string|undefined
async function decodeCardPicture(path:string){
  const range=window.cardArtIndex?.[path]
  const src=range?await snapshotRange(...range):window.localCardArt?.[path]??path
  if(range&&!/^data:image\/(?:png|webp);base64,[A-Za-z0-9+/=]+$/.test(src))throw Error('Повреждённое фото')
  const image=new Image()
  image.src=src
  await image.decode()
  return image
}
async function cardPicture(path:string){
  const cached=cardPictures.get(path)
  if(cached)return cached
  const task=decodeCardPicture(path)
  if(path.startsWith('other-clubs/')||!path.startsWith('data:')&&!window.cardArtIndex?.[path])cardPictures.set(path,task)
  else{
    // One decoding shared by the preview and all design thumbnails.
    if(lastCardPhoto)cardPictures.delete(lastCardPhoto)
    lastCardPhoto=path
    cardPictures.set(path,task)
  }
  try{return await task}
  catch(e){cardPictures.delete(path);throw e}
}

type CardSurface=CanvasRenderingContext2D
const iceWhite='#f9fdff'
function cardText(c:CardSurface,text:string,x:number,y:number,height:number,width:number,
                  color=iceWhite,weight=750,tracking=0,align:CanvasTextAlign='center',stretch:boolean|'fit'=false) {
  if(!text.trim())return
  c.save()
  c.font=weight?weight+' 100px Inter, Arial, sans-serif':'100px Russo, Impact, sans-serif'
  c.textAlign=align
  c.textBaseline='alphabetic'
  const cap=c.measureText('Н').actualBoundingBoxAscent||72
  c.letterSpacing=tracking*cap/height+'px'
  const sy=height/cap
  const sx=width/Math.max(1,c.measureText(text).width)
  const fitted=stretch==='fit'?Math.min(sx,sy):sy
  c.translate(x,y+cap*fitted/2)
  c.scale(stretch===true?sx:Math.min(sx,sy),fitted)
  c.fillStyle=color
  c.fillText(text,0,0)
  c.restore()
}
function cardCrest(c:CardSurface,logos:Map<string,HTMLImageElement>,name:string,x:number,y:number,size:number,dark=true){
  const crest=logos.get(name)
  c.save()
  if(crest){
    const scale=size/Math.max(crest.width,crest.height)
    const w=crest.width*scale,h=crest.height*scale
    c.shadowColor=dark?'#001526aa':'transparent'
    c.shadowBlur=6
    c.shadowOffsetY=3
    // Dark single-colour logos need a light outline on the night background.
    if(dark&&['Динамо-Алтай','Молот','ХК Тамбов','Металлург','Торос','Динамо СПб','Челмет','ЦСК ВВС','Торпедо-Горький'].includes(name)){
      c.shadowColor='#ffffff'
      c.shadowBlur=4
      c.shadowOffsetY=0
      for(let i=0;i<5;i++)c.drawImage(crest,x-w/2,y-h/2,w,h)
    }
    c.drawImage(crest,x-w/2,y-h/2,w,h)
  }else{
    c.fillStyle='#164966'
    c.beginPath()
    c.arc(x,y,size*.405,0,2*Math.PI)
    c.fill()
    cardText(c,name.slice(0,3).toUpperCase(),x,y,size*.18,size*.65)
  }
  c.restore()
}
function fillCardPhoto(c:CardSurface,image:HTMLImageElement,height:number){
  const scale=Math.max(800/image.width,height/image.height)
  const w=image.width*scale,h=image.height*scale
  c.drawImage(image,(800-w)/2,(height-h)/2,w,h)
}
// Length shows each raw value. Brightness independently marks the better result,
// including stats where fewer goals against or penalty minutes are preferable.
function graphiteBar(c:CardSurface,y:number,width:number,a:number,b:number,best:string|null,h=5){
  const left=(800-width)/2
  const gap=(a>0&&b>0)||a===b?5:0
  const span=width-gap
  const first=a+b>0?span*a/(a+b):span/2
  const part=(x:number,w:number,highlight:boolean)=>{
    if(w<=0)return
    c.beginPath()
    c.roundRect(x,y,w,h,h/2)
    c.fillStyle=highlight?leagueWhite:best?'#707070':'#999999'
    c.fill()
  }
  part(left,first,best==='home')
  part(left+first+gap,span-first,best==='away')
}
function graphiteCrest(c:CardSurface,x:number,y:number,r:number){
  c.save()
  const glow=c.createRadialGradient(x,y,0,x,y,1.42*r)
  glow.addColorStop(0,'#ffffff28')
  glow.addColorStop(1,'#ffffff00')
  c.fillStyle=glow
  c.fillRect(x-1.42*r,y-1.42*r,2.84*r,2.84*r)
  c.lineWidth=1.5
  c.strokeStyle='#ffffff2e'
  c.beginPath()
  c.arc(x,y,r,0,Math.PI*2)
  c.stroke()
  c.restore()
}
function drawStats(c:CardSurface,design:CardDesign,logos:Map<string,HTMLImageElement>,photo?:HTMLImageElement){
  const {words:w,boxes:[box],chance,theme,showForm}=design
  const {targets,hit,rect,type,ring}=publication(c,design,logos,photo,true)
  const height=showForm?1000:800
  const light=theme==='ice',night=theme==='aurora',pulse=theme==='pulse'
  const graphite=night&&design.channel==='league'
  const colors=channelPalette(design,logos.get(design.club))
  const iceMint=colors.glint
  const ink=light?colors.ink:iceWhite,sub=light?colors.muted:colors.pale
  const line=light?colors.line:colors.ash+'40'
  const accent=light?colors.strong:iceMint
  type('title',400,46,graphite?25:26,712,ink,pulse?0:810)
  type('subtitle',400,81,13,685,light?'#667684':'#cbd2d8',500)
  if(light&&design.channel!=='league')rect(48,108,704,1,line)
  const inset=night?154:172
  for(const side of ['home','away'] as const){
    const x=side==='home'?inset:800-inset
    if(graphite)graphiteCrest(c,x,193,70)
    else if(night)ring(x,187,74,colors.ash+'4a',2)
    cardCrest(c,logos,box[side],x,graphite?193:187,graphite?118:night?109:124,!light)
    hit(side,x-116,112,232,146)
    type(side,x,graphite?285:280,22,248,ink,800,'center',pulse)
  }
  type('date',400,149,16,193,sub,590)
  type('time',400,197,42,196,ink,820)
  type('zone',400,237,12,120,sub,620)
  const place=w.place.split(' · ')
  if(place.length===2&&w.place.length>19){
    const y=graphite?284:277
    for(const [i,label] of place.entries())cardText(c,label,400,y-11+22*i,12,175,sub,590,0,'center','fit')
    hit('place',312,y-21,176,42)
  }else type('place',400,graphite?284:277,13,157,sub,560)
  const oddsY=pulse?height-138:graphite?351:355
  if(graphite)rect(30,311,740,106,'#ffffff0d',16)
  if(chance!==null){
    const league=design.channel==='league'
    const secondary=league?(light?'#656565':'#ababab'):ink
    const home=chance>50?accent:secondary,away=chance<50?accent:secondary
    type('odds',400,oddsY,16,331,sub,610)
    cardText(c,chance+'%',49,oddsY,39,154,home,830,0,'left')
    cardText(c,100-chance+'%',751,oddsY,39,154,away,830,0,'right')
    hit('card-chance',38,oddsY-34,174,70)
    hit('card-away',588,oddsY-34,174,70)
    const split=702*chance/100
    if(graphite){
      graphiteBar(c,oddsY+35,698,chance,100-chance,chance===50?null:chance>50?'home':'away',8)
    }else if(night){
      // A continuous scale avoids losing precision at 1% and 99%.
      rect(49,oddsY+42,702,7,away)
      rect(49,oddsY+42,split,7,home)
      ring(49+split,oddsY+45.5,8,iceWhite,3)
    }else{
      rect(49,oddsY+39,702,10,league?(light?colors.bright:'#777777'):away)
      rect(49,oddsY+39,split,10,league?ink:home)
      if(chance>0&&chance<100)rect(47+split,oddsY+39,4,10,light?'white':colors.deep)
    }
  }else{
    type('odds',400,oddsY-15,17,620,ink,710)
    type('waiting',400,oddsY+21,14,620,sub,530)
  }
  const statStart=pulse?346:451
  const step=pulse?46:graphite?48:50
  cardStats.forEach((_,i)=>{
    const y=statStart+i*step
    const best=betterStat(w,i)
    if(pulse&&i%2===0)rect(0,y-step/2,800,step,colors.ash+'17')
    for(const side of ['home','away'] as const){
      const x=side==='home'?90:710
      const winner=best===side
      if(winner)rect(x-42,y-18,84,36,light?colors.chip:pulse||graphite?iceMint:colors.contrast,pulse?3:9)
      type(side+i,x,y,20,winner?74:109,winner?(pulse||graphite?colors.deep:accent):ink,winner?840:640)
    }
    type('stat'+i,400,y,16,388,sub,560)
    if(night&&i>1){
      const [a,b]=['home','away'].map(side=>Number(w[side+i].trim().replace(',','.')||NaN))
      if(!Number.isFinite(a+b)||Math.min(a,b)<0)return
      if(graphite)graphiteBar(c,y+16,400,a,b,best)
      else if(a+b>0){
        const left=400*a/(a+b)
        rect(200,y+18,left,3,best==='home'?iceMint:colors.ash)
        rect(200+left,y+18,400-left,3,best==='away'?iceMint:colors.ash)
      }
    }else if(!pulse&&i<5)rect(48,y+25,704,1,line)
  })
  if(showForm){
    const y=pulse?642:768
    rect(47,y-34,706,1,line)
    type('form',400,y,15,638,sub,640)
    for(let i=0;i<3;i++){
      type('homeForm'+i,48,y+44+i*39,16,332,ink,620,'left')
      type('awayForm'+i,752,y+44+i*39,16,332,ink,620,'right')
    }
  }
  rect(48,height-70,704,1,line)
  type('brand',48,height-35,14,237,accent,730,'left')
  type('competition',378,height-35,12,158,sub,550)
  type('note',752,height-35,13,275,sub,510,'right')
  return targets
}

async function makeCard(mode:CardMode,design:CardDesign,s:Season,scale=2){
  await prepareCardArt()
  // Match the league's display mode without changing fixture keys or saved drafts.
  if(tuHockey){
    const words=Object.fromEntries(Object.entries(design.words).map(([key,text])=>[key,displayText(text)]))
    design={...design,words}
  }
  const series=cardIsSeries(mode)
  const names=new Set(design.boxes.flatMap(b=>[b.home,b.away]))
  if(design.post){
    for(const row of postRows(design)){
      names.add(row.home)
      if(row.away)names.add(row.away)
    }
  }else names.add(design.club)
  if(design.info&&design.words.emblem)names.add(design.words.emblem)
  const logos=new Map<string,HTMLImageElement>()
  const missing:string[]=[]
  let photo:HTMLImageElement|undefined
  const loadPhoto=async()=>{
    if(design.image==='none')return
    try{
      if(design.image)photo=await cardPicture(design.image)
      else if(design.info&&design.words.portrait)photo=await cardPortrait(design.words.portrait,s.teams.find(t=>t.name===design.club)?.code)
    }catch{missing.push(design.words.portrait?'портрет':'фон')}
  }
  await Promise.all([
    design.channel==='league'?loadChannelMark().then(mark=>logos.set('@league',mark)):undefined,
    document.fonts.load('100px Russo','СЕРИЯ 19:00'),
    document.fonts.load('750 100px Inter','Югра 10'),
    ...Array.from(names,async name=>{
      const path=crestPath(s,name)
      if(path)try{logos.set(name,await cardPicture(path));return}catch{}
      missing.push(name)
    }),
    loadPhoto()
  ])
  const surface=document.createElement('canvas')
  surface.width=800*scale
  const square=mode==='stats'&&!design.showForm
  surface.height=scale*(design.post?postHeight(design):series?seriesHeight(design.boxes.length):square?800:1000)
  const c=surface.getContext('2d',{willReadFrequently:true})!
  c.scale(scale,scale)
  c.imageSmoothingQuality='high'
  let targets:CardTarget[]=[]
  if(design.post)targets=drawLeaguePost(c,design,logos)
  else if(series)targets=design.channel==='league'?leagueSeries(c,design,logos):drawClubSeries(c,mode,design,logos)
  else if(mode==='stats')targets=drawStats(c,design,logos,photo)
  else if(mode==='periods')targets=drawPeriods(c,design,logos)
  else if(mode==='info')targets=drawInfo(c,design,logos,photo)
  else targets=publication(c,design,logos,photo).targets
  return {surface,missing,targets}
}
