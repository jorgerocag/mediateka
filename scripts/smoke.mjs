import {app,dialog} from 'electron'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import {execFileSync} from 'node:child_process'
import assert from 'node:assert/strict'
const testTMDB=process.argv.includes('--tmdb')
if(testTMDB)globalThis.fetch=async url=>{
  if(url==='https://image.tmdb.org/t/p/w1280/mar.png'){
    const image=execFileSync('ffmpeg',['-loglevel','error','-f','lavfi','-i','color=c=blue:s=640x360','-frames:v','1','-f','image2pipe','-vcodec','png','-'])
    return new Response(image,{headers:{'Content-Type':'image/png'}})
  }
  if(url.pathname==='/3/configuration')return Response.json({})
  if(url.pathname==='/3/search/movie')return Response.json({results:[]})
  if(url.pathname==='/3/search/tv')return Response.json({results:[
    {id:8,name:'Otra serie'},{id:7,name:'Serie localizada',first_air_date:'2020-03-04'}
  ]})
  assert.equal(url.pathname,'/3/tv/7')
  return Response.json({name:'Serie localizada',overview:'Sinopsis de prueba',number_of_seasons:3,backdrop_path:'/mar.png'})
}
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'mediateka-smoke-'))
app.setPath('userData',dir)
process.env.MEDIATEKAHOME=path.join(dir,'library')
const media=path.join(dir,'Vídeos')
fs.mkdirSync(media)
fs.copyFileSync('test-data/cover3.epub',path.join(media,'Libro.epub'))
const srt='1\n00:00:01,000 --> 00:00:04,500\n'
const source=path.join(dir,'source.srt')
fs.writeFileSync(source,srt+'Integrados')
fs.writeFileSync(path.join(media,'Serie S01E01.es.srt'),srt+'Español')
execFileSync('ffmpeg',['-loglevel','error','-f','lavfi','-i','color=c=red:s=320x180:d=5','-i',source,'-c:s','mov_text','-metadata:s:s:0','language=spa',path.join(media,'Serie S01E01.mp4')])
execFileSync('ffmpeg',['-loglevel','error','-i',path.join(media,'Serie S01E01.mp4'),'-f','lavfi','-i','sine=duration=5','-c:v','copy','-c:a','ac3','-sn',path.join(media,'Película.mkv')])
for(const name of ['Serie S01E02','Serie S02E01']){
  fs.copyFileSync(path.join(media,'Serie S01E01.mp4'),path.join(media,name+'.mp4'))
}
dialog.showOpenDialog=async()=>({filePaths:[media]})
dialog.showErrorBox=(title,error)=>{console.error(title,error);app.exit(1)}
const timeout=setTimeout(()=>{console.error('Tiempo agotado');app.exit(1)},30000)
app.on('browser-window-created',(_,win)=>{
  const web=win.webContents
  web.on('console-message',event=>console.log(event.message))
  web.once('did-finish-load',async()=>{
    try{
      const run=script=>web.executeJavaScript(script)
      async function waitFor(expression){
        for(let i=0;i<100;i++){
          if(await run(expression))return
          await new Promise(resolve=>setTimeout(resolve,100))
        }
        throw Error(expression+' '+await run('document.body.innerText'))
      }
      await waitFor('!!document.querySelector("#hero button")')
      const setTheme=value=>run(`{
        const select=document.querySelector('#theme')
        select.value='${value}'
        select.dispatchEvent(new Event('change'))
        getComputedStyle(document.body).backgroundColor
      }`)
      await run('document.querySelector("#settings").click()')
      assert.equal(await setTheme('light'),'rgb(255, 255, 255)')
      const dark=await setTheme('dark')
      assert.equal(dark,'rgb(18, 20, 25)')
      await new Promise(resolve=>{
        web.once('did-finish-load',resolve)
        web.reload()
      })
      await waitFor('!!document.querySelector("#hero button")')
      assert.equal(await run('document.querySelector("#theme").value'),'dark')
      assert.equal(await run('getComputedStyle(document.body).backgroundColor'),dark)
      await setTheme('system')
      assert.equal(await run('getComputedStyle(document.documentElement).colorScheme'),'light dark')
      await run('document.querySelector("#hero button").click(); document.querySelector("#add").click()')
      await waitFor('document.querySelectorAll(".card").length===3')
      await waitFor('[...document.querySelectorAll(".card img")].filter(i=>i.naturalWidth).length===3')
      assert.equal(await run(`(()=>{
        const slider=document.querySelector('#cover-size')
        const width=()=>document.querySelector('.poster').offsetWidth
        const original=width()
        slider.value=150
        slider.dispatchEvent(new Event('input'))
        const larger=width()>original && localStorage.coverSize==='150'
        slider.value=100
        slider.dispatchEvent(new Event('input'))
        const input=document.querySelector('input[type=search]')
        input.value='PELICULA'
        input.dispatchEvent(new Event('input'))
        const match=document.querySelectorAll('.card').length===1 && document.querySelector('.card').innerText.includes('Película')
        document.querySelector('#surprise').click()
        return larger && match && !input.value && document.querySelectorAll('.card').length===1 &&
          document.querySelector('.card').innerText.includes('Película') && !document.querySelector('video') && document.querySelector('#detail').hidden
      })()`),true)
      await run(`document.querySelector('nav button:nth-child(4)').click()
        const search=document.querySelector('input[type=search]')
        search.value='Libr'
        search.dispatchEvent(new Event('input'))
        document.querySelector('.card').click()`)
      await waitFor('document.querySelector("#info .book img")?.naturalWidth>0')
      assert.equal(await run('document.querySelector("#library").hidden && !document.querySelector("dialog[open]")'),true)
      await run('document.querySelector(".overall button:last-child").click()')
      assert.equal(await run('document.querySelector(".overall [aria-pressed=true]").textContent'),'Leído')
      await run('document.querySelector("#back").click()')
      await waitFor('document.querySelector("#detail").hidden')
      assert.equal(await run('document.querySelector("input[type=search]").value'),'Libr')
      assert.equal(await run('document.activeElement.className'),'card')
      await run('history.forward()')
      await waitFor('document.querySelector("#title")?.textContent==="Libro"')
      await run('document.dispatchEvent(new KeyboardEvent("keydown",{key:"Escape"}))')
      await waitFor('document.querySelector("#detail").hidden')
      for(const section of ['library','detail']){
        if(section==='detail')await run('document.querySelector(".card").click()')
        await run('document.querySelector("#'+section+' .logo").click()')
        await waitFor('document.querySelector("#detail").hidden && document.querySelector("nav .active").textContent==="Inicio" && !document.querySelector("input[type=search]").value && !location.hash')
      }
      console.log('Vuelta a Inicio desde ambos logos verificada')
      await run('document.querySelector("nav button:nth-child(2)").click()')
      const mouse=async(selector,type,button='left')=>{
        const point=await run(`(()=>{const r=document.querySelector('${selector}').getBoundingClientRect();return {x:Math.round(r.left+r.width/2),y:Math.round(r.top+r.height/2)}})()`)
        web.sendInputEvent({type,...point,button,clickCount:1})
      }
      await mouse('.poster','mouseMove')
      await waitFor('getComputedStyle(document.querySelector(".quick-actions")).opacity==="1"')
      for(const value of ['pending','seen','none']){
        const selector='.quick-actions [data-state='+value+']'
        await mouse(selector,'mouseMove')
        await mouse(selector,'mouseDown')
        await mouse(selector,'mouseUp')
        await waitFor(`document.querySelector('${selector}').getAttribute('aria-pressed')==='true'`)
        assert.equal(await run('document.querySelector("#detail").hidden'),true)
      }
      assert.equal(await run('document.querySelector(".watch-badge")===null'),true)
      console.log('Tres estados verificados desde la carátula')
      await run('document.querySelector("nav button:last-child").click()')
      assert.equal(await run('document.querySelectorAll(".viewings button").length'),0)
      await run('document.querySelector("nav button:nth-child(2)").click()')
      await run('document.querySelector(".card").click()')
      await waitFor('document.querySelector("#info video")?.duration>4')
      assert.equal(await run('document.querySelector("#title").textContent'),'Película')
      await waitFor('document.querySelector("video").src.includes("session=")')
      await waitFor('document.querySelector(".scenery img.ready")?.naturalWidth>0')
      await web.executeJavaScript('document.querySelector(".start").click()',true)
      await waitFor('document.querySelector("video").webkitAudioDecodedByteCount>0')
      console.log('Audio MKV AC-3 convertido y decodificado')
      await waitFor('Object.keys(localStorage).some(key=>key.startsWith("viewings:") && JSON.parse(localStorage[key]).some(entry=>entry.finished===false))')
      await web.executeJavaScript('document.querySelector("video").currentTime=4.8; document.querySelector("video").play()',true)
      await waitFor('document.querySelector(".overall [aria-pressed=true]")?.textContent==="Vista"')
      await run('document.querySelector(".overall [data-state=pending]").click()')
      assert.equal(await run('document.querySelector(".overall [aria-pressed=true]").textContent'),'Pendiente')
      await run('history.back()')
      await waitFor('document.querySelector("#detail").hidden && !document.querySelector("video")')
      await run('document.querySelector("nav button:last-child").click()')
      assert.match(await run('document.querySelector(".viewings").textContent'),/Película.*Finalizado/)
      await waitFor('document.querySelector(".days .thumbnail img")?.naturalWidth>0')
      await run(`{
        const key='viewings:'+document.querySelector('.days [aria-current]').dataset.day
        const movie=JSON.parse(localStorage[key])[0]
        const ep={id:'missing',title:'Serie retirada',episode:'[Judas] Witch Hat Atelier - S01E09 V2'}
        localStorage[key]=JSON.stringify([movie,ep,{...ep,id:'missing2',episode:'T1 · E2'},{id:'other',title:'Otra'}])
        document.querySelector('.month button:nth-of-type(2)').click()
        localStorage[key]=JSON.stringify([movie])
      }`)
      assert.equal(await run('document.querySelectorAll(".days .thumbnail").length'),2)
      assert.equal(await run('document.querySelector(".days .more-titles").textContent'),'+1')
      assert.equal(await run('document.querySelector(".days .day-count").textContent'),'4')
      assert.equal(await run('document.querySelectorAll(".viewings>*").length'),4)
      assert.equal(await run('document.querySelector(".thumbnail+.thumbnail svg").getBoundingClientRect().width>0'),true)
      assert.match(await run('document.querySelector(".viewings>*:nth-child(2) small").textContent'),/^Temporada 1, capítulo 9 · Parcial/)
      console.log('Miniaturas, episodios agrupados y carátula ausente verificados')
      await run('document.querySelector(".month button").click()')
      assert.equal(await run('document.querySelectorAll(".days [aria-current]").length'),0)
      await run('document.querySelector(".month button:last-child").click();document.querySelector(".days [aria-current]").click()')
      assert.equal(await run('document.querySelectorAll(".viewings button").length'),1)
      await run('document.querySelector(".viewings button").click()')
      await waitFor('document.querySelector("#title")?.textContent==="Película"')
      await run('document.querySelector("#back").click()')
      await waitFor('document.querySelector("#detail").hidden && !!document.querySelector(".days [aria-current][aria-pressed=true]")')
      console.log('Calendario y vuelta desde la ficha verificados')
      await run('document.querySelector("nav button:nth-child(3)").click()')
      console.log('Páginas de libro y película, búsqueda y navegación verificadas')
      await run('document.querySelector(".card").click()')
      assert.equal(await run('document.querySelectorAll(".season").length'),2)
      const counts=()=>run('[...document.querySelectorAll(".watch-controls small")].map(s=>s.textContent)')
      await run(`{
        const control=document.querySelector(".episode-state")
        control.value='seen'
        control.dispatchEvent(new Event('change'))
      }`)
      assert.deepEqual(await counts(),['1 de 3 vistos','1 de 2 vistos','0 de 1 vistos'])
      await run('document.querySelector(".season button:last-child").click()')
      assert.deepEqual(await counts(),['2 de 3 vistos','2 de 2 vistos','0 de 1 vistos'])
      await run('document.querySelector(".overall button:last-child").click()')
      assert.deepEqual(await counts(),['3 de 3 vistos','2 de 2 vistos','1 de 1 vistos'])
      await run('document.querySelector(".season button:first-child").click()')
      assert.deepEqual(await counts(),['1 de 3 vistos','0 de 2 vistos','1 de 1 vistos'])
      await run('document.querySelector("#back").click()')
      await waitFor('document.querySelector("#detail").hidden && document.querySelector(".watch-badge").textContent==="En curso · 1/3"')
      console.log('Estados de libros, películas, series, temporadas y episodios verificados')
      if(testTMDB){
        await run(`document.querySelector('#settings').click()
          document.querySelector('#credential').value='prueba'
          document.querySelector('#connect').requestSubmit()`)
        await waitFor('document.querySelector("#sync").textContent.includes("2 sin coincidencia")')
        await run(`document.querySelector('#preferences').close()
          document.querySelector('.card').click()
          document.querySelector('#identify').click()`)
        await waitFor('document.querySelectorAll("#suggestions button").length===2')
        await run(`document.querySelector('#match-title').value='Serie localizada'
          document.querySelector('#match-year').value='2020'
          document.querySelector('#match-form').requestSubmit()`)
        await waitFor('document.querySelectorAll("#suggestions button").length===2')
        await run('document.querySelector("#suggestions button:last-child").click()')
        await waitFor('!document.querySelector("#matcher").open && document.querySelector("#title").textContent==="Serie localizada"')
        assert.equal(await run('document.querySelector("#identify").textContent'),'Cambiar ficha de TMDB')
        console.log('Identificación manual verificada')
        await waitFor('document.querySelector(".scenery img.ready")?.naturalWidth===640')
        let requests=0
        globalThis.fetch=async()=>{requests++;throw Error('Sin conexión')}
        await new Promise(resolve=>{
          web.once('did-finish-load',resolve)
          web.reload()
        })
        await waitFor('document.querySelector("#title")?.textContent==="Serie localizada"')
        await waitFor('document.querySelector(".scenery img.ready")?.naturalWidth===640')
        assert.equal(requests,0)
        assert.deepEqual(await counts(),['1 de 3 vistos','0 de 2 vistos','1 de 1 vistos'])
        console.log('Ficha recuperada sin conexión')
      }
      if(!testTMDB)await run('document.querySelector(".card").click()')
      await waitFor('document.querySelector("#library").hidden && !!document.querySelector("#info video")')
      if(testTMDB)await waitFor('document.querySelector(".metadata").textContent.includes("Sinopsis de prueba")')
      await waitFor('document.querySelector("video")?.duration>4')
      const reopen=async()=>{
        await web.executeJavaScript('document.querySelector(".start")?.click()',true)
        await waitFor('!document.querySelector(".banner")')
        await run('document.querySelector("video").pause();document.querySelector("video").currentTime=2')
        await waitFor('Object.values(JSON.parse(localStorage.progress||"{}")).some(p=>p.time===2)')
        await run('document.querySelector("#back").click()')
        await waitFor('document.querySelector("#detail").hidden')
        await run('document.querySelector(".card").click()')
        await waitFor('document.querySelector(".start")?.textContent==="Continuar" && document.querySelector("video").currentTime===2')
      }
      await reopen()
      await run('document.querySelector("#back").click()')
      await waitFor('document.querySelector(".card .poster-progress")')
      await mouse('.card .poster','mouseDown','right')
      await mouse('.card .poster','mouseUp','right')
      await waitFor('document.querySelector("#progress-menu:popover-open button")?.textContent.includes("Borrar progreso")')
      await mouse('#progress-menu button','mouseDown')
      await mouse('#progress-menu button','mouseUp')
      await waitFor('!document.querySelector("#progress-menu:popover-open")')
      assert.equal(await run('!!document.querySelector(".poster-progress, #progress-menu:popover-open")'),false)
      assert.equal(await run('Object.keys(JSON.parse(localStorage.progress)).length'),0)
      await run('document.querySelector(".card").click()')
      await waitFor('document.querySelector("video")?.duration>4 && document.querySelector("video").currentTime===0')
      console.log('Borrado de progreso desde la tarjeta verificado')
      await reopen()
      await web.executeJavaScript('document.querySelector(".start").click()',true)
      await waitFor('!document.querySelector(".banner") && !document.querySelector("video").paused')
      await reopen()
      await web.executeJavaScript('document.querySelector(".restart").click()',true)
      await waitFor('document.querySelector("video").currentTime>0.5 && document.querySelector("video").currentTime<1 && !document.querySelector("video").paused')
      await run('document.querySelector("video").pause()')
      console.log('Cabecera, continuación y reinicio verificados')
      await web.executeJavaScript('document.querySelector("video").requestFullscreen()',true)
      await waitFor('document.fullscreenElement===document.querySelector("video") && document.fullscreenElement.clientHeight===innerHeight && document.fullscreenElement.clientWidth===innerWidth')
      await run('document.exitFullscreen()')
      await waitFor('!document.fullscreenElement && !document.querySelector("#detail").hidden')
      console.log('Entrada y salida de pantalla completa verificadas')
      await run('document.querySelector("video").currentTime=3')
      await waitFor('document.querySelector("video").readyState>=2 && !document.querySelector("video").seeking')
      await waitFor('document.querySelector(".subtitles select").options.length>=3')
      const choose=async prefix=>run(`{
        const select=document.querySelector('.subtitles select')
        select.selectedIndex=[...select.options].findIndex(o=>o.text.startsWith('${prefix}'))
        select.dispatchEvent(new Event('change'))
      }`)
      const active='[...document.querySelector("video").textTracks].find(t=>t.mode==="showing")?.activeCues?.[0]?.text'
      await choose('Serie')
      await waitFor(active+'==="Español"')
      await choose('Integrados')
      await waitFor(active+'==="Integrados"')
      await run(`{
        const picker=document.querySelector('.subtitles input')
        const files=new DataTransfer()
        files.items.add(new File([${JSON.stringify(srt)}+'Manual'],'otra.srt'))
        picker.files=files.files
        picker.dispatchEvent(new Event('change'))
      }`)
      await waitFor(active+'==="Manual"')
      await choose('Desactivados')
      await waitFor('!'+active)
      assert.equal(await run('typeof require'),'undefined')
      if(testTMDB){
        await run('document.querySelector("#back").click()')
        await waitFor('document.querySelector("#detail").hidden && !document.querySelector("video")')
        await run(`document.querySelector('#settings').click()
          document.querySelector('#disconnect').click()`)
        await waitFor('document.querySelector(".card span").textContent==="Serie"')
        console.log('Configuración, ficha y desconexión de TMDB verificadas')
      }
      if(!testTMDB){
        await run('document.querySelector("#back").click()')
        await waitFor('document.querySelector("#detail").hidden')
        await run('document.querySelector("nav button:last-child").click()')
        await waitFor('[...document.querySelectorAll(".thumbnail img")].filter(img=>img.naturalWidth>0).length===2')
        assert.match(await run('document.querySelector(".viewings").textContent'),/Serie/)
        assert.equal(await run(`[...document.querySelectorAll('.thumbnail img')].every(img=>{
          const rect=img.getBoundingClientRect(),day=img.closest('button').getBoundingClientRect()
          return rect.width>0 && rect.top>=day.top+25 && rect.bottom<=day.bottom && rect.left>=day.left && rect.right<=day.right
        })`),true)
        assert.match(await run('document.querySelector(".viewings>*:nth-child(2) small").textContent'),/^Temporada 1, capítulo 9 · Parcial/)
      console.log('Miniaturas reales de película y serie dentro de la casilla verificadas')
      }
      console.log('Interfaz, importación, portadas, reproducción y subtítulos verificadas')
      clearTimeout(timeout)
      app.exit(0)
    }catch(error){console.error(error);app.exit(1)}
  })
})
app.on('quit',()=>fs.rmSync(dir,{recursive:true,force:true}))
const output=process.env.MEDIATEKABUILD||(testTMDB?'dist/tmdb':'dist')
await import(process.argv.includes('--packaged')?`../${output}/mac-arm64/Mediateka.app/Contents/Resources/app.asar/desktop.js`:'../desktop.js')
