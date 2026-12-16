import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import path from 'node:path'
import os from 'node:os'
import {lookupTMDB} from './public/tmdb.js'

test('TMDB valida, conserva la clave anterior, protege la configuración y reutiliza fichas de series',async t=>{
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'mediateka-tmdb-'))
  t.after(()=>fs.rm(dir,{recursive:true,force:true}))
  process.env.MEDIATEKAHOME=path.join(dir,'.mediateka')
  const {respond}=await import('./service.js')
  const request=(body,route='tmdb',header='1')=>respond(new Request('mediateka://app/'+route,{
    method:'POST',headers:{'X-Mediateka':header},body:JSON.stringify(body)
  }))
  const routes=[]
  t.mock.method(globalThis,'fetch',async(url,{headers})=>{
    if(headers.Authorization!=='Bearer prueba')return new Response(null,{status:401})
    routes.push(url.pathname)
    assert.equal(url.origin,'https://api.themoviedb.org')
    assert.equal(url.searchParams.get('language'),'es-ES')
    if(url.pathname==='/3/configuration')return Response.json({})
    if(url.pathname==='/3/search/tv'){
      assert.equal(url.searchParams.get('query'),'Órbita')
      assert.equal(url.searchParams.get('first_air_date_year'),'2020')
      return Response.json({results:[{name:'Orbita',id:41,first_air_date:'2020-03-01'}]})
    }
    return Response.json({name:'Órbita',number_of_seasons:2,overview:'Serie de prueba',poster_path:'/serie.jpg'})
  })
  const save={action:'save',credential:'prueba'}
  assert.equal((await request(save,'tmdb','0')).status,403)
  assert.deepEqual(await (await request(save)).json(),{configured:true})
  assert.equal((await request({...save,credential:'otra'})).status,401)
  assert.deepEqual(await (await request({action:'status'})).json(),{configured:true})
  if(process.platform!=='win32')assert.equal((await fs.stat(path.join(process.env.MEDIATEKAHOME,'tmdb.key'))).mode&0o777,0o600)
  for(const name of ['Órbita (2020) S01E01.mp4','Órbita (2020) S01E02.mp4','Libro.pdf'])await fs.writeFile(path.join(dir,name),'')
  const {items}=await (await request({action:'add',type:'auto',dir},'library')).json()
  assert.equal(items.length,3)
  for(const {id,book} of items){
    const res=await request({action:'lookup',id})
    if(book){assert.equal(res.status,400);continue}
    const info=await res.json()
    assert.equal(info.seasons,2)
    assert.equal(info.poster,'/serie.jpg')
  }
  assert.deepEqual(routes,['/3/configuration','/3/search/tv','/3/tv/41'])
  assert.deepEqual(await (await request({action:'remove'})).json(),{configured:false})
  assert.equal((await request({action:'lookup',id:items.find(i=>!i.book).id})).status,401)
})

test('Películas con clave v3, título original y año, sin asignar resultados ajenos',async t=>{
  const key='a'.repeat(32)
  t.mock.method(globalThis,'fetch',async(url,{headers})=>{
    assert.equal(url.searchParams.get('api_key'),key)
    assert.equal(headers.Authorization,undefined)
    if(url.pathname==='/3/search/movie'){
      assert.equal(url.searchParams.get('primary_release_year'),'2021')
      return Response.json({results:[
        {id:1,title:'Dune',release_date:'1984-01-01'},
        {id:2,title:'Duna',original_title:'Dune',release_date:'2021-01-01'}
      ]})
    }
    assert.equal(url.pathname,'/3/movie/2')
    assert.equal(url.searchParams.get('append_to_response'),'images')
    return Response.json({title:'Duna',runtime:155,vote_count:20,vote_average:8.24,genres:[{name:'Aventura'}],
      backdrop_path:'/principal.jpg',images:{backdrops:[
        {width:1920,height:1080,iso_639_1:'es',file_path:'/con-texto.jpg'},
        {width:1920,height:1080,iso_639_1:null,file_path:'/paisaje.jpg'}
      ]}})
  })
  const info=await lookupTMDB(key,{title:'Dune',year:'2021'})
  assert.equal(info.runtime,155)
  assert.equal(info.rating,'8.2')
  assert.equal(info.backdrop,'/paisaje.jpg')
  assert.deepEqual(info.genres,['Aventura'])
  assert.equal(await lookupTMDB(key,{title:'Luna',year:'2021'}),null)
})

