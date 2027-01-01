import {test,expect} from '@playwright/test'
import {readFile} from 'node:fs/promises'
const seasons=JSON.parse(await readFile('dist/league.json','utf8')).seasons
const [s]=seasons
const yugra=s.teams.find(t=>t.name==='Югра')
const tournament='ВХЛ '+s.label.slice(0,4)+'-'+(+s.label.slice(0,4)+1)
const url=mode=>new URL('../dist/index.html#cards/'+s.id+'/'+yugra?.code+'/'+mode,import.meta.url).href
const field=(p,k)=>p.locator('[data-key="'+k+'"]')
const ready=async p=>{
  await expect(p.locator('#card-save')).toBeEnabled()
  await expect(p.locator('#card-alert')).toBeEmpty()
}
const channel=async(p,id)=>{
  await p.locator('button[data-channel='+id+']').click()
  await expect(p.locator('.studio')).toHaveAttribute('data-channel',id)
  await ready(p)
}
const pixels=p=>p.locator('#card-canvas').evaluate(canvas=>canvas.toDataURL().length)
const colorCount=(p,x,y,w,h)=>p.locator('#card-canvas').evaluate((canvas,[x,y,w,h])=>{
  const data=canvas.getContext('2d').getImageData(x*2,y*2,w*2,h*2).data
  let count=0
  for(let i=0;i<data.length;i+=4){
    if(Math.max(data[i],data[i+1],data[i+2])-Math.min(data[i],data[i+1],data[i+2])>20)count++
  }
  return count
},[x,y,w,h])
const neutralHeader=async page=>expect(await colorCount(page,0,0,800,104)).toBe(0)
const rows=p=>p.locator('details[id^=edit-row-]')

test('Каналы сохраняют свои тексты и стили, логотип попадает в PNG, ссылки открывают нужный канал',async({page})=>{
  await page.goto(url('standings/all/ice/yugra'))
  await ready(page)
  await expect(field(page,'brand')).toHaveValue('Хоккейная Югра')
  await expect(field(page,'competition')).toHaveValue(tournament)
  expect(await colorCount(page,0,0,800,104)).toBeGreaterThan(10000)
  await expect(rows(page)).toHaveCount(s.teams.length)
  const rank=yugra.all.rank
  await expect(field(page,'r'+yugra.code+'rank')).toHaveValue(String(rank))
  await expect(field(page,'r'+yugra.code+'c5')).toHaveValue(String(yugra.all.points))
  await field(page,'title').fill('Наша таблица')
  await page.locator('#post-range').selectOption('top')
  await expect(rows(page)).toHaveCount(10)
  await channel(page,'league')
  await expect(field(page,'brand')).toHaveValue('Лучшая лига мира')
  await expect(field(page,'title')).toHaveValue('Турнирная таблица')
  await expect(rows(page)).toHaveCount(s.teams.length)
  await expect(page.locator('.card-channel-switch img')).toHaveCSS('background-color','rgba(0, 0, 0, 0)')
  await neutralHeader(page)
  const mark=await page.locator('#card-canvas').evaluate(c=>{
    const px=c.getContext('2d').getImageData(38,16,194,194).data
    let dark=0,white=0
    for(let i=0;i<px.length;i+=4){
      if(px[i]<24)dark++
      if(px[i]>245)white++
    }
    return {dark,white}
  })
  expect(mark.dark).toBeGreaterThan(25000)
  expect(mark.white).toBeGreaterThan(2000)
  await page.locator('#post-range').selectOption('15')
  await expect(rows(page)).toHaveCount(s.teams.length-15)
  await page.locator('[data-theme=aurora]').click()
  await field(page,'title').fill('Вторая часть')
  await ready(page)
  const download=page.waitForEvent('download')
  await page.locator('#card-save').click()
  const file=await download
  expect(file.suggestedFilename()).toContain('Лучшая лига мира')
  expect(file.suggestedFilename()).toContain('16–')
  const png=await readFile(await file.path())
  expect(png.readUInt32BE(16)).toBe(1600)
  expect(png.readUInt32BE(20)).toBeGreaterThan(1600)
  await channel(page,'yugra')
  await expect(field(page,'title')).toHaveValue('Наша таблица')
  await expect(page.locator('#post-range')).toHaveValue('top')
  await channel(page,'league')
  await expect(field(page,'title')).toHaveValue('Вторая часть')
  await expect(page.locator('#post-range')).toHaveValue('15')
  await page.reload()
  await ready(page)
  await expect(page.locator('[data-theme=aurora]')).toHaveAttribute('aria-pressed','true')
  await page.locator('#card-event').selectOption('away')
  await expect(field(page,'r'+yugra.code+'c5')).toHaveValue(String(yugra.away.points))
  await expect(field(page,'playoff')).toHaveValue('Места 1–16')
  await expect(field(page,'brand')).toHaveValue('Лучшая лига мира')
})

