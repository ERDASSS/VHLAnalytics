function chooseCrest(s:Season,current:string,offerName:boolean,apply:(name:string,rename:boolean)=>void){
  const teams=s.teams.map(t=>({name:t.name,league:'ВХЛ'}))
  const clubs=[...teams,...window.otherClubs].sort((a,b)=>a.name.localeCompare(b.name,'ru'))
  const leagues=['ВХЛ','КХЛ','МХЛ','Беларусь','Казахстан']
  const active=otherClubs.get(current)?.league??'ВХЛ'
  show(`<div class="crest-picker"><h2 id="modal-title">Эмблема клуба</h2>
    <div><input id="crest-search" type="search" aria-label="Поиск эмблемы" placeholder="Поиск по всем лигам" autocomplete="off">
    <select id="crest-league" aria-label="Лига">${leagues.map(l=>`<option ${l===active?'selected':''}>${l}</option>`).join('')}</select></div>
    ${offerName?'<label><input id="crest-rename" type="checkbox" checked> Заменить и название клуба</label>':''}
    <div class="crest-list"></div></div>`)
  const search=el<HTMLInputElement>('#crest-search'),league=el<HTMLSelectElement>('#crest-league')
  const list=el('.crest-list')
  const normalize=(text:string)=>text.toLowerCase().replace(/ё/g,'е').replace(/[-.\s]/g,'')
  function renderClubs(){
    const query=normalize(search.value)
    const matches=clubs.filter(c=>query?normalize(displayText(c.name)+' '+c.name).includes(query):c.league===league.value)
    list.innerHTML=matches.map(c=>`<button data-name="${escapeHtml(c.name)}" aria-pressed="${c.name===current}">
      ${clubEmblem(s,c.name)}<span>${h(c.name)}<small>${c.league}</small></span></button>`).join('')||'<p>Клуб не найден</p>'
    list.scrollTop=0
    loadEmblems(list)
  }
  search.oninput=renderClubs
  league.onchange=()=>{search.value='';renderClubs()}
  list.onclick=e=>{
    const name=(e.target as Element).closest('button')?.dataset.name
    if(!name)return
    modal.close()
    apply(name,offerName&&el<HTMLInputElement>('#crest-rename').checked)
  }
  renderClubs()
  if(!compact.matches)search.focus()
}
