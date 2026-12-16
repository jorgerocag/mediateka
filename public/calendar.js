export function localDay(date){
  const pair=n=>String(n).padStart(2,'0')
  return date.getFullYear()+'-'+pair(date.getMonth()+1)+'-'+pair(date.getDate())
}

export function monthDays(date){
  const year=date.getFullYear(),month=date.getMonth()
  const count=new Date(year,month+1,0).getDate()
  return Array.from({length:count},(_,i)=>new Date(year,month,i+1))
}

export function dayEntries(storage,day){
  try{return JSON.parse(storage['viewings:'+day]||'[]')}
  catch{return []}
}

// One entry per file and local day, independent of resume and manual marks.
export function recordViewing(storage,item,date,finished){
  const day=localDay(date)
  const entries=dayEntries(storage,day)
  const entry=entries.find(e=>e.id===item.id)
  if(entry){
    if(!finished||entry.finished)return
    entry.finished=true
  }else{
    const {id,title,episode,series,year}=item
    entries.push({id,title,episode:series?episode:null,...(series?{season:item.season,number:item.number}:{}),year,finished})
  }
  storage['viewings:'+day]=JSON.stringify(entries)
}

export function dailyPosters(entries,library){
  const titles=new Map()
  for(const entry of entries){
    const match=library.get(entry.id)
    const item=match?.item||entry
    const key=item.series||entry.episode?JSON.stringify([item.title,item.year||'']):item.id
    if(!titles.has(key)||(!titles.get(key).match&&match))titles.set(key,{entry,match})
  }
  return [...titles.values()]
}

export function viewingLabel(entry,item){
  if(!entry.episode&&!item?.series)return 'Película'
  for(const source of [item,entry]){
    if(source?.number>0 && source.season>=0)return 'Temporada '+Number(source.season)+', capítulo '+Number(source.number)
  }
  for(const name of [entry.episode,item?.episode]){
    const match=/(?:^|[^a-z0-9])(?:[st](\d+)\s*·?\s*e(\d+)|(\d+)x(\d+))/i.exec(name)
    if(match)return 'Temporada '+Number(match[1]||match[3])+', capítulo '+Number(match[2]||match[4])
  }
  return 'Episodio'
}

export function showCalendar(container,selected,groups,displayTitle,calendarPoster,open){
  const library=new Map()
  for(const group of groups)for(const item of group)library.set(item.id,{item,group})
  container.innerHTML=`
    <div class="month"><h2 aria-live="polite"></h2>
      <button aria-label="Mes anterior">←</button><button>Hoy</button><button aria-label="Mes siguiente">→</button>
    </div>
    <div class="calendar">
      <div class="days"></div>
      <section aria-live="polite"><h3></h3><div class="viewings"></div></section>
    </div>`
  const days=container.querySelector('.days')
  const list=container.querySelector('.viewings')
  const [prev,today,next]=container.querySelectorAll('.month button')
  prev.onclick=()=>draw(new Date(selected.getFullYear(),selected.getMonth()-1,1))
  next.onclick=()=>draw(new Date(selected.getFullYear(),selected.getMonth()+1,1))
  today.onclick=()=>draw(new Date())
  function select(date){
    selected=date
    for(const button of days.querySelectorAll('button')){
      button.setAttribute('aria-pressed',String(button.dataset.day===localDay(date)))
    }
    container.querySelector('h3').textContent=date.toLocaleDateString('es-ES',{weekday:'long',day:'numeric',month:'long'})
    list.replaceChildren()
    const entries=dayEntries(localStorage,localDay(date))
    if(!entries.length)list.textContent='Sin visionados este día.'
    for(const entry of entries){
      const match=library.get(entry.id)
      const row=document.createElement(match?'button':'div')
      const status=document.createElement('small')
      row.textContent=match?displayTitle(match.item):entry.title
      status.textContent=[viewingLabel(entry,match?.item),entry.year,entry.finished?'Finalizado':'Parcial',!match&&'Fuera de la biblioteca'].filter(Boolean).join(' · ')
      row.append(status)
      if(match)row.onclick=()=>open(match.group,match.item,selected)
      list.append(row)
    }
  }
  function draw(date){
    container.querySelector('h2').textContent=date.toLocaleDateString('es-ES',{month:'long',year:'numeric'})
    days.replaceChildren()
    for(const name of ['L','M','X','J','V','S','D']){
      const label=document.createElement('span')
      label.textContent=name
      days.append(label)
    }
    const now=localDay(new Date())
    for(const day of monthDays(date)){
      const button=document.createElement('button')
      const key=localDay(day),entries=dayEntries(localStorage,key),count=entries.length
      button.dataset.day=key
      button.textContent=day.getDate()
      if(day.getDate()===1)button.style.gridColumnStart=(day.getDay()||7)
      if(key===now)button.setAttribute('aria-current','date')
      button.setAttribute('aria-label',day.toLocaleDateString('es-ES',{dateStyle:'long'})+', '+count+' visionado'+(count===1?'':'s'))
      if(count){
        const badge=document.createElement('span')
        badge.className='day-count'
        badge.textContent=count
        const strip=document.createElement('span')
        strip.className='day-posters'
        strip.setAttribute('aria-hidden','true')
        const posters=dailyPosters(entries,library)
        const titles=posters.map(({entry,match})=>match?displayTitle(match.item):entry.title)
        button.title=titles.join(' · ')
        button.setAttribute('aria-label',button.getAttribute('aria-label')+', '+button.title)
        for(const {entry,match} of posters.slice(0,2))strip.append(calendarPoster(entry,match))
        if(posters.length>2){
          const more=document.createElement('span')
          more.className='more-titles'
          more.textContent='+'+(posters.length-2)
          strip.append(more)
        }
        button.append(badge,strip)
      }
      button.onclick=()=>select(day)
      days.append(button)
    }
    select(date)
  }
  draw(selected)
}