test('Лига — две колонки с границей после 16-го места, правки и подробная таблица',async({page})=>{
  for(const season of seasons){
    const team=season.teams.find(t=>t.name==='Югра')
    const order=season.teams.slice().sort((a,b)=>a.all.rank-b.all.rank)
    await page.goto(new URL('../dist/index.html#cards/'+season.id+'/'+team.code+'/standings/all/ice/league',import.meta.url).href)
    await ready(page)
    const canvas=page.locator('#card-canvas')
    await expect(canvas).toHaveAttribute('width','1600')
    await expect(canvas).toHaveAttribute('height','1600')
    await expect(rows(page)).toHaveCount(order.length)
    await expect(field(page,'col2')).toHaveCount(0)
    const {width}=await canvas.boundingBox()
    const position=(x,y)=>({x:x*width/800,y:y*width/800})
    for(const [index,x,y] of [[15,363,720],[16,749,169],[order.length-1,749,169+(order.length-17)*36.69]]){
      await canvas.click({position:position(x,y)})
      const points=field(page,'r'+order[index].code+'c5')
      await expect(points).toBeFocused()
      await expect(points).toHaveValue(String(order[index].all.points))
    }
    const key='r'+order.at(-1).code+'c5'
    await field(page,key).fill('123')
    await ready(page)
    await expect(page.locator('.post-caption textarea')).toHaveValue(/123 очка/)
    await page.locator('#post-range').selectOption('detail')
    await ready(page)
    expect(Number(await canvas.getAttribute('height'))).toBeGreaterThan(1600)
    await expect(rows(page)).toHaveCount(order.length)
    await expect(field(page,'col2')).toHaveValue('В')
    await expect(field(page,key)).toHaveValue('123')
    await page.locator('#post-range').selectOption('full')
    await ready(page)
    await expect(canvas).toHaveAttribute('height','1600')
    await expect(field(page,key)).toHaveValue('123')
    for(const theme of ['aurora','pulse','ice']){
      await page.locator('[data-theme='+theme+']').click()
      await ready(page)
      await neutralHeader(page)
      // Colour stays in the club crests. Both points columns are neutral.
      expect(await colorCount(page,63,151,32,587)).toBeGreaterThan(500)
      expect(await colorCount(page,449,151,32,587)).toBeGreaterThan(500)
      expect(await colorCount(page,288,151,102,587)).toBe(0)
      expect(await colorCount(page,674,151,102,587)).toBe(0)
    }
  }
})

test('Буквы в таблицах сохраняют пропорции при смене темы, формата и сезона',async({page})=>{
  await page.goto(url('standings/all/aurora/league'))
  await ready(page)
  const report=await page.evaluate(async()=>{
    const errors=[]
    let strings=0
    const original=CanvasRenderingContext2D.prototype.fillText
    CanvasRenderingContext2D.prototype.fillText=function(value,...args){
      if(this.canvas.width===1600){
        const {a,d}=this.getTransform()
        if(Math.abs(a-d)>.0001)errors.push(value)
        strings++
      }
      return original.call(this,value,...args)
    }
    try{
      for(const s of seasons){
        const team=s.teams.find(t=>t.name==='Югра')
        for(const mode of ['standings','attendance']){
          const group=postGroups(s,mode)[0]
          const design=forChannel(postDefaults(s,team,mode,group,0),'league')
          for(const theme of ['ice','aurora','pulse']){
            design.theme=theme
            await makeCard(mode,design,s)
          }
          design.words.range='detail'
          design.words.title+=' за весь регулярный чемпионат'
          await makeCard(mode,design,s)
          await makeCard(mode,forChannel(design,'yugra'),s)
        }
      }
    }finally{CanvasRenderingContext2D.prototype.fillText=original}
    return {strings,errors}
  })
  expect(report.strings).toBeGreaterThan(1000)
  expect(report.errors).toEqual([])
})

