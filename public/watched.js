// Older profiles only recorded completed IDs. Unmarked items have no entry.
export function watchList(storage){
  let states=storage.watchStates
    ?new Map(JSON.parse(storage.watchStates))
    :new Map(JSON.parse(storage.watched||'[]').map(id=>[id,'seen']))
  return {
    get:id=>states.get(id)||'none',
    seen:id=>states.get(id)==='seen',
    mark(items,value){
      const next=new Map(states)
      for(const {id} of items){
        if(value==='none')next.delete(id)
        else next.set(id,value)
      }
      storage.watchStates=JSON.stringify([...next])
      states=next
    }
  }
}

export function watchedState(items,watched){
  let count=0,pending=0
  for(const item of items){
    const value=watched.get(item.id)
    if(value==='seen')count++
    if(value==='pending')pending++
  }
  const total=items.length
  const value=count===total?'seen':pending===total?'pending':count||pending?'mixed':'none'
  const label=value==='seen'?(items[0].book?'Leído':'Vista'):
    value==='pending'?'Pendiente':count?'En curso':pending?pending+' pendiente'+(pending===1?'':'s'):'Sin marcar'
  return {count,pending,value,label}
}

export function seasonsOf(items){
  const seasons=new Map()
  for(const item of items){
    const season=item.special?0:item.season||null
    if(!seasons.has(season))seasons.set(season,[])
    seasons.get(season).push(item)
  }
  return seasons
}

export function setupWatched(container,items,current,watched,play){
  const refresh=[]
  const notice=document.createElement('small')
  notice.setAttribute('role','status')
  function mark(scope,value){
    try{watched.mark(scope,value)}
    catch{
      notice.textContent='No se pudo guardar el estado. Comprueba el espacio disponible.'
      return
    }
    notice.textContent=''
    for(const update of refresh)update()
  }

  function controls(scope,title,level){
    const row=document.createElement('div')
    row.className='watch-controls '+level
    row.setAttribute('role','group')
    row.setAttribute('aria-label',title)
    const done=current.book?'Leído':'Vista'
    row.innerHTML='<div><b></b><small></small></div><div class="choices"><button data-state="none">Sin marcar</button><button data-state="pending">Pendiente</button><button data-state="seen">'+done+'</button></div>'
    row.querySelector('b').textContent=title
    const buttons=row.querySelectorAll('button')
    for(const button of buttons)button.onclick=()=>mark(scope,button.dataset.state)
    refresh.push(()=>{
      const {count,pending,value}=watchedState(scope,watched)
      for(const button of buttons)button.setAttribute('aria-pressed',String(value===button.dataset.state))
      if(current.series)row.querySelector('small').textContent=count+' de '+scope.length+' vistos'+
        (pending?' · '+pending+' pendiente'+(pending===1?'':'s'):'')
    })
    return row
  }

  container.append(controls(items,current.series?'Serie completa':current.book?'Lectura':'Película','overall'),notice)
  if(current.series){
    const section=document.createElement('section')
    section.setAttribute('aria-label','Episodios')
    section.innerHTML='<h2>Episodios</h2>'
    for(const [number,episodes] of seasonsOf(items)){
      const name=number===null?'Sin temporada':number===0?'Especiales':'Temporada '+number
      section.append(controls(episodes,name,'season'))
      for(const ep of episodes){
        const row=document.createElement('div')
        row.className='episode'
        const select=document.createElement('button')
        if(ep===current)select.setAttribute('aria-current','true')
        select.textContent=(ep===current?'▶ ':'')+ep.episode
        select.onclick=()=>play(ep)
        const toggle=document.createElement('select')
        toggle.className='episode-state'
        toggle.setAttribute('aria-label','Estado · '+name+' · '+ep.episode)
        toggle.innerHTML='<option value="none">Sin marcar</option><option value="pending">Pendiente</option><option value="seen">✓ Visto</option>'
        toggle.onchange=()=>{mark([ep],toggle.value);toggle.value=watched.get(ep.id)}
        refresh.push(()=>{
          toggle.value=watched.get(ep.id)
          toggle.classList.toggle('seen',watched.seen(ep.id))
        })
        row.append(select,toggle)
        section.append(row)
      }
    }
    container.append(section)
  }
  for(const update of refresh)update()
  return ()=>{if(!watched.seen(current.id))mark([current],'seen')}
}
