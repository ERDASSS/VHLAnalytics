type CardTarget={x:number,y:number,width:number,height:number,key:string,index?:number}
// Primary uniform, accent and dark ink taken from each of the current crests.
// A small saturated-pixel sample handles other and archived clubs.
const badgeSwatches:Record<string,string[]>={
  'Югра':['007449','03bf5a','00334d','00a6e2'],
  'АКМ':['123e82','df333a','0b2346'],
  'Омские Крылья':['211f21','ce1532','18161a','ccab87'],
  'Молот':['303238','999ea6','151619'],
  'СКА-ВМФ':['213e69','eb5348','152d50'],
  'Южный Урал':['064687','de242f','052350'],
  'Химик':['3153b1','ffb62e','1e327b'],
  'Металлург':['ca3230','ff5340','281a1c'],
  'Торос':['1f4592','709ede','12285b'],
  'Нефтяник':['543921','c59864','291a0f'],
  'ХК Норильск':['092471','00bcdb','061647'],
  'Буран':['144890','90a9e3','133667'],
  'Горняк-УГМК':['2b2828','ff9700','181616'],
  'Рязань-ВДВ':['1d4588','f5b83f','102b5b'],
  'ХК Калуга':['273344','ebb649','152135'],
  'ХК Тамбов':['29292e','d92824','121215'],
  'Динамо СПб':['003980','3384d6','022960'],
  'Олимпия':['cf052b','daa555','121937'],
  'Кристалл':['153066','f62631','0d224d'],
  'Рубин':['bb073e','f3235a','21131c'],
  'Барс':['00673e','df4034','07381f'],
  'Зауралье':['064479','4197ce','081c38'],
  'Сокол':['034287','e30042','052457'],
  'Динамо-Алтай':['25476c','7194ba','142f4b'],
  'Ижсталь':['c51027','ffc728','102044'],
  'Дизель':['282421','ffcc00','131210'],
  'Звезда':['ce2437','f4434b','102750'],
  'Магнитка':['3d4c61','ff8c17','162e54'],
  'Челмет':['162b35','77919d','0c1b22'],
  'ЦСК ВВС':['00569f','3090df','00396c']
}
function blend(a:string,b:string,f:number){
  const rgb=(color:string,i:number)=>parseInt(color.slice(i,i+2),16)
  return '#'+[1,3,5].map(i=>Math.round(rgb(a,i)*(1-f)+rgb(b,i)*f).toString(16).padStart(2,'0')).join('')
}
function sampleBadge(crest:HTMLImageElement){
  const swatch=document.createElement('canvas')
  swatch.width=swatch.height=48
  const ctx=swatch.getContext('2d')!
  ctx.drawImage(crest,0,0,48,48)
  const pixels=ctx.getImageData(0,0,48,48).data
  const bins=new Map<number,{weight:number,rgb:string}>()
  for(let i=0;i<pixels.length;i+=4){
    const r=pixels[i],g=pixels[i+1],b=pixels[i+2]
    const max=Math.max(r,g,b),delta=max-Math.min(r,g,b)
    if(pixels[i+3]<190||delta<35)continue
    const hue=max===r?(g-b)/delta:max===g?2+(b-r)/delta:4+(r-g)/delta
    const key=Math.round(hue*3+18)%18
    const rgb=[r,g,b].map(n=>n.toString(16).padStart(2,'0')).join('')
    const bin=bins.get(key)??{weight:0,rgb}
    bin.weight+=delta
    bins.set(key,bin)
  }
  const sorted=[...bins.values()].sort((a,b)=>b.weight-a.weight)
  const primary=sorted[0]?.rgb??'313439'
  return [primary,sorted[1]?.rgb??primary,blend('#'+primary,'#000000',.64).slice(1)]
}
function makePalette(swatches:string[],yugra:boolean){
  const [jersey,bright,base,secondary]=swatches.map(s=>'#'+s)
  const luminance=(hex:string)=>[1,3,5].reduce((v,i,j)=>v+parseInt(hex.slice(i,i+2),16)*[.213,.715,.072][j],0)
  const second=secondary||blend(jersey,'#ffffff',.19)
  const light=blend(bright,'#ffffff',Math.max(.18,(181-luminance(bright))/(256-luminance(bright))))
  return {base,jersey,bright,second,deep:yugra?'#001e34':blend(base,'#020409',.59),
    ink:yugra?'#032c45':blend(base,'#070c16',.12),
    strong:yugra?'#007955':blend(bright,base,luminance(bright)>144?.72:.39),
    glint:yugra?'#43f0ba':light,
    muted:blend(base,'#ffffff',.33),pale:blend(second,'#ffffff',.82),
    soft:blend(bright,'#ffffff',.78),line:blend(base,'#ffffff',.74),
    chip:yugra?'#d7f6e8':blend(bright,'#ffffff',.84),
    ash:blend(second,'#ffffff',.72),contrast:blend(jersey,base,.42)}
}
type CardPalette=ReturnType<typeof makePalette>
const badgeColors=new WeakMap<HTMLImageElement,CardPalette>()
function clubColors(club:string,crest?:HTMLImageElement):CardPalette{
  const cached=crest&&badgeColors.get(crest)
  if(cached)return cached
  const palette=makePalette(badgeSwatches[displayText(club)]??(crest?sampleBadge(crest):['2b445d','7199bb','132539']),club==='Югра')
  if(crest)badgeColors.set(crest,palette)
  return palette
}

const seriesHeight=(n:number)=>800+Math.max(0,n-4)*126

