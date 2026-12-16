import {searchable,pickMovies} from './selection.js'
import {recordViewing,localDay,showCalendar} from './calendar.js'
import {watchList,watchedState,setupWatched} from './watched.js'
import {lookupTMDB,tmdbRequest,suggestTMDB,selectTMDB} from './tmdb.js'
import {setupSubtitles} from './subtitles.js'
import {captureFrame} from './frames.js'

const desktop=location.protocol==='mediateka:'
const offline=location.protocol==='file:'
const $=s=>document.querySelector(s)
const icons={settings:'M2 6h4m4 0h12M2 12h12m4 0h4M2 18h4m4 0h12M6 4h4v4H6zM14 10h4v4h-4zM6 16h4v4H6z',book:'M5 19V5a3 3 0 0 1 3-3h11v16H8a2 2 0 0 0 0 4h11M9 2v16',folder:'M2 5h8l2 3h10v12H2z M12 11v6m-3-3h6',movie:'M2 4h20v16H2z M2 9h20M8 4 5 9m9-5-3 5m9-5-3 5',tv:'M2 5h20v14H2zM8 22h8',arrow:'M4 20 20 4M4 4h16v16',play:'M6 4l13 8-13 8z'}
const icon=k=>'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true"><path d="'+icons[k]+'"/></svg>'
const esc=v=>String(v).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
const nav=[...document.querySelectorAll('nav button')],search=$('input[type=search]'), folders=$('#folders'),detail=$('#detail'),content=$('#content')
let page=0,groups=[],data,progress=JSON.parse(localStorage.progress||'{}'),saved=new Set(JSON.parse(localStorage.saved||'[]'))
const watched=watchList(localStorage)
const categories=['movie','tv','book']
const category=i=>i.book?'book':i.series?'tv':'movie'
const preferences=$('#preferences'),credential=$('#credential'),feedback=$('#feedback'),sync=$('#sync')
let sessionKey='',configured=false,generation=0
const metadata=new Map()
const titleKey=i=>JSON.stringify([i.series,i.title,i.year])
const metadataKey=i=>i.series?titleKey(i):'movie:'+i.id
const displayTitle=i=>i.tmdb?.title||i.title
// The standalone HTML has no filesystem service. Keep the token in memory only.
let dbPromise
async function browserRecord(key,value){
  dbPromise??=new Promise((resolve,reject)=>{
    const open=indexedDB.open('mediateka-tmdb',1)
    open.onupgradeneeded=()=>open.result.createObjectStore('metadata')
    open.onsuccess=()=>resolve(open.result)
    open.onerror=()=>reject(open.error)
  })
  const db=await dbPromise
  return new Promise((resolve,reject)=>{
    const tx=db.transaction('metadata',value?'readwrite':'readonly')
    const store=tx.objectStore('metadata')
    const request=value?store.put(value,key):store.get(key)
    tx.oncomplete=()=>resolve(value||request.result)
    tx.onabort=()=>reject(tx.error)
  })
}
const browserJobs=new Map()
async function browserLookup(item,tmdbId){
  const key=metadataKey(item)
  let info=tmdbId?null:await browserRecord(key).catch(()=>null)
  if(!tmdbId&&!info&&!item.series)info=await browserRecord(titleKey(item)).catch(()=>null)
  if(!info&&sessionKey){
    info=tmdbId?await selectTMDB(sessionKey,item.series,tmdbId):await lookupTMDB(sessionKey,item)
    if(info){
      if(/^\/[a-zA-Z0-9_-]+\.(jpg|png|webp)$/.test(info.poster)){
        try{
          const response=await fetch('https://image.tmdb.org/t/p/w500'+info.poster,{signal:AbortSignal.timeout(10000)})
          if(response.ok)info.image=await response.blob()
        }catch{}
      }
      if(tmdbId)await browserJobs.get(key)?.catch(()=>{})
      try{await browserRecord(key,info)}
      catch{if(tmdbId)throw Object.assign(Error(),{status:500});feedback.textContent='El navegador no ha podido guardar las fichas para la próxima sesión.'}
    }
  }
  return info
}
async function requestTMDB(action,item,options={}){
  if(offline){
    if(action==='suggest')return suggestTMDB(sessionKey,{series:item.series,title:options.query,year:options.year})
    if(action==='match')return browserLookup(item,options.tmdbId)
    if(action==='lookup'){
      const k=metadataKey(item)
      if(!browserJobs.has(k))browserJobs.set(k,browserLookup(item).finally(()=>browserJobs.delete(k)))
      return browserJobs.get(k)
    }
    if(action==='save'){
      const key=credential.value.trim()
      await tmdbRequest(key,'configuration')
      sessionKey=key
      localStorage.tmdbEnabled='1'
    }
    if(action==='remove'){sessionKey='';delete localStorage.tmdbEnabled}
    return {configured:!!sessionKey}
  }
  const response=await fetch('/tmdb',{method:'POST',headers:{'X-Mediateka':'1'},
    body:JSON.stringify({...options,action,id:item?.id,credential:action==='save'?credential.value.trim():undefined})})
  if(!response.ok)throw Object.assign(Error(),{status:response.status})
  return response.json()
}
function message(error){
  if([401,403].includes(error.status))return 'TMDB ha rechazado la credencial. Comprueba el token o la clave.'
  if(error.status===404)return 'Esa ficha ya no está disponible. Elige otra coincidencia.'
  if(error.status===429)return 'Límite de consultas de TMDB alcanzado. Vuelve a intentarlo más tarde.'
  if(error.status===500)return 'No se pudo acceder al almacenamiento local. Comprueba los permisos y el espacio disponible.'
  return 'No se pudo conectar con TMDB. Comprueba tu conexión e inténtalo de nuevo.'
}
async function configure(action){
  const buttons=preferences.querySelectorAll('form button')
  buttons.forEach(b=>b.disabled=true)
  feedback.textContent=action==='save'?'Validando credencial…':''
  try{
    const result=await requestTMDB(action)
    configured=result.configured
    $('#connection').textContent=configured?'Configurado':'Sin configurar'
    $('#disconnect').hidden=!configured
    credential.value=''
    if(action!=='status'){
      feedback.textContent=configured?'Credencial validada.':'Credencial eliminada.'
      metadata.clear()
      enrich()
    }
  }catch(error){feedback.textContent=message(error)}
  finally{buttons.forEach(b=>b.disabled=false)}
}
const theme=$('#theme')
theme.value=document.documentElement.style.colorScheme||'system'
theme.onchange=()=>{
  document.documentElement.style.colorScheme=theme.value==='system'?'':theme.value
  localStorage.setItem('theme',theme.value)
}
$('#settings').innerHTML=icon('settings')
$('#settings').onclick=()=>preferences.showModal()
preferences.onclose=()=>{credential.value=''}
$('#storage').textContent=offline?'La credencial dura una sesión. Las fichas se conservan en este navegador.':'La credencial se guarda sin cifrar en ~/.mediateka. Las fichas y carátulas descargadas se conservan en el equipo sin caducar.'
$('#connect').onsubmit=e=>{e.preventDefault();if(credential.value.trim())configure('save')}
$('#disconnect').onclick=()=>configure('remove')

