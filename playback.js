import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {rmSync} from 'node:fs'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

const run=promisify(execFile)
const sessions=new Map()
const env={...process.env}
if(process.platform==='darwin')env.PATH=[env.PATH,'/opt/homebrew/bin','/usr/local/bin'].join(':')
process.on('exit',()=>{
  for(const session of sessions.values()){
    session.controller.abort()
    if(session.dir){
      try{rmSync(session.dir,{recursive:true,force:true})}catch{}
    }
  }
})

export function preparedFile(item,key){
  const session=sessions.get(key)
  if(session?.id===item.id)return session.file
}

export async function prepareAudio(item,key,method){
  if(!/^[a-f0-9-]{36}$/.test(key||''))return new Response(null,{status:400})
  const existing=sessions.get(key)
  if(method==='DELETE'){
    if(existing?.id===item.id){
      existing.controller.abort()
      if(existing.file){
        await fs.rm(existing.dir,{recursive:true,force:true,maxRetries:3})
        sessions.delete(key)
      }
    }
    return new Response(null,{status:204})
  }
  if(method!=='POST'||existing)return new Response(null,{status:409})
  const session={id:item.id,controller:new AbortController()}
  sessions.set(key,session)
  const options={env,windowsHide:true,signal:session.controller.signal}
  const input=['-v','error','-protocol_whitelist','file','-f','matroska','-i',item.file]
  try{
    const {stdout}=await run('ffprobe',[...input,'-select_streams','a','-show_entries',
      'stream=index,codec_name:stream_disposition=default','-of','json'],{...options,timeout:15000})
    const {streams}=JSON.parse(stdout)
    const audio=streams.find(track=>track.disposition?.default)||streams[0]
    if(!audio||['aac','mp3','opus','vorbis','flac'].includes(audio.codec_name))return Response.json({})
    const {bavail,bsize}=await fs.statfs(os.tmpdir())
    if(bavail*bsize<(await fs.stat(item.file)).size+512*1024**2)return Response.json({error:'space'})
    session.dir=await fs.mkdtemp(path.join(os.tmpdir(),'mediateka-audio-'))
    const file=path.join(session.dir,'video.mkv')
    await run('ffmpeg',['-nostdin',...input,'-map','0:V:0','-map','0:'+audio.index,
      '-c:v','copy','-c:a','aac','-ac','2','-b:a','192k',file],options)
    options.signal.throwIfAborted()
    session.file=file
    return Response.json({converted:true})
  }catch(error){
    return Response.json({error:error.code==='ENOENT'?'tools':'conversion'})
  }finally{
    if(!session.file){
      sessions.delete(key)
      if(session.dir)await fs.rm(session.dir,{recursive:true,force:true})
    }
  }
}