function drawClubSeries(c:CardSurface,mode:CardMode,design:CardDesign,logos:Map<string,HTMLImageElement>){
  const {words:w,boxes,club}=design
  const n=boxes.length,height=seriesHeight(n)
  const colors=clubColors(club,logos.get(club))
  const {base}=colors
  const home=mode==='home'
  const main=home?colors.bright:colors.second
  const white='#ffffff',gray=colors.muted
  const targets:CardTarget[]=[]
  const hit=(key:string,x:number,y:number,width:number,height:number,index?:number)=>
    targets.push({key,x,y,width,height,index})
  const rect=(x:number,y:number,width:number,height:number,color:string,radius=0)=>{
    c.fillStyle=color
    c.beginPath()
    c.roundRect(x,y,width,height,radius)
    c.fill()
  }
  const path=(svg:string,color:string)=>{
    c.fillStyle=color
    c.fill(new Path2D(svg))
  }
  const fade=(a:string,b:string)=>{
    const g=c.createLinearGradient(0,0,800,height)
    g.addColorStop(0,a)
    g.addColorStop(1,b)
    c.fillStyle=g
    c.fillRect(0,0,800,height)
  }
  const type=(text:string,x:number,y:number,size:number,width:number,color:string,
    weight=760,align:CanvasTextAlign='center',space=0,stretch=false)=>
    cardText(c,text,x,y,size,width,color,weight,space,align,stretch)
  const stamp=(x:number,y:number,scale:number,color:string)=>{
    c.save()
    c.translate(x,y)
    c.scale(scale,scale)
    path('M12 9 27 0 72 26 86 18 72 10 87 1 101 9 117 0 132 9 72 44Z M12 79 27 88 72 62 86 70 72 78 87 87 101 79 117 88 132 79 72 44Z',color)
    for(const [a,b] of [[0,44],[32,44],[112,44],[16,26],[16,62],[128,26],[128,62]])
      path(`M${a} ${b-9}l15 9 -15 9 -15 -9Z`,color)
    c.restore()
  }
  const horizontalTitle=(y:number,size:number,first:string,last:string)=>{
    const a=w.title.toUpperCase(),b=w.accent.toUpperCase()
    const gap=a&&b?19:0
    const width=Math.min(710,(a.length+b.length)*size*1.03+gap)
    const left=(width-gap)*a.length/Math.max(a.length+b.length,1)
    type(a,400-width/2,y,size,left,first,0,'left',0,a.length>=5)
    type(b,400+width/2,y,size,width-left-gap,last,0,'right',0,b.length>=4)
    hit('title',400-width/2,y-size*.8,left+gap/2,size*1.6)
    hit('accent',400-width/2+left+gap/2,y-size*.8,width-left,size*1.6)
  }
  // Match tickets on a two-tone field. The cut-outs and perforation
  // separate the time from the two crests even in a long series.
  fade(blend(main,base,.43),base)
  c.save()
  c.globalAlpha=.28
  c.transform(1,0,-.46,1,0,0)
  rect(504,-1,47,height+2,base)
  rect(569,-1,312,height+2,base)
  rect(915,-1,14,height+2,white)
  c.restore()
  c.save()
  c.globalAlpha=.095
  const crest=logos.get(club)
  if(crest)c.drawImage(crest,245,-107,746,746)
  c.restore()
  type(w.brand.toUpperCase(),41,49,14,351,white,820,'left',1.25)
  hit('brand',41,25,351,48)
  type(w.competition,758,49,15,262,white,720,'right',1.2)
  hit('competition',476,15,295,58)
  horizontalTitle(129,51,white,home?colors.soft:colors.pale)
  const step=Math.min(176,(height-254)/n)
  const top=193+(height-254-step*n)/2
  boxes.forEach((b,i)=>{
    const y=top+step*i,rh=step-14,cy=y+rh/2
    c.save()
    c.beginPath()
    c.roundRect(39,y,722,rh,13)
    c.clip()
    c.beginPath()
    c.rect(39,y,722,rh)
    for(const x of [39,761]){c.moveTo(x+12,cy);c.arc(x,cy,12,0,Math.PI*2)}
    c.clip('evenodd')
    rect(39,y,722,rh,white)
    rect(558,y,206,rh,blend(colors.second,white,.90))
    c.setLineDash([5,6])
    c.strokeStyle=colors.line
    c.lineWidth=1.6
    c.beginPath()
    c.moveTo(558,y)
    c.lineTo(558,y+rh)
    c.stroke()
    c.restore()
    const size=Math.min(119,rh-14)
    type(b.date.toUpperCase(),79,cy-14,22,179,base,860,'left')
    type(b.weekday.toUpperCase(),79,cy+19,12,176,gray,660,'left',1.1)
    cardCrest(c,logos,b.home,329,cy,size,false)
    type(w.versus,403,cy,14,35,gray,760)
    cardCrest(c,logos,b.away,477,cy,size,false)
    type(b.time,655,cy,34,144,base,850,'center',-1.1)
    hit('date',39,y,230,rh/2,i)
    hit('weekday',39,cy,230,rh/2,i)
    hit('home',269,y,114,rh,i)
    hit('versus',383,y,40,rh)
    hit('away',423,y,135,rh,i)
    hit('time',558,y,201,rh,i)
  })
  type(w.zone.toUpperCase(),400,height-38,14,297,white,720,'center',1.45)
  hit('zone',240,height-67,320,64)
  for(let i=0;i<3;i++){
    stamp(42+i*81,height-60,.51,white)
    stamp(540+i*81,height-60,.51,white)
  }
  return targets
}