const matcher=$('#matcher'),matchForm=$('#match-form'),suggestions=$('#suggestions'),matchStatus=$('#match-status')
let searchVersion=0,applying=false
matcher.oncancel=e=>{if(applying)e.preventDefault()}
matcher.onclose=()=>{searchVersion++;suggestions.replaceChildren()}

async function applyMatch(item,result){
  if(applying)return
  applying=true
  const controls=matcher.querySelectorAll('button,input')
  controls.forEach(el=>el.disabled=true)
  matchStatus.textContent='Guardando la ficha…'
  try{
    const info=await requestTMDB('match',item,{tmdbId:result.id})
    const k=metadataKey(item)
    metadata.set(k,info)
    for(const i of data.items){
      if(i.book||metadataKey(i)!==k)continue
      if(i.posterURL)URL.revokeObjectURL(i.posterURL)
      i.posterURL=null
      i.posterFailed=false
      i.tmdb=info
      showMetadata(i)
    }
    sync.textContent='Ficha guardada · '+info.title
    matcher.close()
    render()
  }catch(error){matchStatus.textContent=message(error)}
  finally{applying=false;controls.forEach(el=>el.disabled=false)}
}

async function findMatches(){
  const item=matcher.mediaItem
  const version=++searchVersion
  const query=$('#match-title').value.trim(),year=$('#match-year').value
  suggestions.replaceChildren()
  suggestions.scrollTop=0
  if(!query){matchStatus.textContent='Escribe un título para buscar.';return}
  matchStatus.textContent='Buscando en TMDB…'
  try{
    const results=await requestTMDB('suggest',item,{query,year})
    if(version!==searchVersion||!matcher.open)return
    matchStatus.textContent=results.length?'Selecciona una ficha para guardarla.':'Sin resultados. Prueba con otro título o deja el año en blanco.'
    for(const result of results){
      const button=document.createElement('button')
      const facts=[result.year,result.country,result.original!==result.title&&result.original,'TMDB #'+result.id].filter(Boolean)
      button.innerHTML='<span class="match-art">'+icon(category(item))+'</span><span>'+
        (result.id===item.tmdb?.id?'✓ Actual · ':'')+esc(result.title||result.original)+
        '<small>'+esc(facts.join(' · '))+'</small><small class="summary-text">'+esc(result.overview||'')+'</small></span>'
      if(/^\/[a-zA-Z0-9_-]+\.(jpg|png|webp)$/.test(result.poster)){
        const img=new Image()
        img.alt=''
        img.loading='lazy'
        img.src='https://image.tmdb.org/t/p/w185'+result.poster
        img.onerror=()=>{button.firstChild.innerHTML=icon(category(item))}
        button.firstChild.replaceChildren(img)
      }
      button.onclick=()=>applyMatch(item,result)
      suggestions.append(button)
    }
  }catch(error){if(version===searchVersion)matchStatus.textContent=message(error)}
}
matchForm.onsubmit=e=>{e.preventDefault();findMatches()}
function identify(item){
  if(!configured){preferences.showModal();return}
  matcher.mediaItem=item
  $('#match-for').textContent=item.series?'Se aplicará a todos los episodios de «'+item.title+'».':'Película · '+item.title
  $('#match-title').value=item.title
  $('#match-year').value=''
  matcher.showModal()
  $('#match-title').select()
  findMatches()
}

