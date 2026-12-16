import fs from 'node:fs/promises'
import path from 'node:path'
import {createHash,randomUUID} from 'node:crypto'
import {lookupTMDB,tmdbRequest,suggestTMDB,selectTMDB} from './public/tmdb.js'

async function save(file,value){
  const tmp=file+'.'+randomUUID()
  try{
    await fs.writeFile(tmp,value,{flag:'wx',mode:0o600})
    await fs.rename(tmp,file)
  }finally{await fs.rm(tmp,{force:true})}
}

export function tmdbService(data){
  const file=path.join(data,'tmdb.key')
  const pending=new Map()
  const directory=path.join(data,'metadata')
  const hash=value=>createHash('sha256').update(value).digest('hex')
  const keyOf=item=>JSON.stringify([item.series,item.title,item.year])
  const selectionKey=item=>item.series?keyOf(item):'movie:'+item.id
  const record=key=>path.join(directory,hash(key)+'.json')
  const legacy=key=>path.join(data,'cache','tmdb-'+hash(key)+'.json')

  async function read(file){
    try{return JSON.parse(await fs.readFile(file,'utf8'))}
    catch(error){
      if(error.code!=='ENOENT'&&!(error instanceof SyntaxError))throw error
    }
  }
  async function stored(key){
    const info=await read(record(key))
    if(info?.id)return info
    const old=await read(legacy(key))
    // Preserve matches from earlier versions, even after their old expiry date.
    if(old?.info?.id){
      await fs.mkdir(directory,{recursive:true})
      await save(record(key),JSON.stringify(old.info))
      return old.info
    }
    if(old?.expires>Date.now()&&old.info===null)return null
  }
  async function restore(files){
    if(!await fs.stat(file).catch(()=>null))return []
    const keys=new Set()
    for(const item of files.values())if(!item.book){
      keys.add(keyOf(item))
      keys.add(selectionKey(item))
    }
    const entries=[]
    const iterator=keys.values()
    async function worker(){
      for(const key of iterator){
        const info=await stored(key).catch(()=>undefined)
        if(info!==undefined)entries.push([key,info])
      }
    }
    await Promise.all(Array.from({length:Math.min(8,keys.size)},worker))
    return entries
  }

  const downloads=new Map()
  async function imageFile(poster,size='w500'){
    if(!/^\/[a-zA-Z0-9_-]+\.(jpg|png|webp)$/.test(poster))return
    const dest=path.join(directory,hash(size==='w500'?poster:size+poster)+path.extname(poster))
    if(await fs.stat(dest).catch(()=>null))return dest
    if(!downloads.has(dest)){
      const job=async()=>{
        const response=await fetch('https://image.tmdb.org/t/p/'+size+poster,{
          signal:AbortSignal.timeout(10000),redirect:'error'
        })
        if(!response.ok||!/^image\/(jpeg|png|webp)\b/.test(response.headers.get('content-type')))return
        const bytes=Buffer.from(await response.arrayBuffer())
        if(!bytes.length)return
        await save(dest,bytes)
        return dest
      }
      downloads.set(dest,job().finally(()=>downloads.delete(dest)))
    }
    return downloads.get(dest)
  }
  async function currentInfo(item){
    if(!item.series){
      const selected=await read(record(selectionKey(item)))
      if(selected?.id)return selected
    }
    return stored(keyOf(item))
  }
  async function poster(item){
    if(!item||item.book||!await fs.stat(file).catch(()=>null))return
    const info=await currentInfo(item)
    return imageFile(info?.poster)
  }
  async function backdrop(item){
    if(!item||item.book||!await fs.stat(file).catch(()=>null))return
    const info=await currentInfo(item)
    if(!info?.id)return
    let image=info.backdrop
    // Older matches lack artwork data. Cache by TMDB id without rewriting manual matches.
    if(image===undefined){
      const cache=record('backdrop:'+(item.series?'tv:':'movie:')+info.id)
      const saved=await read(cache)
      if(saved)image=saved.image
      else{
        const credential=await fs.readFile(file,'utf8')
        image=(await selectTMDB(credential,item.series,info.id)).backdrop
        await save(cache,JSON.stringify({image}))
      }
    }
    return imageFile(image,'w1280')
  }
  async function persist(key,info){
    await fs.mkdir(directory,{recursive:true})
    await save(record(key),JSON.stringify(info))
    await imageFile(info.poster).catch(()=>{})
    return info
  }
  async function lookup(credential,item){
    const key=keyOf(item)
    const existing=await currentInfo(item)
    if(existing!==undefined)return existing
    if(!pending.has(key)){
      const job=lookupTMDB(credential,item).then(async info=>{
        if(info)return persist(key,info)
        await save(legacy(key),JSON.stringify({info,expires:Date.now()+86400000}))
        return info
      }).finally(()=>pending.delete(key))
      pending.set(key,job)
    }
    return pending.get(key)
  }
  async function handle({action,credential,id,query,year,tmdbId},files){
    const fail=status=>new Response(null,{status})
    try{
      if(action==='remove'){
        await fs.rm(file,{force:true})
        return Response.json({configured:false})
      }
      if(action==='save'){
        if(typeof credential!=='string'||!credential.trim()||credential.length>4096)return fail(400)
        await tmdbRequest(credential.trim(),'configuration')
        await save(file,credential.trim())
        return Response.json({configured:true})
      }
      const key=await fs.readFile(file,'utf8').catch(error=>{
        if(error.code==='ENOENT')return ''
        throw error
      })
      if(action==='status')return Response.json({configured:!!key})
      const item=files.get(id)
      if(!item||item.book)return fail(400)
      if(!key)return fail(401)
      if(action==='lookup')return Response.json(await lookup(key,item))
      if(action==='suggest'){
        if(typeof query!=='string'||!query.trim()||query.length>250||
          (year!==undefined&&year!==''&&!/^\d{4}$/.test(year)))return fail(400)
        return Response.json(await suggestTMDB(key,{series:item.series,title:query.trim(),year}))
      }
      if(action==='match'&&Number.isSafeInteger(tmdbId)&&tmdbId>0){
        const info=await selectTMDB(key,item.series,tmdbId)
        const local=selectionKey(item)
        // Let any automatic lookup finish before committing the user's choice.
        await pending.get(local)?.catch(()=>{})
        return Response.json(await persist(local,info))
      }
      return fail(400)
    }catch(error){
      return fail([401,403,404,429].includes(error.status)?error.status:['EACCES','ENOSPC','EROFS','EPERM'].includes(error.code)?500:502)
    }
  }
  return {handle,restore,poster,backdrop}
}
