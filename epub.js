// Read just the ZIP directory, package metadata and cover. Never unpack to disk.
const utf8=new TextDecoder()
async function inflateBrowser(blob,limit){
  const reader=blob.stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader()
  const chunks=[]
  let size=0
  try{
    while(true){
      const {done,value}=await reader.read()
      if(done)break
      size+=value.length
      if(size>limit)throw Error('Entrada demasiado grande')
      chunks.push(value)
    }
    return new Uint8Array(await new Blob(chunks).arrayBuffer())
  }finally{await reader.cancel()}
}

async function archive(file,inflate){
  const view=async blob=>new DataView(await blob.arrayBuffer())
  const tail=await view(file.slice(-65557))
  let end=tail.byteLength-22
  while(end>=0 && tail.getUint32(end,true)!==0x06054b50)end--
  if(end<0)throw Error('ZIP incompleto')
  const start=tail.getUint32(end+16,true),size=tail.getUint32(end+12,true)
  if(size>8*1024*1024||start+size>file.size)throw Error('Directorio ZIP inválido')
  const index=await view(file.slice(start,start+size))
  const entries=new Map()
  for(let p=0;p<size;){
    if(index.getUint32(p,true)!==0x02014b50)throw Error('Entrada inválida')
    const length=index.getUint16(p+28,true)
    const name=utf8.decode(new Uint8Array(index.buffer,p+46,length))
    entries.set(name,p)
    p+=46+length+index.getUint16(p+30,true)+index.getUint16(p+32,true)
  }
  async function read(name,limit){
    const p=entries.get(name)
    if(p===undefined||index.getUint16(p+8,true)&1)return
    const method=index.getUint16(p+10,true),length=index.getUint32(p+20,true)
    if(length>limit||index.getUint32(p+24,true)>limit)return
    const offset=index.getUint32(p+42,true)
    const header=await view(file.slice(offset,offset+30))
    if(header.getUint32(0,true)!==0x04034b50)return
    const data=offset+30+header.getUint16(26,true)+header.getUint16(28,true)
    const blob=file.slice(data,data+length)
    if(method===0)return new Uint8Array(await blob.arrayBuffer())
    if(method===8)return inflate(blob,limit)
  }
  return {names:[...entries.keys()],read,xml:async name=>utf8.decode(await read(name,2*1024*1024))}
}

// Only attribute values are needed. Do not render markup or follow external URLs.
function elements(xml,tag){
  const result=[]
  for(const [,name,attrs] of xml.replace(/<!--[\s\S]*?-->/g,'').matchAll(/<(?:[\w.-]+:)?([\w-]+)\s+([^<>]*)>/g)){
    if(name!==tag)continue
    const item=Object.create(null)
    for(const [,key,,value] of attrs.matchAll(/([\w:-]+)\s*=\s*(["'])(.*?)\2/gs)){
      item[key]=value.replaceAll('&amp;','&')
    }
    result.push(item)
  }
  return result
}
function resolveEntry(base,href){
  if(!href)return
  const url=new URL(href,new URL(base,'https://epub.invalid/'))
  if(url.origin==='https://epub.invalid')return decodeURIComponent(url.pathname.slice(1))
}
function imageType(bytes){
  if(bytes[0]===255&&bytes[1]===216&&bytes[2]===255)return 'image/jpeg'
  if(bytes[0]===137&&utf8.decode(bytes.subarray(1,4))==='PNG')return 'image/png'
  if(utf8.decode(bytes.subarray(0,4))==='GIF8')return 'image/gif'
  if(utf8.decode(bytes.subarray(0,4))==='RIFF'&&utf8.decode(bytes.subarray(8,12))==='WEBP')return 'image/webp'
}

export async function epubCover(file,inflate=inflateBrowser){
  try{
    const zip=await archive(file,inflate)
    const container=await zip.xml('META-INF/container.xml')
    const opf=elements(container,'rootfile')[0]?.['full-path']||zip.names.find(n=>/\.opf$/i.test(n))
    const xml=await zip.xml(opf)
    const items=elements(xml,'item')
    const id=elements(xml,'meta').find(m=>m.name==='cover')?.content
    const image=items.find(i=>i.properties?.split(/\s+/).includes('cover-image'))
      ||items.find(i=>id&&i.id===id)
    const guide=elements(xml,'reference').find(r=>r.type==='cover')
    const first=elements(xml,'itemref')[0]?.idref
    const page=items.find(i=>first&&i.id===first)
    const candidates=[image?.href,guide?.href,items.find(i=>i.id==='cover')?.href,page?.href]
    const named=zip.names.find(n=>/(^|\/)(cover|portada|frontcover)([-_ ]?image)?\.(jpe?g|png|gif|webp)$/i.test(n))
    const paths=new Set(candidates.filter(Boolean).map(href=>resolveEntry(opf,href)))
    if(named)paths.add(named)
    for(let path of paths){
      if(/\.(x?html?|svg)$/i.test(path)){
        const html=await zip.xml(path)
        const svg=elements(html,'image')[0]
        path=resolveEntry(path,elements(html,'img')[0]?.src||svg?.['xlink:href']||svg?.href)
      }
      const bytes=await zip.read(path,20*1024*1024)
      const type=bytes&&imageType(bytes)
      if(type)return {bytes,type}
    }
  }catch{
    // Missing, protected or invalid content leaves the external cover available.
  }
}