test('По эмблеме открывается название, а столбец игр доступен в обеих половинах',async({page})=>{
  await page.setViewportSize({width:390,height:900})
  await page.goto(url('attendance/season/aurora/league'))
  await ready(page)
  const canvas=page.locator('#card-canvas')
  const {width}=await canvas.boundingBox()
  const click=(x,y)=>canvas.click({position:{x:x*width/800,y:y*width/800}})
  for(const x of [279,665]){
    await click(x,133)
    await expect(field(page,'col1')).toBeFocused()
  }
  await click(76,169)
  const first=rows(page).first()
  const team=first.locator('input[data-key$=c0]')
  await expect(team).toBeFocused()
  await team.fill('Клуб с длинным названием')
  await expect(first.locator('summary')).toContainText('Клуб с длинным названием')
  await expect(page.locator('.post-caption textarea')).toHaveValue(/Клуб с длинным названием/)
  await page.reload()
  await ready(page)
  await expect(first.locator('summary')).toContainText('Клуб с длинным названием')
})

test('Две выгрузки турнирной таблицы охватывают все клубы обоих сезонов без повторов',async({page})=>{
  for(const s of seasons){
    const team=s.teams.find(t=>t.name==='Югра')
    await page.goto(new URL('../dist/index.html#cards/'+s.id+'/'+team.code+'/standings/all/aurora/league',import.meta.url).href)
    await ready(page)
    const range=page.locator('#post-range')
    const ids=()=>rows(page).evaluateAll(list=>list.map(d=>d.id))
    const all=await ids()
    await range.selectOption('0')
    const first=await ids()
    await range.selectOption(String(first.length))
    const second=await ids()
    expect(first.length).toBe(second.length)
    expect([...first,...second]).toEqual(all)
  }
})

test('Посещаемость из протоколов, выбор месяца, места, сортировка и мобильный экран',async({page})=>{
  await page.goto(url('attendance/season/ice/league'))
  await ready(page)
  await neutralHeader(page)
  await expect(page.locator('#card-canvas')).toHaveAttribute('height','1600')
  await expect(field(page,'competition')).toHaveValue(tournament)
  const games=s.matches.filter(g=>g.home===yugra.name&&!g.technical&&Number.isInteger(g.attendance))
  const total=games.reduce((sum,g)=>sum+g.attendance,0)
  const id='r'+yugra.code+'c'
  await expect(field(page,id+1)).toHaveValue(String(games.length))
  const numeric=async key=>Number((await field(page,key).inputValue()).replace(/\s/g,''))
  expect(await numeric(id+2)).toBe(total)
  expect(await numeric(id+4)).toBe(Math.round(total/games.length))
  await page.locator('#post-sort').selectOption('1')
  const totals=await page.locator('input[data-key$=c2]').evaluateAll(nodes=>nodes.map(n=>+n.value.replace(/\s/g,'')))
  expect(totals).toEqual([...totals].sort((a,b)=>b-a))
  const count=await rows(page).count()
  await page.locator('#post-range').selectOption('top')
  await expect(rows(page)).toHaveCount(Math.min(10,count))
  await page.locator('#card-event').selectOption({index:1})
  await expect(field(page,'subtitle')).not.toHaveValue('Регулярный чемпионат · домашние матчи')
  for(const width of [320,390,760,761,830,960,1101,1280]){
    await page.setViewportSize({width,height:800})
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(width)
  }
  await expect(page.locator('#card-alert')).toBeEmpty()
})

