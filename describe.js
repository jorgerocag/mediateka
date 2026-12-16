const bookFile=/\.(epub|pdf|mobi|azw3?|fb2|cbz|cbr)$/i
const imageFile=/\.(png|jpe?g|webp)$/i
const videoFile=/\.(mp4|m4v|mov|webm|mkv|avi|ogv|mpeg|mpg|ts|wmv)$/i

export function accepts(name,type,hasBooks){
  if(type==='books')return bookFile.test(name)||(!hasBooks&&imageFile.test(name))
  return videoFile.test(name)||(type==='auto'&&bookFile.test(name))
}

export function findCover(name,images){
  const stem=name.toLowerCase().replace(/\.[^.]+$/,'')
  const candidates=[stem,stem+'-poster','poster','folder']
  if(bookFile.test(name)) candidates.splice(2,0,'cover','portada')
  for(const base of candidates){
    for(const ext of ['.jpg','.jpeg','.png','.webp']){
      const image=images.get(base+ext)
      if(image)return image
    }
  }
}

export function describe(file, type) {
  const parts=file.split(/[\\/]/)
  const name = parts.pop().replace(/\.[^.]+$/,'').replace(/[._]+/g,' ')
  if(type==='books'||bookFile.test(file)){
    const title=imageFile.test(file)&&/^(cover|poster|portada|folder)$/i.test(name)
      ? parts.pop()||name : name
    return {title:title.trim(),book:true,coverOnly:imageFile.test(file),series:false}
  }
  const ep = /\b(?:s(\d{1,2})\s*e(\d{1,3})|(\d{1,2})x(\d{1,3}))\b/i.exec(name)
  const clean = s => s.split(/\b(?:2160p|1080p|720p|480p|bluray|web[- ]?dl|x26[45])\b/i)[0].replace(/[ (\[\-]+$/,'').trim()
  const base = clean(ep ? name.slice(0,ep.index) : name)
  const year = base.match(/[(\[]?((?:19|20)\d{2})[)\]]?$/)
  const series = type==='series' || (type==='auto' && !!ep)
  let folder = parts.pop() || ''
  const seasonFolder=/^(?:season|temporada|s)\s*(\d+)$/i.exec(folder)
  if(seasonFolder)folder=parts.pop() || ''
  const season=Number(ep?.[1]||ep?.[3]||seasonFolder?.[1]||0)
  const title = (series && !ep ? folder : clean(base.slice(0,year?.index)) || (series && folder) || base) || name
  return {title,year:year?.[1]||'',series,episode:series && ep ? 'T'+Number(ep[1]||ep[3])+' · E'+Number(ep[2]||ep[4])+' '+clean(name.slice(ep.index+ep[0].length)).replace(/^[- ]+/,'') : name,season,special:series&&season===0&&!!(ep||seasonFolder),number:Number(ep?.[2]||ep?.[4]||0)}
}


export {bookFile,imageFile}

// Assign each sidecar to the longest matching video name in this folder.
export function groupSubtitles(names){
  const stem=name=>name.normalize('NFC').toLowerCase().replace(/\.[^.]+$/,'')
  const videos=names.filter(name=>videoFile.test(name)).sort((a,b)=>b.length-a.length)
  const groups=new Map()
  for(const name of names){
    if(!/\.srt$/i.test(name)||name.startsWith('.'))continue
    const base=stem(name)
    const match=videos.find(candidate=>{
      const key=stem(candidate)
      return base===key||(base.startsWith(key)&&/^[. _\-[(]/.test(base.slice(key.length)))
    })
    const video=match||(videos.length===1?videos[0]:null)
    if(!video)continue
    if(!groups.has(video))groups.set(video,[])
    groups.get(video).push(name)
  }
  for(const list of groups.values())list.sort((a,b)=>a.localeCompare(b,'es',{numeric:true}))
  return groups
}
