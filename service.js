import {Readable} from 'node:stream'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {openAsBlob} from 'node:fs'
import {inflateRaw} from 'node:zlib'
import {epubCover} from './epub.js'
import {subtitleResponse} from './subtitles.js'
import {tmdbService} from './tmdb.js'
import {prepareAudio,preparedFile} from './playback.js'
import {scan} from './library.js'

const run=promisify(execFile)
const decompress=promisify(inflateRaw)
const inflate=async(blob,limit)=>decompress(new Uint8Array(await blob.arrayBuffer()),{maxOutputLength:limit})
const data=process.env.MEDIATEKAHOME||path.join(os.homedir(),'.mediateka')
await fs.mkdir(path.join(data,'cache'),{recursive:true})
const tmdb=tmdbService(data)
const config=path.join(data,'folders.json')
let roots=await fs.readFile(config,'utf8').then(JSON.parse,e=>{if(e.code==='ENOENT') return []; throw e})
let library=await scan(roots), busy=false
const mime={'.svg':'image/svg+xml','.html':'text/html; charset=utf-8','.css':'text/css','.js':'text/javascript','.jpg':'image/jpeg','.jpeg':'image/jpeg','.png':'image/png','.webp':'image/webp','.mp4':'video/mp4','.m4v':'video/mp4','.webm':'video/webm','.mov':'video/quicktime','.mkv':'video/x-matroska','.ogv':'video/ogg'}
let queue=Promise.resolve()
async function cover(item){
  if(item.art) return item.art
  const dest=path.join(data,'cache',item.id+'.jpg')
  const job=queue.then(async()=>{
    if(await fs.stat(dest).catch(()=>null)) return dest
    for(const time of ['15','0']){
      try { await run('ffmpeg',['-loglevel','error','-protocol_whitelist','file','-ss',time,'-i',item.file,'-frames:v','1','-vf','scale=640:-2:out_range=full','-pix_fmt','yuvj420p','-strict','unofficial','-y',dest],{timeout:12000}) } catch(e){if(time==='0'||e.code==='ENOENT')throw e;continue}
      if(await fs.stat(dest).catch(()=>null)) return dest
    }
    throw Error()
  })
  queue=job.catch(()=>{})
  return job
}
async function readBody(body){
  const chunks=[]
  let size=0
  for await(const chunk of body){
    const bytes=Buffer.from(chunk)
    if((size+=bytes.length)>16000)throw Error()
    chunks.push(bytes)
  }
  return JSON.parse(Buffer.concat(chunks).toString())
}
export async function respond({url,method,headers,body},chooseFolder){
  const fail=(status=400)=>new Response(null,{status})
  const json=value=>Response.json(value)
  try {
    const {pathname:p,searchParams:q}=new URL(url)
    if(p==='/tmdb'){
      if(method!=='POST'||headers.get('x-mediateka')!=='1')return fail(403)
      return await tmdb.handle(await readBody(body),library.files)
    }
    if(chooseFolder&&p==='/folders')return fail(404)
    if(p==='/folders'){
      const dir=path.resolve(q.get('dir')||os.homedir())
      const children=(await fs.readdir(dir,{withFileTypes:true})).filter(e=>e.isDirectory()&&!e.name.startsWith('.')).map(e=>({name:e.name,dir:path.join(dir,e.name)}))
      return json({dir,parent:path.dirname(dir),children})
    }
    if(p==='/library'){
      if(method==='POST'){
        if(headers.get('x-mediateka')!=='1'||busy) return fail(409)
        busy=true
        try{
          let {action,dir,type}=await readBody(body)
          if(action==='add'&&chooseFolder){
            dir=await chooseFolder()
            if(!dir)return fail(204)
          }
          let next=roots
          if(action==='add'){
            if(!['auto','series','movies','books'].includes(type)||!path.isAbsolute(dir)) return fail()
            const real=await fs.realpath(dir)
            await fs.readdir(real)
            next=[...roots.filter(r=>r.dir!==real),{dir:real,type}]
          }else if(action==='remove') next=roots.filter(r=>r.dir!==dir)
          else if(action!=='refresh') return fail()
          const updated=await scan(next)
          await fs.writeFile(config+'.tmp',JSON.stringify(next))
          await fs.rename(config+'.tmp',config)
          roots=next;library=updated
        }finally{busy=false}
      }
      return json({roots,metadata:await tmdb.restore(library.files),errors:library.errors,items:Array.from(library.files.values(),({file,art,subtitles,...item})=>({...item,hasCover:!!art||item.format==='EPUB'}))})
    }
    let file
    if(['/','/app.js','/theme.js','/watched.js','/calendar.js','/selection.js','/frames.js','/subtitles.js','/style.css','/cinema.svg','/tmdb.svg','/tmdb.js'].includes(p)){
      const name=p==='/'?'/index.html':p
      const bytes=await fs.readFile(new URL('./public'+name,import.meta.url))
      return new Response(method==='HEAD'?null:bytes,{headers:{
        'Content-Type':mime[path.extname(name)],
        'X-Content-Type-Options':'nosniff',
        'Content-Security-Policy':"default-src 'self'; img-src 'self' blob: https://image.tmdb.org; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'"
      }})
    }else{
      const item=library.files.get(q.get('id'))
      if(p==='/audio'&&item?.format==='MKV'){
        if(headers.get('x-mediateka')!=='1')return fail(403)
        return await prepareAudio(item,q.get('session'),method)
      }
      if(p==='/play'&&item&&q.has('session')){
        file=preparedFile(item,q.get('session'))
        if(!file)return fail(404)
      }
      if(p==='/subtitles'&&item&&!item.book)return await subtitleResponse(item,q)
      if(!item||!['/play','/cover','/poster','/backdrop'].includes(p)) return fail(404)
      if(p==='/poster'||p==='/backdrop'){
        file=await (p==='/poster'?tmdb.poster(item):tmdb.backdrop(item))
        if(!file)return fail(404)
      }else if(item.book){
        if(p==='/play')return fail(404)
        if(item.format==='EPUB'){
          const coverImage=await epubCover(await openAsBlob(item.file),inflate)
          if(coverImage){
            return new Response(method==='HEAD'?null:coverImage.bytes,{headers:{
              'Content-Type':coverImage.type,'Content-Length':String(coverImage.bytes.length)
            }})
          }
        }
        if(!item.art)return fail(404)
      }
      file??=p==='/play'?item.file:await cover(item)
    }
    const stat=await fs.stat(file),size=stat.size
    let start=0,end=size-1
    const result=new Headers({
      'Content-Type':mime[path.extname(file).toLowerCase()]||'application/octet-stream',
      'Accept-Ranges':'bytes','X-Content-Type-Options':'nosniff'
    })
    const range=headers.get('range')
    if(range){
      const m=/^bytes=(\d*)-(\d*)$/.exec(range)
      if(m){
        start=m[1]?Number(m[1]):Math.max(0,size-Number(m[2]))
        if(m[1]&&m[2]) end=Math.min(end,Number(m[2]))
      }
      if(!m||(!m[1]&&!m[2])||start>end)return new Response(null,{status:416,headers:{'Content-Range':'bytes */'+size}})
      result.set('Content-Range',`bytes ${start}-${end}/${size}`)
    }
    result.set('Content-Length',String(end-start+1))
    const stream=method==='HEAD'||!size?null:Readable.toWeb((await fs.open(file)).createReadStream({start,end}),{strategy:{highWaterMark:2}})
    return new Response(stream,{status:range?206:200,headers:result})
  }catch{return fail(404)}
}
