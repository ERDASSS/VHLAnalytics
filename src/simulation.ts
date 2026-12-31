const simulations=100_000

// Use only earlier results for each prediction, including the home-win benchmark.
function seasonElo(s:Season) {
  const ratings=new Map(s.teams.map(t=>[t.name,1500]))
  const games=new Map(s.teams.map(t=>[t.name,0]))
  const probability=(m:Meeting)=>1/(1+10**((ratings.get(m.away)!-ratings.get(m.home)!-35)/400))
  const ready=(m:Meeting)=>games.get(m.home)!>=10 && games.get(m.away)!>=10
  let wins=0, count=0, error=0, baseline=0
  for(const [i,m] of [...s.matches].reverse().entries()) {
    const p=probability(m), outcome=Number(m.technical?m.technical===m.home:m.a>m.b)
    if(ready(m)) {
      count++
      error+=(outcome-p)**2
      baseline+=(outcome-wins/i)**2
    }
    wins+=outcome
    const change=20*(outcome-p)
    ratings.set(m.home,ratings.get(m.home)!+change)
    ratings.set(m.away,ratings.get(m.away)!-change)
    for(const name of [m.home,m.away]) games.set(name,games.get(name)!+1)
  }
  return {probability,ready,count,error,baseline}
}

// Each draw is a complete calendar. Both sides of a game share one score.
function simulateSeason(s:Season) {
  const size=s.teams.length
  const index=new Map(s.teams.map((t,i)=>[t.name,i]))
  const elo=seasonElo(s)
  const calendar=s.upcoming.map(m=>({home:index.get(m.home)!,away:index.get(m.away)!,chance:elo.probability(m)}))
  const scores=s.matches.map(g=>({high:Math.max(g.a,g.b),low:Math.min(g.a,g.b),extra:g.extra}))
  const points=new Int32Array(size), goals=new Int32Array(size), diff=new Int32Array(size)
  const wins=new Int32Array(size), ot=new Int32Array(size), so=new Int32Array(size)
  const pairPoints=new Int32Array(size*size), pairGoals=new Int32Array(size*size)
  function record(w:number,l:number,high:number,low:number,extra:string) {
    points[w]+=2
    pairPoints[w*size+l]+=2
    if(extra) {
      points[l]++
      pairPoints[l*size+w]++
    }
    const kind=extra==='Б'?so:extra==='ОТ'?ot:wins
    kind[w]++
    goals[w]+=high
    goals[l]+=low
    diff[w]+=high-low
    diff[l]-=high-low
    pairGoals[w*size+l]+=high
    pairGoals[l*size+w]+=low
  }
  for(const g of s.matches) {
    const a=index.get(g.home)!, b=index.get(g.away)!
    if(g.a>g.b) record(a,b,g.a,g.b,g.extra)
    else record(b,a,g.b,g.a,g.extra)
  }
  const state=[points,goals,diff,wins,ot,so,pairPoints,pairGoals]
  const initial=state.map(arr=>arr.slice())
  const rows=s.teams.map(team=>({team,total:0,rankSum:0,places:Array<number>(size).fill(0),remaining:0}))
  for(const {home,away} of calendar) { rows[home].remaining++; rows[away].remaining++ }
  // Fixed seed keeps the probabilities stable when switching clubs or reopening a link.
  let seed=12731
  function random() { seed=seed*16807%2147483647; return seed/2147483647 }
  const order=s.teams.map((_,i)=>i)
  const direct=new Int32Array(size), directDiff=new Int32Array(size), directGoals=new Int32Array(size)
  const draw=new Float64Array(size)
  const cutoff:number[]=[]
  for(let n=0;n<simulations;n++) {
    state.forEach((v,i)=>v.set(initial[i]))
    for(const {home,away,chance} of calendar) {
      const homeWin=random()<chance
      const {high,low,extra}=scores[Math.floor(random()*scores.length)]
      record(homeWin?home:away,homeWin?away:home,high,low,extra)
    }
    // Same tied-group criteria as scripts/positions.mjs, with a draw only for exact ties.
    for(let i=0;i<size;i++) {
      direct[i]=directDiff[i]=directGoals[i]=0
      draw[i]=random()
      for(let j=0;j<size;j++) {
        if(i===j || points[i]!==points[j]) continue
        direct[i]+=pairPoints[i*size+j]
        directGoals[i]+=pairGoals[i*size+j]
        directDiff[i]+=pairGoals[i*size+j]-pairGoals[j*size+i]
      }
    }
    order.sort((a,b)=>points[b]-points[a] || direct[b]-direct[a] || directDiff[b]-directDiff[a] ||
      directGoals[b]-directGoals[a] || wins[b]-wins[a] || ot[b]-ot[a] || so[b]-so[a] ||
      diff[b]-diff[a] || goals[b]-goals[a] || draw[b]-draw[a])
    if(size>=16) cutoff.push(points[order[15]])
    order.forEach((i,j)=>{
      rows[i].total+=points[i]
      rows[i].rankSum+=j+1
      rows[i].places[j]++
    })
  }
  cutoff.sort((a,b)=>a-b)
  return {cutoff:cutoff.at(Math.floor(cutoff.length/2)),rows:rows.sort((a,b)=>a.rankSum-b.rankSum||b.total-a.total)}
}

type Projection=ReturnType<typeof simulateSeason>
type Prediction=Projection['rows'][number]
type ForecastSnapshot={
  runs:number, cutoff?:number,
  rows:(Omit<Prediction,'team'> & {code:string})[]
}

// Save just the club ID alongside the counters, without duplicating rosters.
function forecastSnapshot(s:Season):ForecastSnapshot {
  const {rows,cutoff}=simulateSeason(s)
  return {runs:simulations,cutoff,rows:rows.map(({team,...stats})=>({code:team.code,...stats}))}
}
