export function searchable(text){
  return (text??'').toLowerCase().normalize('NFD').replace(/\p{M}/gu,'')
}

export function pickMovies(movies){
  const pool=[],seen=new Set()
  for(const item of movies){
    if(item.book||item.series)continue
    const id=item.tmdb?.id??JSON.stringify([item.title.trim().toLowerCase().normalize(),String(item.year||'')])
    if(seen.has(id))continue
    seen.add(id)
    pool.push(item.id)
  }
  const picks=[]
  while(pool.length && picks.length<10){
    const index=Math.floor(Math.random()*pool.length)
    picks.push(pool[index])
    pool[index]=pool.at(-1)
    pool.pop()
  }
  return picks
}
