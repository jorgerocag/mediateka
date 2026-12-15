function decodeSubtitles(bytes){
  const prefix=new Uint8Array(bytes,0,Math.min(2,bytes.byteLength))
  if(prefix[0]===255&&prefix[1]===254)return new TextDecoder('utf-16le').decode(bytes)
  if(prefix[0]===254&&prefix[1]===255)return new TextDecoder('utf-16be').decode(bytes)
  try{return new TextDecoder('utf-8',{fatal:true}).decode(bytes)}
  catch{return new TextDecoder('windows-1252').decode(bytes)}
}

export function parseSrt(bytes){
  const seconds=stamp=>{
    const [h,m,s]=stamp.replace(',','.').split(':').map(Number)
    return h*3600+m*60+s
  }
  const cues=[]
  for(const block of decodeSubtitles(bytes).replace(/\r\n?/g,'\n').trim().split(/\n[ \t]*\n+/)){
    const lines=block.split('\n')
    if(/^\s*\d+\s*$/.test(lines[0]))lines.shift()
    const match=/^\s*(\d+:[0-5]\d:[0-5]\d[,.]\d{1,3})\s*-->\s*(\d+:[0-5]\d:[0-5]\d[,.]\d{1,3})/.exec(lines.shift())
    if(!match)continue
    const start=seconds(match[1]),end=seconds(match[2])
    const text=lines.join('\n').replace(/<\/?font\b[^>]*>/gi,'').trim()
    if(text&&Number.isFinite(end)&&start<end)cues.push({start,end,text})
  }
  return cues
}

export function setupSubtitles(video,item,offline){
  const controls=document.createElement('div')
  controls.className='subtitles'
  controls.innerHTML='<label>Subtítulos <select><option>Desactivados</option></select></label><button type="button">Añadir .srt</button><input type="file" accept=".srt" hidden><small role="status"></small>'
  video.after(controls)
  const select=controls.querySelector('select'),picker=controls.querySelector('input'),status=controls.querySelector('small')
  const entries=[null]
  const add=entry=>{
    entries.push(entry)
    select.add(new Option(entry.label))
  }
  const addFile=file=>add({label:file.name,read:async()=>{
    if(file.size>8*1024*1024)throw Error()
    return file.arrayBuffer()
  }})
  function nativeTracks(){
    for(const track of video.textTracks){
      if(!['subtitles','captions'].includes(track.kind)||entries.some(e=>e?.track===track))continue
      add({label:track.label||track.language||'Integrados',track})
    }
  }
  video.textTracks.onaddtrack=nativeTracks
  video.textTracks.onchange=()=>{
    nativeTracks()
    const active=entries.findIndex(e=>e?.track?.mode==='showing')
    if(active>0)select.selectedIndex=active
    else if(entries[select.selectedIndex]?.track)select.selectedIndex=0
  }
  nativeTracks()
  let revision=0
  select.onchange=async()=>{
    const choice=entries[select.selectedIndex],current=++revision
    status.textContent=''
    for(const entry of entries)if(entry?.track)entry.track.mode='disabled'
    if(!choice)return
    if(!choice.track){
      status.textContent='Cargando subtítulos…'
      try{
        const cues=parseSrt(await choice.read())
        if(current!==revision||!video.isConnected)return
        if(!cues.length)throw Error()
        choice.track=video.addTextTrack('subtitles',choice.label)
        for(const cue of cues)choice.track.addCue(new VTTCue(cue.start,cue.end,cue.text))
      }catch{
        if(current!==revision)return
        status.textContent='No se pudo leer esta pista. Prueba con otro archivo .srt.'
        select.selectedIndex=0
        return
      }
    }
    status.textContent=''
    choice.track.mode='showing'
  }
  controls.querySelector('button').onclick=()=>picker.click()
  picker.onchange=()=>{
    const file=picker.files[0]
    if(!file)return
    addFile(file)
    picker.value=''
    select.selectedIndex=entries.length-1
    select.onchange()
  }
  if(offline){
    for(const file of item.subtitles||[])addFile(file)
    return
  }
  const url='/subtitles?id='+item.id
  fetch(url).then(response=>response.json()).then(({tracks,unavailable})=>{
    if(!video.isConnected)return
    tracks.forEach(({label,id})=>add({label,read:async()=>{
      const response=await fetch(url+'&track='+encodeURIComponent(id))
      if(!response.ok)throw Error()
      return response.arrayBuffer()
    }}))
    if(unavailable&&!tracks.length&&!revision)status.textContent='Para detectar más pistas integradas se necesitan FFmpeg y FFprobe.'
  }).catch(()=>{if(!revision)status.textContent='No se pudieron buscar subtítulos. Puedes añadir un .srt.'})
}
