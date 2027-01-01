type OtherClub={name:string,league:string,file:string}
interface Window {otherClubs:OtherClub[]}
const otherClubs=new Map(window.otherClubs.map(c=>[c.name,c]))
const outsideGames=(s:Season)=>showOutside?s.outside?.games??[]:[]
function calendarStages(id:string,includeOutside:boolean){
  if(!includeOutside&&!season.playoffs)return ''
  const stages=season.playoffs?stageOptions:'<option value="">Все этапы</option><option value="regular">Регулярный чемпионат</option>'
  return `<select id="${id}" aria-label="Этап турнира">${stages}${includeOutside?'<option value="outside">Вне ВХЛ</option>':''}</select>`
}
function crestPath(s:Season,name:string){
  const current=s.teams.find(t=>t.name===name)
  const other=otherClubs.get(name)
  if(!current&&other)return 'other-clubs/'+other.file
  const team=current??seasons.flatMap(y=>y.teams).find(t=>t.name===name)
  const file=team&&clubLogoFile(team)
  return file?'logos/'+file:''
}
function clubEmblem(s:Season,name:string){
  const path=crestPath(s,name)
  if(!path)return `<span class="logo initial">${h(name.slice(0,1))}</span>`
  return window.cardArtIndex?.[path]
    ?`<img class="logo" alt="" data-crest="${escapeHtml(path)}">`
    :`<img class="logo" alt="" src="${escapeHtml(path)}">`
}
// The hosted bundle serves each additional emblem as one range in snapshot.js.
function loadEmblems(root:Element){
  for(const image of root.querySelectorAll<HTMLImageElement>('img[data-crest]')){
    const path=image.dataset.crest!
    delete image.dataset.crest
    void cardPicture(path).then(pic=>image.src=pic.src).catch(()=>image.hidden=true)
  }
}
function outsideDetails(g:Meeting,selected?:Team){
  const participants=season.teams.filter(t=>t.name===g.home||t.name===g.away)
  const club=selected??participants.find(t=>t.name==='Югра')??participants.find(t=>t.name===g.home)??participants[0]
  const team=(name:string)=>`<div>${clubEmblem(season,name)}<b>${h(name)}</b><small>${h(otherClubs.get(name)?.league??'ВХЛ')}</small></div>`
  const day=postDate(season,g)
  const played='a' in g
  show(`<div class="outside-info">
    <small>Вне ВХЛ · ${h(postDay(season,g))}${played&&g.time?' · '+h(g.time)+' МСК':''}</small>
    <h2 id="modal-title">${h(g.tournament!)}</h2>
    <div class="outside-teams">${team(g.home)}
      <div><strong>${played?finalScore(g):h(g.time||'—')}</strong><small>${played?h(g.extra||(g.a===g.b?'Ничья':'')):g.time?'МСК':''}</small></div>
      ${team(g.away)}</div>
    <a class="map-jump" href="${cardsHref(club,'poster',fixtureKey(club,g))}">Афиша матча</a>
    <a class="map-jump" href="${cardsHref(club,played?'results':'fixtures',day+'-ext')}">${played?'Итоги дня':'Игры дня'}</a>
    <a class="map-jump" href="${cardsHref(club,'stats',fixtureKey(club,g))}">Статистика до матча</a>
    <p>${externalLink(g.source||season.outside!.url,'Источник матча ↗')}</p>
  </div>`)
  loadEmblems(modal)
  modal.querySelectorAll<HTMLAnchorElement>('.outside-info .map-jump').forEach(a=>a.onclick=()=>modal.close())
}
function bindOutside(root:Element,selected?:Team){
  loadEmblems(root)
  root.querySelectorAll<HTMLButtonElement>('[data-outside]').forEach(button=>{
    button.onclick=()=>outsideDetails(season.outside!.games[Number(button.dataset.outside)],selected)
  })
}