test('Un proceso nuevo recupera la ficha y el póster sin red aunque haya títulos pendientes',async t=>{
  const {execFileSync}=await import('node:child_process')
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'mediateka-restart-'))
  t.after(()=>fs.rm(dir,{recursive:true,force:true}))
  const home=path.join(dir,'.mediateka')
  const run=script=>execFileSync(process.execPath,['--input-type=module','-e',`
    import assert from 'node:assert/strict'
    const {respond}=await import('./service.js')
    const request=(route,body)=>respond(new Request('mediateka://app/'+route,body?{
      method:'POST',headers:{'X-Mediateka':'1'},body:JSON.stringify(body)
    }:{}))
    ${script}
  `],{env:{...process.env,MEDIATEKAHOME:home},encoding:'utf8'})
  await fs.writeFile(path.join(dir,'Sol (2025).mp4'),'')
  run(`
    globalThis.fetch=async (url,options)=>{
      if(typeof url==='string'){
        assert.equal(url,'https://image.tmdb.org/t/p/w500/sol.jpg')
        assert.equal(options.headers,undefined)
        return new Response('imagen',{headers:{'Content-Type':'image/jpeg'}})
      }
      if(url.pathname==='/3/configuration')return Response.json({})
      const movie={title:'Sol',id:12,release_date:'2025-06-07',overview:'Sinopsis',poster_path:'/sol.jpg'}
      return Response.json(url.pathname==='/3/search/movie'?{results:[movie]}:movie)
    }
    await request('tmdb',{action:'save',credential:'token'})
    const {items}=await (await request('library',{action:'add',dir:${JSON.stringify(dir)},type:'auto'})).json()
    assert.equal((await request('tmdb',{action:'lookup',id:items[0].id})).status,200)
  `)
  await fs.writeFile(path.join(dir,'Aún pendiente.mp4'),'')
  run(`
    Date.now=()=>2000000000000
    let calls=0
    globalThis.fetch=async()=>{calls++;throw Error('Sin red')}
    const {items,metadata}=await (await request('library')).json()
    assert.equal(items.length,2)
    assert.equal(new Map(metadata).get(JSON.stringify([false,'Sol','2025'])).overview,'Sinopsis')
    const {id}=items.find(i=>i.title==='Sol')
    assert.equal(await (await request('poster?id='+id)).text(),'imagen')
    assert.equal(calls,0)
  `)
})

test('Recupera fichas caducadas de la caché anterior sin consultar TMDB',async t=>{
  const {tmdbService}=await import('./tmdb.js')
  const {createHash}=await import('node:crypto')
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'mediateka-migration-'))
  t.after(()=>fs.rm(dir,{recursive:true,force:true}))
  const cache=path.join(dir,'cache')
  await fs.mkdir(cache)
  await fs.writeFile(path.join(dir,'tmdb.key'),'token')
  const key=JSON.stringify([true,'Serie',''])
  const hash=createHash('sha256').update(key).digest('hex')
  const info={id:45,title:'Serie traducida'}
  const old=path.join(cache,'tmdb-'+hash+'.json')
  await fs.writeFile(old,JSON.stringify({info,expires:1}))
  const files=new Map([['1',{series:true,title:'Serie',year:''}]])
  assert.deepEqual(await tmdbService(dir).restore(files),[[key,info]])
  await fs.unlink(old)
  assert.deepEqual(await tmdbService(dir).restore(files),[[key,info]])
  const calls=[]
  t.mock.method(globalThis,'fetch',async url=>{
    calls.push(url.pathname||url)
    if(url.pathname)return Response.json({name:'Serie',backdrop_path:'/serie.jpg'})
    return new Response('imagen',{headers:{'Content-Type':'image/jpeg'}})
  })
  const image=await tmdbService(dir).backdrop(files.get('1'))
  assert.equal(await fs.readFile(image,'utf8'),'imagen')
  assert.equal(await tmdbService(dir).backdrop(files.get('1')),image)
  assert.deepEqual(calls,['/3/tv/45','https://image.tmdb.org/t/p/w1280/serie.jpg'])
  assert.deepEqual(await tmdbService(dir).restore(files),[[key,info]])
})

test('Identificación manual de películas y series, incluso tras un fallo de búsqueda automática',async t=>{
  const {tmdbService}=await import('./tmdb.js')
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'mediateka-match-'))
  t.after(()=>fs.rm(dir,{recursive:true,force:true}))
  await fs.mkdir(path.join(dir,'cache'))
  await fs.writeFile(path.join(dir,'tmdb.key'),'token')
  const files=new Map(['a','b','c','d'].map((id,i)=>[id,{id,title:'Local',series:i<2,year:''}]))
  const service=tmdbService(dir)
  const send=(action,id,extra={})=>service.handle({action,id,...extra},files)
  t.mock.method(globalThis,'fetch',async url=>{
    if(url.pathname.startsWith('/3/search/')){
      if(url.searchParams.get('query')==='Local')return Response.json({results:[]})
      const tv=url.pathname.endsWith('/tv')
      assert.equal(url.searchParams.get(tv?'first_air_date_year':'primary_release_year'),'2020')
      return Response.json({results:[{id:1,adult:true},{id:2,name:'Serie',title:'Película'}]})
    }
    if(url.pathname.endsWith('/99'))return new Response(null,{status:404})
    return Response.json({name:'Serie elegida',title:'Película elegida',overview:'Texto'})
  })
  for(const id of ['a','c']){
    assert.equal(await (await send('lookup',id)).json(),null)
    const list=await (await send('suggest',id,{query:'Otro título',year:'2020'})).json()
    assert.equal(list.length,1)
    assert.equal(list[0].title,id==='a'?'Serie':'Película')
    assert.equal((await send('match',id,{tmdbId:'../1'})).status,400)
    assert.equal((await send('match',id,{tmdbId:2})).status,200)
    assert.equal((await send('match',id,{tmdbId:99})).status,404)
  }
  const restored=new Map(await tmdbService(dir).restore(files))
  assert.equal(restored.get(JSON.stringify([true,'Local',''])).title,'Serie elegida')
  assert.equal(restored.get('movie:c').title,'Película elegida')
  assert.equal((await (await send('lookup','b')).json()).id,2)
  assert.equal(await (await send('lookup','d')).json(),null)
})
