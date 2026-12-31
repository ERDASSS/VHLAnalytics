const stageOptions='<option value="">Все этапы</option><option value="regular">Регулярный чемпионат</option><option value="playoffs">Плей-офф</option>'
const inStage=(g:Meeting,value?:string)=>!value||(value==='playoffs')===!!g.round
function pairMeetings(a:Team,b:Team){
  const games=recentGames(a).filter(g=>g.home===b.name||g.away===b.name)
  const wins=games.filter(g=>won(a,g)).length
  const goals=games.reduce((v,g)=>v+(g.home===a.name?g.a:g.b),0)
  const total=games.reduce((v,g)=>v+g.a+g.b,0)
  return `<div class="pair-meetings"><div class="box-title"><h2>Личные встречи · ${season.label}</h2>
    <a class="map-jump" href="${seriesHref({s:season,t:a},{s:season,t:b})}">Вся история →</a></div>
    ${games.length?`<p class="analysis-note">Регулярный чемпионат и плей-офф · ${gameCount(games.length)}</p>
    <div class="split-head"><b>${h(a.name)}</b><b>${h(b.name)}</b></div>
    ${splitStat('Победы',wins,games.length-wins)}${splitStat('Шайбы',goals,total-goals)}`:'<small>Команды ещё не встречались.</small>'}</div>`
}
function trophyList(entries:Entry[]){
  return entries.filter(({s,t})=>champion(s,t)).map(({s})=>trophy(s)).join('')
}
function careerPlayoffs(entries:Entry[]){
  const records=entries.map(({s,t})=>playoffRecord(s,t)).filter(r=>r.games)
  const sum=(key:'games'|'wins'|'gf'|'ga')=>records.reduce((n,r)=>n+r[key],0)
  const wins=sum('wins'),games=sum('games'),gf=sum('gf'),ga=sum('ga')
  return [records.length,games,wins,games-wins,gf,ga,gf-ga,entries.filter(({s,t})=>champion(s,t)).length,
    games?100*wins/games:0,records.filter(r=>r.round===4).length]
}
type Playoffs = {
  id:string,champion?:string,teams:{name:string,code:string,players:Player[]}[],
  matches:(Game & {round:number})[],upcoming:(Fixture & {round:number})[]
}
const roundNames=['','1/8 финала','Четвертьфинал','Полуфинал','Финал']
const playoffHref=(s:Season,t?:Team,players=false)=>'#playoffs/'+s.id+(t?'/'+t.code:players?'/all':'')+(players?'/players':'')
const cupName=(s:Season)=>s.label<'2024/25'?'Кубок Петрова':'Кубок чемпиона России'
function trophy(s:Season){
  const title=cupName(s)+' · '+s.label
  return `<i class="cup cup-${s.label<'2024/25'?'petrov':'russia'}" role="img" aria-label="${title}" title="${title}"></i>`
}
const champion=(s:Season,t:Team)=>s.playoffs?.champion===t.name
const cupFor=(s:Season,t:Team)=>champion(s,t)?trophy(s):''
const allGames=(s:Season):Game[]=>s.playoffs?[...s.playoffs.matches,...s.matches]:s.matches
const recentGames=(t:Team,v:Venue='all')=>allGames(season).filter(g=>v!=='away'&&g.home===t.name||v!=='home'&&g.away===t.name)
const stageLabel=(g:Meeting)=>g.round?'Плей-офф · '+roundNames[g.round]:'Регулярный чемпионат'
const reportHref=(s:Season,g:Game)=>`https://vhlru.ru/report/${g.round?s.playoffs!.id:s.id}/?idgame=${g.game}`
function playoffRecord(s:Season,t:Team){
  const games=s.playoffs?.matches.filter(g=>g.home===t.name||g.away===t.name)??[]
  const wins=games.filter(g=>won(t,g)).length
  const gf=games.reduce((n,g)=>n+(g.home===t.name?g.a:g.b),0)
  const ga=games.reduce((n,g)=>n+(g.home===t.name?g.b:g.a),0)
  const round=games[0]?.round??0
  return {games:games.length,wins,gf,ga,round,stage:champion(s,t)?'Чемпион':roundNames[round]||'—'}
}
function stageSwitch(s:Season,post=false){
  return `<div class="stage-switch" role="navigation" aria-label="Этап сезона">
    <a href="#standings/${s.id}" ${post?'':'aria-current="page"'}>Регулярный чемпионат</a>
    <a href="${playoffHref(s)}" ${post?'aria-current="page"':''}>Плей-офф</a>
  </div>`
}
function playoffPage(root:HTMLElement,code?:string,players=false){
  const s=season,po=s.playoffs
  el('#club-title').innerHTML=`<h1>Плей-офф ВХЛ</h1>${stageSwitch(s,true)}`
  el<HTMLAnchorElement>('#source').href='https://vhlru.ru/calendar/'+(po?.id??s.id)+'/0/'
  if(!po?.teams.length){
    const previous=catalog.find(c=>c.label<s.label)
    root.innerHTML=`<article class="panel box"><div class="box-title"><h2>Плей-офф ${s.label} ещё не начался</h2></div>
      <p>Пары и результаты появятся после публикации календаря ВХЛ.</p>
      ${previous?`<a class="map-jump" href="#playoffs/${previous.id}">Плей-офф ${previous.label} →</a>`:''}</article>`
    return
  }
  const teams=po.teams.map(item=>({...s.teams.find(t=>t.name===item.name)!,players:item.players}))
  const team=(name:string)=>teams.find(t=>t.name===name)!
  const selected=teams.find(t=>t.code===code),champ=teams.find(t=>champion(s,t))
  const rows=teams.map(t=>({t,...playoffRecord(s,t)})).sort((a,b)=>b.round-a.round||b.wins-a.wins||a.t.all.rank-b.t.all.rank)
  const title=champ?'Победитель плей-офф':s.id==='872'?'Розыгрыш остановлен':'Розыгрыш продолжается'
  const note=champ?cupName(s):s.id==='872'?'Сезон завершён досрочно. Кубок не разыгран.':cupName(s)
  const stats=(t:Team)=>po.teams.find(p=>p.name===t.name)!
  root.innerHTML=`<article class="panel box po-intro">
    <div class="po-banner ${champ?'gold':''}">
      ${champ?logo(champ):''}<div><small>${title} · ${s.label}</small>
      <h2>${champ?h(champ.name):note}</h2><small>${champ?note+' · ':''}Всего в плей-офф — ${gameCount(po.matches.length)}</small></div>
      ${champ?trophy(s):''}
    </div>
    <div class="po-controls">
      <div class="stage-switch"><a href="${playoffHref(s,selected)}" ${players?'':'aria-current="page"'}>Серии и клубы</a>
      <a href="${playoffHref(s,selected,true)}" ${players?'aria-current="page"':''}>Игроки</a></div>
      <div class="club-controls"><select aria-label="Клуб в плей-офф" id="po-team">
      <option value="">Все клубы</option>${teams.map(t=>`<option value="${t.code}" ${selected===t?'selected':''}>${h(t.name)}</option>`).join('')}</select>
      ${selected?`<a class="map-jump" href="${clubHref(selected)}">Обзор клуба →</a>`:''}</div>
    </div>
  </article><div id="po-content"></div>`
  el('#po-team').onchange=e=>location.hash=playoffHref(s,teams.find(t=>t.code===(e.target as HTMLSelectElement).value),players)
  const content=el('#po-content')
  if(players){
    if(!(selected?[selected]:teams).some(t=>t.players.length)){
      content.innerHTML='<article class="panel box">Статистика игроков пока недоступна.</article>'
      return
    }
    const source='https://vhlru.ru/stats/players/'+po.id+'/'+(selected?'all/'+stats(selected).code+'/':'')
    statsPage(selected??null,content,{teams,source})
    return
  }
  const series=new Map<string,Meeting[]>()
  for(const g of [...po.matches,...po.upcoming]){
    if(selected&&g.home!==selected.name&&g.away!==selected.name)continue
    const key=[g.home,g.away].sort().join('|')
    if(!series.has(key))series.set(key,[])
    series.get(key)!.push(g)
  }
  const card=(games:Meeting[])=>{
    const first=games[0]
    const pair=[team(first.home),team(first.away)].sort((a,b)=>a.all.rank-b.all.rank)
    const wins=pair.map(t=>games.filter(g=>'a' in g&&won(t,g)).length)
    const pairHref=seriesHref({s,t:pair[0]},{s,t:pair[1]})
    return `<details class="po-pair" ${selected||first.round===4?'open':''}>
      <summary>${pair.map((t,i)=>`<span class="${wins[i]>wins[1-i]?'ahead':''}">${logo(t)}${h(t.name)}<b>${wins[i]}</b></span>`).join('')}
        ${comparisonBar(wins[0],wins[1])}<small>${gameCount(games.filter(g=>'a' in g).length)} · Матчи серии</small></summary>
      ${games.map(g=>{
        const text=`<small>${h(g.day)}</small><span>${h(g.home)} <b>${'a' in g?finalScore(g)+' '+h(g.extra):h(g.time||'—')}</b> ${h(g.away)}</span>`
        return g.game?externalLink('a' in g?reportHref(s,g):'https://online.vhlru.ru/online/'+g.game+'.html',text,'po-game'):`<div class="po-game">${text}</div>`
      }).join('')}
      <a class="series-link" href="${pairHref}">История встреч →</a>
    </details>`
  }
  const rounds=[4,3,2,1].map(n=>{
    const list=[...series.values()].filter(g=>g[0].round===n)
    return list.length?`<section class="po-round"><h3>${roundNames[n]}</h3><div>${list.map(card).join('')}</div></section>`:''
  }).join('')
  content.innerHTML=`<article class="panel box po-series">
    <div class="box-title"><h2>${selected?'Серии · '+h(selected.name):'Серии плей-офф'}</h2><small>Счёт по победам · выберите пару для просмотра матчей</small></div>
    ${rounds}</article>
    <article class="panel box"><div class="box-title"><h2>Статистика клубов · плей-офф</h2></div>
    <div class="scroll"><table class="analysis-table po-table"><thead><tr><th>Клуб</th><th>Стадия</th><th>Игры</th><th>Победы</th><th>Поражения</th><th>ЗШ</th><th>ПШ</th><th>+/−</th><th>% побед</th></tr></thead>
    <tbody>${rows.map(r=>`<tr class="${champ===r.t?'gold':selected===r.t?'chosen':''}"><td><a href="${playoffHref(s,r.t)}">${logo(r.t)}${h(r.t.name)}${cupFor(s,r.t)}</a></td><td>${r.stage}</td>
      <td>${r.games}</td><td>${r.wins}</td><td>${r.games-r.wins}</td><td>${r.gf}</td><td>${r.ga}</td><td>${signed(r.gf-r.ga)}</td><td>${format('winRate',100*r.wins/r.games)}</td></tr>`).join('')}</tbody></table></div>
    <small>Только игры плей-офф. Клубы сгруппированы по стадии и числу побед. Выберите клуб, чтобы посмотреть его серии.</small></article>`
}