test('Зоны посещаемости зависят только от рейтинга выбранного показателя и правок',async({page})=>{
  await page.goto(url('attendance/season/aurora/league'))
  await ready(page)
  const range=page.locator('#post-range')
  const caption=page.locator('.post-caption textarea')
  const ids=()=>rows(page).evaluateAll(list=>list.map(d=>d.id.slice('edit-row-r'.length)))
  const totals=s.teams.map(t=>{
    const games=s.matches.filter(g=>g.home===t.name&&!g.technical&&Number.isInteger(g.attendance))
    return {code:t.code,name:t.name,total:games.reduce((sum,g)=>sum+g.attendance,0),games:games.length}
  }).filter(t=>t.games).sort((a,b)=>b.total-a.total||a.name.localeCompare(b.name,'ru'))
  const order=totals.map(t=>t.code)
  await page.locator('#post-sort').selectOption('1')
  await ready(page)
  expect(await ids()).toEqual(order)
  await expect(caption).toHaveValue(/Зона плей-офф\n1\..*[\s\S]*Вне зоны плей-офф\n17\./)
  await range.selectOption('zone')
  await ready(page)
  expect(await ids()).toEqual(order.slice(0,16))
  await expect(caption).not.toHaveValue(/Вне зоны/)
  await range.selectOption('outside')
  await ready(page)
  expect(await ids()).toEqual(order.slice(16))
  await expect(caption).toHaveValue(/Вне зоны плей-офф\n17\./)
  await range.selectOption('detail')
  await ready(page)
  expect(await ids()).toEqual(order)
  expect(Number(await page.locator('#card-canvas').getAttribute('height'))).toBeGreaterThan(1600)
  await range.selectOption('full')
  await ready(page)
  const last=order.at(-1)
  await page.locator('#edit-row-r'+last+' summary').click()
  await field(page,'r'+last+'c2').fill('9 999 999')
  await field(page,'r'+last+'c2').blur()
  await ready(page)
  expect((await ids())[0]).toBe(last)
  await page.locator('#post-sort').selectOption('0')
  await ready(page)
  const average=totals.sort((a,b)=>b.total/b.games-a.total/a.games||a.name.localeCompare(b.name,'ru'))
  expect(await ids()).toEqual(average.map(t=>t.code))
  await channel(page,'yugra')
  await range.selectOption('outside')
  await ready(page)
  expect(await ids()).toEqual(average.slice(16).map(t=>t.code))
})

test('В «Графите» есть шкала пропущенных шайб, преимущество у меньшего значения',async({page})=>{
  await page.goto(url('stats'))
  await ready(page)
  await channel(page,'league')
  await page.locator('[data-theme=aurora]').click()
  await ready(page)
  await page.locator('#edit-stats summary').click()
  const sample=async(a,b)=>{
    await field(page,'home5').fill(a)
    await field(page,'away5').fill(b)
    await ready(page)
    return page.locator('#card-canvas').evaluate(c=>{
      const ctx=c.getContext('2d')
      return [[230,709],[570,709],[58,691],[678,691]].map(([x,y])=>ctx.getImageData(x*2,y*2,1,1).data[0])
    })
  }
  const home=await sample('60','90'),away=await sample('90','60')
  expect(home[0]).toBeGreaterThan(home[1])
  expect(home[2]).toBeGreaterThan(home[3])
  expect(away[0]).toBeLessThan(away[1])
  expect(away[2]).toBeLessThan(away[3])
  const tie=await sample('70','70')
  expect(tie[0]).toBe(tie[1])
  expect(tie[0]).toBeGreaterThan(100)
  const zero=await sample('0','7')
  expect(zero[2]).toBeGreaterThan(zero[3])
  expect((await sample('—','50'))[0]).toBeLessThan(100)
})