function showMetadata(i){
  const box=$('#info .metadata')
  if(!box||box.mediaItem!==i)return
  $('#title').textContent=displayTitle(i)
  document.title=displayTitle(i)+' · Mediateka'
  if(!i.book)$('#identify').textContent=!configured?'Configurar TMDB':i.tmdb?'Cambiar ficha de TMDB':'Buscar en TMDB'
  if(!i.series&&!i.book&&!$('video')?.error)$('#info .edition').textContent=label([i])
  const banner=$('#info .banner')
  if(banner)updateBanner(banner,i)
  box.replaceChildren()
  const m=i.tmdb
  if(!m)return
  const facts=document.createElement('div')
  facts.className='facts'
  facts.textContent=[!banner&&i.series&&m.year,!banner&&m.genres?.join(', '),!banner&&m.runtime&&m.runtime+' min',
    m.seasons&&m.seasons+(m.seasons===1?' temporada':' temporadas'),m.rating&&'★ '+m.rating+'/10','TMDB'].filter(Boolean).join(' · ')
  box.append(facts)
  if(m.original&&m.original!==m.title){
    const original=document.createElement('small')
    original.textContent='Título original · '+m.original
    box.append(original)
  }
  const overview=document.createElement('p')
  overview.textContent=m.overview||''
  box.append(overview)
}
async function enrich(){
  const current=++generation
  const pending=new Map()
  sync.textContent=''
  const useStored=configured||(offline&&localStorage.tmdbEnabled==='1')
  for(const i of data?.items||[]){
    if(i.book)continue
    const k=metadataKey(i)
    i.tmdb=useStored?metadata.get(k):null
    showMetadata(i)
    if(!useStored||metadata.has(k))continue
    if(!pending.has(k))pending.set(k,[])
    pending.get(k).push(i)
  }
  render()
  let done=0,misses=0
  for(const items of pending.values()){
    sync.textContent=(configured?'Consultando TMDB · ':'Leyendo fichas guardadas · ')+done+' de '+pending.size
    try{
      const k=metadataKey(items[0])
      if(metadata.has(k))continue
      const info=await requestTMDB('lookup',items[0])
      if(current!==generation)return
      if(metadata.has(k))continue
      metadata.set(k,info)
      if(!info)misses++
      for(const i of items){
        i.tmdb=info
        showMetadata(i)
        if(info)for(const button of cards.get(i)||[])button.refresh()
      }
      done++
    }catch(error){
      if(current!==generation)return
      sync.textContent=message(error)+(offline?' Vuelve a añadir la carpeta para reintentar.':' Usa «Volver a explorar» para reintentar.')
      if(search.value)render()
      return
    }
  }
  if(done){
    sync.textContent=(done-misses)+' fichas encontradas · '+misses+' sin coincidencia'
    if(search.value)render()
  }
}

function remotePoster(item){
  if(item.hasCover||item.posterFailed)return
  if(offline&&item.tmdb?.image instanceof Blob)return item.posterURL??=URL.createObjectURL(item.tmdb.image)
  const path=item.tmdb?.poster
  if(/^\/[a-zA-Z0-9_-]+\.(jpg|png|webp)$/.test(path))return offline?'https://image.tmdb.org/t/p/w500'+path:'/poster?id='+item.id+'&amp;tmdb='+Number(item.tmdb.id)
}
function coverURL(item){
  if(remotePoster(item))return remotePoster(item)
  if(item.epub)return null
  if(item.cover||offline)return item.cover
  return item.book&&!item.hasCover?null:'/cover?id='+item.id
}
function releaseItem(item){
  item.disposed=true
  if(item.posterURL)URL.revokeObjectURL(item.posterURL)
  if(item.url)URL.revokeObjectURL(item.url)
  if(item.cover)URL.revokeObjectURL(item.cover)
}
// Decode one video at a time, even when a whole shelf enters the viewport.
let frameQueue=Promise.resolve()
async function loadFrame(button,item){
  if(!button.isConnected||remotePoster(item))return
  const blob=await (item.frame??=captureFrame(offline?item.url:'/play?id='+item.id))
  if(!blob||item.disposed)return
  item.cover??=URL.createObjectURL(blob)
  if(!button.isConnected||remotePoster(item))return
  const img=new Image()
  img.alt=''
  img.src=item.cover
  button.querySelector('.poster').prepend(img)
}

const visibleCards=new IntersectionObserver(entries=>{
  for(const entry of entries){
    if(!entry.isIntersecting)continue
    const button=entry.target,item=button.mediaItem
    visibleCards.unobserve(button)
    if(item.book)loadBookCover(button,item)
    else frameQueue=frameQueue.then(()=>loadFrame(button,item)).catch(()=>{})
  }
},{rootMargin:'400px'})

// Share each extraction between the shelf and the detail page.
async function loadBookCover(container,item){
  if(!container.isConnected)return
  if(item.epub)item.extraction??=epubCover(item.epub).then(image=>{
    if(image&&!item.disposed){
      if(item.cover)URL.revokeObjectURL(item.cover)
      item.cover=URL.createObjectURL(new Blob([image.bytes],{type:image.type}))
    }
    item.epub=null
  })
  const poster=container.querySelector('.poster')
  await item.extraction
  if(item.cover&&poster.isConnected){
    const img=new Image()
    img.onerror=()=>img.remove()
    img.src=item.cover
    poster.append(img)
  }
}
function bindPoster(button,i){
  button.mediaItem=i
  const img=button.querySelector('img')
  if(img)img.onerror=()=>{
    if(!img.isConnected)return
    if(remotePoster(i)){
      i.posterFailed=true
      const local=coverURL(i)
      if(local){img.src=local;return}
    }
    img.remove()
    if(!i.book&&!i.hasCover&&!i.cover)visibleCards.observe(button)
  }
  if(i.epub||(!i.book&&!img))visibleCards.observe(button)
}

function calendarPoster(entry,match){
  const tile=document.createElement('span')
  tile.className='thumbnail'
  if(match){
    const item=match.group.find(i=>i.hasCover||remotePoster(i))||match.item
    tile.innerHTML=poster(item,false)
    bindPoster(tile,item)
  }else{
    tile.innerHTML='<div class="poster">'+icon(entry.episode?'tv':'movie')+'</div>'
  }
  return tile
}

