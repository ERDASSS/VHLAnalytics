interface Window {
  faceIndex:Record<string,string[]>
  clubPortraits:Record<string,Record<string,string>>
}
window.clubPortraits={}
const portraitLoads=new Map<string,Promise<void>>()
function portraitCode(id:string,club?:string){
  const codes=window.faceIndex[id]??[]
  return club&&codes.includes(club)?club:codes[0]
}
async function cardPortrait(id:string,club?:string){
  const code=portraitCode(id,club)
  if(!code||!/^\d+$/.test(code))return
  if(window.cardArtIndex)return cardPicture(code+'/'+id)
  if(!portraitLoads.has(code)){
    portraitLoads.set(code,new Promise<void>((resolve,reject)=>{
      const script=document.createElement('script')
      script.src='faces-'+code+'.js'
      script.onload=()=>resolve()
      script.onerror=()=>{portraitLoads.delete(code);reject(Error('Портрет недоступен'))}
      document.head.append(script)
    }))
  }
  await portraitLoads.get(code)
  const src=window.clubPortraits[code]?.[id]
  if(src)return cardPicture(src)
}

function portraitOptions(design:CardDesign){
  const w=design.words
  const database=portraitCode(w.portrait)
  const active=design.image!=='none'&&!!(database||design.image)
  return `<div class="photo-input">
    ${database?'<button data-action="clear-photo" aria-pressed="'+!design.image+'">Фото из базы</button>':''}
    <label class="photo-upload">${icon('picture')}Своё фото<input id="card-photo" type="file" accept="image/png,image/jpeg,image/webp"></label>
    <button data-action="no-portrait" aria-pressed="${!active}">Без фото</button>
    </div>`+(active?'<label class="form-check"><input type="checkbox" id="photo-soften" '+(w.soften==='on'?'checked':'')+'>Смягчить края фото</label>'+portraitCrop(w):
    '<small>Можно загрузить фото игрока в формате JPG, PNG или WebP до 20 МБ.</small>')
}
function portraitCrop(w:CardDesign['words']){
  const sliders=[['zoom','Масштаб'],['panX','По горизонтали'],['panY','По вертикали']].map(([key,title])=>
    `<label>${title}<input type="range" min="${key==='zoom'?60:0}" max="${key==='zoom'?240:100}" value="${h(w[key])}" data-key="${key}" data-index="-1"></label>`).join('')
  return '<div class="player-crop">'+sliders+'</div>'
}

// The only source for a person is the club photo for their ID or their upload.
// Fade the backdrop at the edges without inventing anything outside the shot.
const softPortraits=new WeakMap<HTMLImageElement,HTMLCanvasElement>()
function softPortrait(photo:HTMLImageElement){
  const cached=softPortraits.get(photo)
  if(cached)return cached
  const layer=document.createElement('canvas')
  const width=layer.width=photo.naturalWidth,height=layer.height=photo.naturalHeight
  const ctx=layer.getContext('2d',{willReadFrequently:true})!
  ctx.drawImage(photo,0,0)
  const frame=ctx.getImageData(0,0,width,height)
  const data=frame.data
  const value=(i:number)=>Math.min(data[4*i],data[4*i+1],data[4*i+2])
  const corners=[0,width-1,Math.floor(height/8)*width,Math.floor(height/8)*width+width-1]
  const white=corners.every(i=>data[i*4+3]>245&&value(i)>242)
  const transparent=corners.every(i=>data[i*4+3]<25)
  if(white){
    // Visit only near-white pixels connected to the studio background.
    // White numbers, faces and details inside the jersey stay intact.
    const queue=new Int32Array(width*height)
    const visited=new Uint8Array(width*height)
    let count=0
    function add(i:number){
      if(visited[i])return
      visited[i]=1
      if(value(i)>=241)queue[count++]=i
    }
    for(let x=0;x<width;x++)add(x)
    for(let y=0;y<height;y++){add(y*width);add((y+1)*width-1)}
    for(let head=0;head<count;head++){
      const i=queue[head],x=i%width
      if(x>0)add(i-1)
      if(x<width-1)add(i+1)
      if(i>=width)add(i-width)
      if(i+width<width*height)add(i+width)
    }
    for(let i=0;i<visited.length;i++){
      if(!visited[i])continue
      const a=Math.max(0,Math.min(1,(246-value(i))/38))
      data[i*4+3]*=a
      if(a>0&&a<1)for(let k=0;k<3;k++)data[i*4+k]=255-(255-data[i*4+k])/a
    }
    ctx.putImageData(frame,0,0)
  }
  ctx.globalCompositeOperation='destination-in'
  function blendEdge(horizontal:boolean,start:number,end:number){
    const mask=ctx.createLinearGradient(0,0,horizontal?width:0,horizontal?0:height)
    mask.addColorStop(0,start?'transparent':'black')
    mask.addColorStop(start,'black')
    mask.addColorStop(1-end,'black')
    mask.addColorStop(1,'transparent')
    ctx.fillStyle=mask
    ctx.fillRect(0,0,width,height)
  }
  if(!transparent&&!white)blendEdge(true,.13,.13)
  blendEdge(false,transparent||white?0:.065,.12)
  softPortraits.set(photo,layer)
  return layer
}

function drawPortrait(c:CardSurface,w:CardDesign['words'],photo:HTMLImageElement,
  x:number,y:number,width:number,height:number){
  // Wide club photos often have large margins on both sides. Let them
  // fill the panel vertically while preserving the original height.
  const wide=w.soften==='on'&&photo.width>photo.height*1.35
  const scale=Math.min((wide?1.55:1)*width/photo.width,height/photo.height)*Number(w.zoom)/100
  const a=photo.width*scale,b=photo.height*scale
  const dx=(Number(w.panX)-50)/100*Math.max(width*.7,Math.abs(a-width))
  const dy=(Number(w.panY)-50)/100*Math.max(height*.5,Math.abs(b-height))
  c.save()
  c.beginPath()
  c.rect(x-width/2,y-height/2,width,height)
  c.clip()
  c.drawImage(w.soften==='on'?softPortrait(photo):photo,x+dx-a/2,y+dy-b/2,a,b)
  c.restore()
}
