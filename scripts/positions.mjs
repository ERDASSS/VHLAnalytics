import assert from 'node:assert/strict'

// Article 18, VHL regular season. Head-to-head totals use the whole tied group.
export function positions(teams, matches, winPoints=2) {
  const state = new Map(teams.map(t => [t.name, {
    points:0, gf:0, ga:0, w:0, otw:0, sw:0, games:0, opponents:new Map(), ranks:[]
  }]))
  const days = Map.groupBy([...matches].reverse(), m => m.day)
  for (const games of days.values()) {
    for (const {home,away,a,b,extra,technical} of games) {
      for (const [name,other,gf,ga] of [[home,away,a,b],[away,home,b,a]]) {
        const s = state.get(name)
        const victory=technical ? technical===name : gf>ga
        const points = victory ? (extra?2:winPoints) : extra ? 1 : 0
        s.points += points
        s.games++
        s.gf += gf
        s.ga += ga
        if (victory) s[extra === 'Б' ? 'sw' : extra === 'ОТ' ? 'otw' : 'w']++
        const h = s.opponents.get(other) ?? {points:0,diff:0,gf:0}
        h.points += points
        h.diff += gf - ga
        h.gf += gf
        s.opponents.set(other,h)
      }
    }
    const rows = [...state.values()]
    for (const s of rows) {
      let points = 0, diff = 0, scored = 0
      for (const [name,h] of s.opponents) {
        if (state.get(name).points !== s.points) continue
        points += h.points
        diff += h.diff
        scored += h.gf
      }
      s.criteria = [s.points,points,diff,scored,s.w,s.otw,s.sw,s.gf-s.ga,s.gf]
    }
    const compare = (a,b) => {
      for (let i=0;i<a.criteria.length;i++) {
        const d = b.criteria[i] - a.criteria[i]
        if (d) return d
      }
      return 0
    }
    rows.sort(compare)
    let rank = 1
    rows.forEach((s,i) => {
      if (i && compare(s,rows[i-1])) rank = i+1
      s.ranks.push(s.games ? rank : null)
    })
  }
  for (const t of teams) {
    const s = state.get(t.name)
    for (const key of ['games','points','w','otw','sw','gf','ga']) assert.equal(s[key], t.all[key], t.name+' · '+key+' '+s[key]+' vs '+t.all[key])
    t.ranks = s.ranks
    if (t.ranks.length) t.ranks[t.ranks.length-1] = t.all.rank
  }
  return [...days.keys()]
}