function poster(i,showProgress=true){
  const src=coverURL(i)
  const percent=Math.min(100,progress[i.id]?.percent||0)
  const progressBar=showProgress&&!i.book&&!watched.seen(i.id)&&percent>0
    ? '<div class="poster-progress" style="--played:'+percent+'%" role="img" aria-label="'+Math.round(percent)+' % visto"></div>'
    : ''
  return '<div class="poster'+(i.book?' book':'')+'">'+icon(category(i))+(src?'<img loading="lazy" alt="" src="'+src+'">':'')+progressBar+'</div>'
}
const key=g=>g[0].series?g[0].title+'|'+g[0].year:g[0].id
const recent=g=>g.filter(i=>!watched.seen(i.id)&&progress[i.id]).sort((a,b)=>progress[b.id].date-progress[a.id].date)[0]
const label=g=>g[0].coverOnly?'Libro':g[0].series?g.length+' episodio'+(g.length===1?'':'s'):[g[0].tmdb?.year||g[0].year,g[0].format].filter(Boolean).join(' · ')
const sizeControl=$('#cover-size')
sizeControl.value=localStorage.getItem('coverSize')||'100'
function resizeCovers(){
  document.documentElement.style.setProperty('--cover-scale',sizeControl.value/100)
  $('#library-tools output').value=sizeControl.value+'%'
}
resizeCovers()
sizeControl.oninput=()=>{
  resizeCovers()
  localStorage.setItem('coverSize',sizeControl.value)
}
const surprisePage=6
let picks=[]
$('#surprise').onclick=()=>{
  picks=pickMovies(groups.map(g=>g[0]))
  go(surprisePage)
}
let calendarDate=new Date()
function go(n){
  if(n===5)calendarDate=new Date()
  page=n
  search.value=''
  render()
}
nav.forEach((el,n)=>el.onclick=()=>go(n))
search.oninput=render
const cards=new Map()
const preferredItem=g=>recent(g)||g.find(i=>watched.get(i.id)==='pending')||g.find(i=>!watched.seen(i.id))||g[0]
const progressMenu=$('#progress-menu')
function closeProgressMenu(){
  if(progressMenu.matches(':popover-open'))progressMenu.hidePopover()
}
window.addEventListener('scroll',closeProgressMenu)
window.addEventListener('resize',closeProgressMenu)
function showProgressMenu(event,group,card){
  const items=group.filter(item=>progress[item.id])
  if(!items.length)return
  event.preventDefault()
  closeProgressMenu()
  progressMenu.replaceChildren()
  function action(label,targets){
    const button=document.createElement('button')
    button.textContent=label
    button.onclick=()=>{
      closeProgressMenu()
      const next={...progress}
      for(const item of targets)delete next[item.id]
      try{localStorage.progress=JSON.stringify(next)}
      catch{alert('No se pudo borrar el progreso.');return}
      progress=next
      render()
      const matches=cards.get(preferredItem(group))
      const target=matches?.find(b=>b.resume===card.resume)||matches?.[0]
      target?.focus({preventScroll:true})
    }
    progressMenu.append(button)
  }
  const item=items.includes(card.mediaItem)?card.mediaItem:items[0]
  action(item.series?'Borrar progreso de '+item.episode:'Borrar progreso',[item])
  if(items.length>1)action('Borrar progreso de toda la serie',items)
  progressMenu.showPopover()
  const {clientX:x,clientY:y}=event
  const {width,height}=progressMenu.getBoundingClientRect()
  progressMenu.style.left=Math.max(0,Math.min(x,document.documentElement.clientWidth-width))+'px'
  progressMenu.style.top=Math.max(0,Math.min(y,innerHeight-height))+'px'
  progressMenu.firstChild.focus({preventScroll:true})
}
function quickActions(group,card){
  const overlay=document.createElement('div')
  overlay.className='quick-overlay'
  const bar=document.createElement('div')
  bar.className='quick-actions'
  bar.setAttribute('role','group')
  overlay.append(bar)
  const actions=[
    ['none','Sin marcar','M4 12h16'],
    ['pending','Pendiente','M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20M12 6v6l4 2'],
    ['seen',group[0].book?'Leído':'Vista','M2 12Q12 -3 22 12Q12 27 2 12ZM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6']
  ]
  for(const [value,label,path] of actions){
    const action=document.createElement('button')
    action.dataset.state=value
    action.setAttribute('aria-label',label)
    action.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="'+path+'"/></svg>'
    action.onclick=event=>{
      const previous=preferredItem(group)
      const wasResuming=!!recent(group)
      try{watched.mark(group,value)}
      catch{alert('No se pudo guardar el estado. Comprueba el espacio disponible.');return}
      if(previous===preferredItem(group)&&wasResuming===!!recent(group)){
        for(const entry of cards.get(previous)||[])entry.refresh()
        return
      }
      const keyboard=event.detail===0
      render()
      if(keyboard){
        const matches=[...content.querySelectorAll('.card')].filter(b=>b.groupKey===card.groupKey)
        const target=matches.find(b=>b.resume===card.resume)||matches[0]
        target?.parentElement.querySelector('[data-state="'+value+'"]').focus()
      }
    }
    bar.append(action)
  }
  return overlay
}
function shelf(title,list,resume=false){
  if(!list.length)return
  const grid=document.createElement('div')
  grid.className='grid'
  content.insertAdjacentHTML('beforeend','<h2>'+esc(title)+'</h2>')
  content.append(grid)
  for(const g of list){
    const i=preferredItem(g),button=document.createElement('button')
    const tile=document.createElement('div')
    tile.className='tile'
    if(!i.book)tile.oncontextmenu=event=>showProgressMenu(event,g,button)
    button.className='card'
    const overlay=quickActions(g,button)
    tile.append(button,overlay)
    if(!cards.has(i))cards.set(i,[])
    cards.get(i).push(button)
    button.refresh=()=>{
      visibleCards.unobserve(button)
      button.innerHTML=poster(i)+'<span>'+esc(displayTitle(i))+'</span><small>'+esc(resume&&i.series?i.episode:label(g))+'</small>'
      const {label:state,value,count}=watchedState(g,watched)
      const scope=i.series?'Serie completa':'Estado'
      overlay.firstChild.setAttribute('aria-label',scope+' · '+displayTitle(i)+' · '+state)
      for(const action of overlay.firstChild.children){
        action.setAttribute('aria-pressed',String(action.dataset.state===value))
      }
      if(value!=='none'){
        const badge=document.createElement('small')
        badge.className='watch-badge'+(value==='seen'?' complete':'')
        badge.textContent=(value==='seen'?'✓ ':'')+state+(i.series&&count?' · '+count+'/'+g.length:'')
        button.querySelector('.poster').append(badge)
      }
      bindPoster(button,i)
    }
    button.refresh()
    button.groupKey=key(g)
    button.resume=resume
    button.onclick=()=>{
      history.replaceState({page,picks:page===surprisePage?picks:undefined,query:search.value,y:scrollY,group:key(g),resume,top:button.getBoundingClientRect().top},'')
      openTitle(g,i)
    }
    grid.append(tile)
  }
}
function render(){
  closeProgressMenu()
  if(!data)return
  nav.forEach((el,n)=>el.classList.toggle('active',n===page))
  cards.clear()
  visibleCards.disconnect()
  content.replaceChildren()
  const hero=$('#hero'),query=searchable(search.value.trim())
  $('#library-tools').hidden=!groups.length||(page===5&&!query)
  $('#surprise').disabled=!groups.some(g=>category(g[0])==='movie')
  hero.replaceChildren()
  if(!groups.length&&!page&&!query){
    hero.innerHTML='<div class="intro"><h1>Tu cine<br><span>en casa</span></h1><p>Elige una carpeta para reunir tus películas, series y libros en Mediateka.</p><button class="primary">'+icon('folder')+' Añadir carpeta</button></div><div class="art" aria-hidden="true"></div>'
    hero.querySelector('button').onclick=manage
    content.innerHTML='<h2>Biblioteca</h2><div class="summary">'+categories.map((kind,n)=>'<button>'+icon(kind)+'<span>'+nav[n+1].textContent+'<small>00</small></span>'+icon('arrow')+'</button>').join('')+'</div>'
    content.querySelectorAll('button').forEach((el,n)=>el.onclick=()=>go(n+1))
  }else if(page===5&&!query){
    showCalendar(content,calendarDate,groups,displayTitle,calendarPoster,(group,item,date)=>{
      calendarDate=date
      history.replaceState({page,y:scrollY,calendarDate},'')
      openTitle(group,item)
    })
  }else if(page===surprisePage&&!query){
    const movies=new Map(groups.filter(g=>category(g[0])==='movie').map(g=>[g[0].id,g]))
    const selection=picks.map(id=>movies.get(id)).filter(Boolean)
    if(selection.length)shelf('Tu selección al azar',selection)
    else content.innerHTML='<h2>No quedan películas de esta selección.</h2>'
  }else if(query||page){
    const list=groups.filter(g=>query?[g[0].title,g[0].tmdb?.title,g[0].tmdb?.original].some(t=>searchable(t).includes(query)):page===4?saved.has(key(g)):category(g[0])===categories[page-1])
    shelf(query?'Resultados':nav[page].textContent,list)
    if(!list.length)content.innerHTML='<h2>'+ (query?'Sin resultados':page===4?'Guarda títulos desde su ficha para verlos aquí.':'Todavía no hay '+nav[page].textContent.toLowerCase())+'</h2>'
    if(!list.length&&!query&&page!==4){
      if(page===3)content.insertAdjacentHTML('beforeend','<p>Añade una carpeta con libros o imágenes de portadas. Mediateka busca la portada dentro de cada EPUB.</p>')
      const add=document.createElement('button')
      add.className='primary'
      add.innerHTML=icon('folder')+' Añadir carpeta'
      add.onclick=manage
      content.append(add)
    }
  }else{
    shelf('Seguir viendo',groups.filter(recent).sort((a,b)=>progress[recent(b).id].date-progress[recent(a).id].date),true)
    categories.forEach((kind,n)=>shelf(nav[n+1].textContent,groups.filter(g=>category(g[0])===kind)))
  }
  if(data.errors.length)content.insertAdjacentHTML('afterbegin','<p>No se pudo leer '+esc(data.errors.join(', '))+'</p>')
}
history.scrollRestoration='manual'
async function loadMKV(video,item,shouldPlay){
  const key=crypto.randomUUID()
  const query='?id='+item.id+'&session='+key
  const headers={'x-mediateka':'1'}
  const status=document.createElement('small')
  status.setAttribute('role','status')
  status.textContent='Preparando el audio del MKV…'
  video.after(status)
  video.controls=false
  const release=()=>{
    window.removeEventListener('pagehide',release)
    video.releaseAudio=null
    fetch('/audio'+query,{method:'DELETE',headers,keepalive:true}).catch(()=>{})
  }
  video.releaseAudio=release
  window.addEventListener('pagehide',release)
  const original=()=>{
    video.controls=true
    video.src='/play?id='+item.id
    release()
    if(shouldPlay())video.play().catch(()=>{})
  }
  const skip=document.createElement('button')
  skip.textContent='Reproducir original'
  skip.onclick=()=>{
    status.remove()
    original()
  }
  status.append(' ',skip)
  const result=await fetch('/audio'+query,{method:'POST',headers}).then(r=>r.json()).catch(()=>({error:'conversion'}))
  if(!video.releaseAudio)return
  if(result.error){
    status.textContent=({
      tools:'Para adaptar el audio de este MKV, instala FFmpeg y FFprobe.',
      space:'Falta espacio para preparar el audio. Se reproducirá el original.',
      conversion:'No se pudo adaptar el audio. Se reproducirá el original.'
    })[result.error]
  }else status.remove()
  if(!result.converted)return original()
  video.controls=true
  video.src='/play'+query
  if(shouldPlay())video.play().catch(()=>{})
}
async function browserBackdrop(item,info){
  const key='backdrop:'+(item.series?'tv:':'movie:')+info.id
  const saved=await browserRecord(key).catch(()=>null)
  if(saved)return saved.image
  let path=info.backdrop
  if(path===undefined&&sessionKey)path=(await selectTMDB(sessionKey,item.series,info.id)).backdrop
  if(!/^\/[a-zA-Z0-9_-]+\.(jpg|png|webp)$/.test(path))return
  const response=await fetch('https://image.tmdb.org/t/p/w1280'+path,{signal:AbortSignal.timeout(10000)})
  if(!response.ok)return
  const image=await response.blob()
  await browserRecord(key,{image}).catch(()=>{})
  return image
}
async function updateBanner(banner,item){
  const info=item.tmdb
  const facts=[info?.year||item.year,info?.genres?.slice(0,2).join(' · '),info?.runtime&&info.runtime+' min']
  banner.querySelector('.edition').textContent=[item.series&&item.episode,...facts].filter(Boolean).join(' · ')||item.format
  const img=new Image()
  img.alt=''
  banner.querySelector('.scenery').replaceChildren(img)
  const load=async source=>{
    if(!source||!img.isConnected)return false
    const url=typeof source==='string'?source:URL.createObjectURL(source)
    try{
      img.src=url
      await img.decode()
      img.classList.add('ready')
      return true
    }finally{if(typeof source!=='string')URL.revokeObjectURL(url)}
  }
  if(info?.id&&info.backdrop!==null){
    try{
      const source=offline?await browserBackdrop(item,info):'/backdrop?id='+item.id+'&tmdb='+info.id
      if(await load(source))return
    }catch{}
  }
  if(!img.isConnected)return
  try{
    const frame=await (item.frame??=captureFrame(offline?item.url:'/play?id='+item.id))
    await load(frame)
  }catch{}
}
function setupBanner(info,video,item){
  const banner=document.createElement('div')
  banner.className='banner'
  banner.innerHTML='<div class="scenery"></div><div class="headline"></div>'+
    '<div class="resume-info" hidden><div class="timeline"></div><div class="times"></div></div>'+
    '<div class="actions"><button class="start">'+icon('play')+'Reproducir</button><button class="restart" hidden>Desde el inicio</button></div>'
  const heading=banner.querySelector('.headline')
  heading.append(...info.querySelectorAll('.kind,#title,.edition'))
  info.prepend(banner)
  info.classList.add('preview')
  const start=banner.querySelector('.start'),restart=banner.querySelector('.restart')
  const savedProgress=progress[item.id]
  const resume=savedProgress?.time||0
  function showPlayer(){
    if(!banner.isConnected)return
    info.querySelector('.description').prepend(...heading.children)
    banner.remove()
    info.classList.remove('preview')
    info.querySelector('.edition').textContent=item.series?item.episode:label([item])
    showMetadata(item)
    video.focus({preventScroll:true})
  }
  function play(fromStart){
    showPlayer()
    if(fromStart){
      delete progress[item.id]
      localStorage.progress=JSON.stringify(progress)
      video.currentTime=0
    }
    if(video.src)video.play().catch(()=>{})
  }
  start.onclick=()=>play(false)
  restart.onclick=()=>play(true)
  video.addEventListener('play',showPlayer,{once:true})
  video.addEventListener('error',showPlayer,{once:true})
  const durationText=seconds=>{
    const minutes=Math.floor(seconds/60)
    return minutes?minutes+' min':Math.floor(seconds)+' s'
  }
  function updateTime(duration){
    const canResume=resume>0&&!watched.seen(item.id)&&Number.isFinite(duration)&&duration>resume
    start.lastChild.textContent=canResume?'Continuar':'Reproducir'
    restart.hidden=!canResume
    banner.querySelector('.resume-info').hidden=!canResume
    if(!canResume)return
    banner.querySelector('.timeline').style.setProperty('--played',100*resume/duration+'%')
    banner.querySelector('.times').innerHTML='<span>'+durationText(resume)+' vistos</span><span>Quedan '+durationText(duration-resume)+'</span>'
  }
  updateTime(100*resume/savedProgress?.percent)
  video.addEventListener('loadedmetadata',()=>updateTime(video.duration),{once:true})
  const refresh=()=>{
    if(!banner.isConnected||!resume)return
    updateTime(video.duration||100*resume/savedProgress.percent)
    if(video.readyState)video.currentTime=watched.seen(item.id)?0:resume
  }
  info.querySelector('#watch').addEventListener('click',refresh)
  info.querySelector('#watch').addEventListener('change',refresh)
}
function stopPlayer(){
  const video=$('#info video')
  if(!video)return
  video.pause()
  video.ontimeupdate?.()
  video.onended=video.ontimeupdate=video.onerror=video.onloadedmetadata=null
  video.removeAttribute('src')
  video.load()
  video.releaseAudio?.()
}
function openTitle(g,i,restore=false,autoplay=false){
  if(!restore){
    const url=offline?'#ficha':'#ficha/'+i.id
    // Changing episodes stays within the same visit to a series.
    if(detail.hidden)history.pushState({item:i.id},'',url)
    else history.replaceState({item:i.id},'',url)
  }
  stopPlayer()
  $('#library').hidden=true
  detail.hidden=false
  const info=$('#info')
  info.className=i.book?'reading':'watching'
  const media=i.book?poster(i):'<video controls playsinline preload="metadata"></video>'
  const kind=i.book?'Libro':i.series?'Serie':'Película'
  info.innerHTML='<div class="media">'+media+'</div><div class="description">'+
    '<div class="kind">'+kind+'</div><h1 id="title" tabindex="-1"></h1>'+
    '<p class="edition">'+esc(i.series?i.episode:label(g))+'</p><div class="synopsis"><div class="metadata"></div>'+
    '<div class="actions"><button id="save"></button></div></div>'+
    '<div id="watch"></div></div>'
  if(!i.book){
    const identifyButton=document.createElement('button')
    identifyButton.id='identify'
    identifyButton.onclick=()=>identify(i)
    info.querySelector('button').before(identifyButton)
  }
  info.querySelector('.metadata').mediaItem=i
  const video=info.querySelector('video'),save=$('#save')
  if(video&&!autoplay)setupBanner(info,video,i)
  showMetadata(i)
  const finish=setupWatched($('#watch'),g,i,watched,ep=>{
    openTitle(g,ep,false,true)
  })
  if(i.book){
    if(i.epub)loadBookCover(info,i)
    const img=info.querySelector('img')
    if(img)img.onerror=()=>img.remove()
  }else{
    let loggedDay
    function logPlayback(finished){
      if(!video.played.length)return
      const now=new Date(),day=localDay(now)
      if(!finished&&loggedDay===day)return
      loggedDay=day
      try{recordViewing(localStorage,i,now,finished)}
      catch{info.querySelector('.edition').textContent='No se pudo guardar el visionado en el calendario.'}
    }
    video.onended=()=>{logPlayback(true);finish()}
    video.onloadedmetadata=()=>{if(!watched.seen(i.id)&&progress[i.id]) video.currentTime=progress[i.id].time}
    video.onerror=()=>info.querySelector('.edition').textContent='No se pudo reproducir este archivo '+i.format+'. Comprueba la ruta y la compatibilidad del navegador con sus códecs.'
    video.ontimeupdate=()=>{
      if(info.classList.contains('preview')||!Number.isFinite(video.duration)||!video.currentTime)return
      if(!video.paused&&!video.seeking)logPlayback(false)
      if(video.ended||video.duration-video.currentTime<1)delete progress[i.id]
      else progress[i.id]={time:video.currentTime,percent:100*video.currentTime/video.duration,date:Date.now()}
      localStorage.progress=JSON.stringify(progress)
    }
    setupSubtitles(video,i,offline)
    if(!offline&&i.format==='MKV')loadMKV(video,i,()=>!info.classList.contains('preview'))
    else{
      video.src=offline?i.url:'/play?id='+i.id
      if(autoplay)video.play().catch(()=>{})
    }
  }
  const update=()=>save.textContent=saved.has(key(g))?'✓ En mi lista':'+ Mi lista'
  save.onclick=()=>{if(saved.has(key(g)))saved.delete(key(g));else saved.add(key(g));localStorage.saved=JSON.stringify([...saved]);update()}
  update()
  window.scrollTo(0,0)
  $('#title').focus({preventScroll:true})
}
function restorePage(){
  const state=history.state||{}
  const id=state.item||location.hash.match(/^#ficha\/([a-f0-9]{64})$/)?.[1]
  if(id){
    const group=groups.find(g=>g.some(i=>i.id===id))
    if(group){
      openTitle(group,group.find(i=>i.id===id),true)
      return
    }
    history.replaceState({},'',location.pathname+location.search)
  }
  stopPlayer()
  $('#info').replaceChildren()
  detail.hidden=true
  $('#library').hidden=false
  document.title='Mediateka'
  calendarDate=state.calendarDate||new Date()
  picks=state.picks||[]
  page=state.page??0
  search.value=state.query||''
  render()
  const card=[...content.querySelectorAll('.card')].find(b=>b.groupKey===state.group&&b.resume===state.resume)
  if(card){
    card.focus({preventScroll:true})
    window.scrollBy(0,card.getBoundingClientRect().top-state.top)
  }else window.scrollTo(0,state.y||0)
}
window.onpopstate=()=>{
  for(const dialog of document.querySelectorAll('dialog[open]'))dialog.close()
  restorePage()
}
for(const logo of document.querySelectorAll('.logo')){
  logo.onclick=()=>{
    if(detail.hidden)history.replaceState({},'',location.pathname+location.search)
    else history.pushState({},'',location.pathname+location.search)
    restorePage()
    $('#library .logo').focus({preventScroll:true})
  }
}
$('#back').onclick=()=>{
  if(history.state?.item)history.back()
  else{
    history.replaceState({},'',location.pathname+location.search)
    restorePage()
  }
}
document.addEventListener('keydown',event=>{
  if(event.key==='Escape'&&!event.repeat&&!detail.hidden&&!document.fullscreenElement&&!$('dialog[open]'))$('#back').click()
})
document.querySelectorAll('.close').forEach(b=>b.onclick=()=>b.parentElement.close())
async function load(change){
  if(!offline){
  const response=await fetch('/library',change?{method:'POST',headers:{'X-Mediateka':'1'},body:JSON.stringify(change)}:{})
  if(response.status===204)return false
  if(!response.ok)throw Error()
  const next=await response.json()
  data?.items.forEach(releaseItem)
  data=next
  metadata.clear()
  const stored=new Map(next.metadata)
  for(const item of data.items){
    if(item.book)continue
    const k=metadataKey(item)
    const source=stored.has(k)?k:titleKey(item)
    if(stored.has(source))metadata.set(k,stored.get(source))
  }
  }
  const map=new Map()
  for(const item of data.items){
    const k=key([item])
    if(!map.has(k))map.set(k,[])
    map.get(k).push(item)
  }
  groups=[...map.values()].map(g=>g.sort((a,b)=>a.season-b.season||a.number-b.number||a.episode.localeCompare(b.episode,'es',{numeric:true}))).sort((a,b)=>a[0].title.localeCompare(b[0].title,'es',{numeric:true}))
  enrich()
  return true
}
const status=$('#status'),input=$('#path')
async function browse(path=''){
  const r=await fetch('/folders?dir='+encodeURIComponent(path))
  if(!r.ok){status.textContent='No se puede abrir esa carpeta.';return}
  const {dir,parent,children}=await r.json()
  input.value=dir;status.textContent=''
  const dirs=$('#dirs')
  dirs.replaceChildren()
  for(const child of [{dir:parent,name:'↑ Carpeta superior'},...children]){
    const b=document.createElement('button')
    b.textContent=child.name
    b.onclick=()=>browse(child.dir)
    dirs.append(b)
  }
  dirs.scrollTop=0
}
async function change(action,dir){
  status.textContent='Actualizando biblioteca…'
  try{
    if(!await load({action,dir,type:$('#folders select').value})){status.textContent='';return}
    showRoots()
    status.textContent=data.items.length+' títulos encontrados. '+(data.errors.length?'Hay carpetas inaccesibles.':'')
    if(action==='add'&&data.items.length){folders.close();go($('#folders select').value==='books'?3:0)}
  }catch{status.textContent='No se pudo actualizar. Comprueba la ruta y los permisos.'}
}
function showRoots(){
  const roots=$('#roots')
  roots.replaceChildren()
  for(const r of data.roots){
    const row=document.createElement('div')
    row.className='row'
    row.innerHTML='<small>'+esc(r.dir)+'</small><button>Quitar</button>'
    row.querySelector('button').onclick=()=>change('remove',r.dir)
    roots.append(row)
  }
  if(data.roots.length){
    const b=document.createElement('button')
    b.textContent='Volver a explorar'
    b.onclick=()=>change('refresh')
    roots.append(b)
  }
}
function manage(){
  if(offline){picker.click();return}
  $('#folders select').value=page===3?'books':'auto'
  showRoots()
  status.textContent=''
  folders.showModal()
  if(!desktop)browse()
}
if(desktop){
  $('form').hidden=true
  $('form').style.display='none'
  $('#dirs').hidden=true
  $('#add').textContent='Elegir carpeta…'
}
$('#manage').innerHTML=icon('folder')
$('#manage').onclick=manage
$('form').onsubmit=e=>{e.preventDefault();browse(input.value)}
$('#add').onclick=()=>change('add',input.value)
const picker=document.createElement('input')
if(offline){
  data={items:[],errors:[],roots:[]}
  picker.type='file'
  picker.multiple=true
  picker.setAttribute('webkitdirectory','')
  $('#manage').title='Añadir carpeta'
  picker.onchange=()=>{
    const files=Array.from(picker.files)
    const type=page===3?'books':'auto'
    const directories=new Map()
    for(const file of files){
      const path=file.webkitRelativePath||file.name
      const dir=path.slice(0,path.lastIndexOf('/')+1)
      if(!directories.has(dir))directories.set(dir,{files:[],images:new Map(),hasBooks:false})
      const directory=directories.get(dir)
      directory.files.push(file)
      if(imageFile.test(file.name))directory.images.set(file.name.toLowerCase(),file)
      if(bookFile.test(file.name))directory.hasBooks=true
    }
    const items=new Map(data.items.map(i=>[i.id,i]))
    let count=0
    for(const {files,images,hasBooks} of directories.values()){
      const subtitles=groupSubtitles(files.map(f=>f.name))
      const byName=new Map(files.map(f=>[f.name,f]))
      for(const file of files){
        if(!accepts(file.name,type,hasBooks))continue
        const id=file.webkitRelativePath||file.name
        const art=imageFile.test(file.name)?file:findCover(file.name,images)
        const old=items.get(id)
        if(old)releaseItem(old)
        const info=describe(id,type)
        if(!info.book)info.subtitles=subtitles.get(file.name)?.map(name=>byName.get(name))
        items.set(id,{...info,id,hasCover:!!art,epub:/\.epub$/i.test(file.name)?file:null,format:file.name.split('.').pop().toUpperCase(),url:info.book?null:URL.createObjectURL(file),cover:art&&URL.createObjectURL(art)})
        count++
      }
    }
    picker.value=''
    if(!count){alert('No se encontraron títulos en esta carpeta.');return}
    data.items=[...items.values()]
    load()
    go(type==='books'?3:0)
  }
}
await configure('status')
await load()
if(history.state||location.hash.startsWith('#ficha'))restorePage()