test('Итоги дня и календарь всей лиги, редактирование и часовые пояса',async({page})=>{
  await page.goto(url('results'))
  await ready(page)
  await expect(field(page,'zonePlacement')).toHaveCount(0)
  const last=s.matches[0]
  await expect(rows(page)).toHaveCount(s.matches.filter(m=>m.day===last.day).length)
  const key='g'+last.game+'c2'
  await expect(field(page,key)).toHaveValue(last.a+':'+last.b)
  await page.locator('#edit-row-g'+last.game+' summary').click()
  const before=await pixels(page)
  await field(page,key).fill('12:10')
  await ready(page)
  expect(await pixels(page)).not.toBe(before)
  await expect(page.locator('.post-caption textarea')).toHaveValue(/12:10/)
  await page.locator('[data-action=undo]').click()
  await expect(field(page,key)).toHaveValue(last.a+':'+last.b)
  await page.locator('.studio-modes a[href*="/fixtures"]').click()
  await ready(page)
  await expect(page.locator('#card-zone')).toHaveValue('2')
  await channel(page,'league')
  await expect(page.locator('#card-zone')).toHaveValue('0')
  await neutralHeader(page)
  await expect(field(page,'note')).toHaveValue('Время московское')
  await expect(field(page,'zonePlacement')).toHaveValue('footer')
  await field(page,'zonePlacement').selectOption('inline')
  await expect(field(page,'zone')).toHaveValue('МСК')
  await expect(page.locator('.post-caption textarea')).toHaveValue(/Время московское/)
  await page.reload()
  await ready(page)
  await expect(field(page,'zonePlacement')).toHaveValue('inline')
  await page.locator('#card-zone').selectOption('2')
  await expect(field(page,'zone')).toHaveValue('ЕКБ')
  await expect(field(page,'note')).toHaveValue('Время Екатеринбурга')
  await expect(field(page,'brand')).toHaveValue('Лучшая лига мира')
})

test('Игры дня — пояс по центру колонки или на одной линии со временем каждого матча',async({page})=>{
  await page.goto(url('fixtures'))
  await ready(page)
  const errors=await page.evaluate(async()=>{
    const s=seasons[0],team=s.teams.find(t=>t.name==='Югра')
    const group=postGroups(s,'fixtures')[0]
    const errors=[]
    const cx=t=>t.x+t.width/2,cy=t=>t.y+t.height/2
    for(const n of [1,3,4,8]){
      const games=Array.from({length:n},(_,i)=>({...group.games[0],game:i+1,time:i===1?'':'22:30'}))
      for(const channel of ['league','yugra']){
        const design=forChannel(postDefaults(s,team,'fixtures',{...group,games},channel==='league'?0:2),channel)
        for(const layout of ['footer','inline']){
          design.words.zonePlacement=layout
          const {targets}=await makeCard('fixtures',design,s,.5)
          const times=targets.filter(t=>t.key.endsWith('c2'))
          const note=targets.find(t=>t.key==='note')
          const zones=targets.filter(t=>t.key==='zone')
          if(times.length!==n)errors.push('Число матчей')
          if(layout==='footer'){
            if(!note||cx(note)!==400||times.some(t=>cx(t)!==cx(note))||zones.length)errors.push('Подпись')
          }else{
            const starts=times.filter(t=>design.words[t.key]!=='—')
            if(note||zones.length!==starts.length)errors.push('Лишняя пометка')
            starts.forEach((t,i)=>{
              const z=zones[i]
              if(!z||cy(t)!==cy(z)||t.x+t.width>=z.x||(t.x+z.x+z.width)/2!==400)errors.push(t.key)
            })
          }
        }
      }
    }
    return errors
  })
  expect(errors).toEqual([])
})

test('Оба канала работают с сериями, афишей, статистикой и сообщениями',async({page})=>{
  for(const mode of ['home','away','stats','periods','poster','info']){
    await page.goto(url(mode))
    await ready(page)
    await channel(page,'yugra')
    const before=await pixels(page)
    await channel(page,'league')
    expect(await pixels(page)).not.toBe(before)
    if(!['poster','info'].includes(mode))await expect(field(page,'competition')).toHaveValue(tournament)
    await neutralHeader(page)
    await expect(field(page,'brand')).toHaveValue('Лучшая лига мира')
    if(!['home','away'].includes(mode)){
      for(const theme of ['pulse','aurora','ice']){
        await page.locator('[data-theme='+theme+']').click()
        await ready(page)
        expect(await pixels(page)).toBeGreaterThan(50000)
        await neutralHeader(page)
      }
    }
  }
})
