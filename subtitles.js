import fs from 'node:fs/promises'
import path from 'node:path'
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {groupSubtitles} from './describe.js'

const run=promisify(execFile)
const limit=8*1024*1024
const env={...process.env}
if(process.platform==='darwin')env.PATH=[env.PATH,'/opt/homebrew/bin','/usr/local/bin'].join(':')
const options={env,timeout:30000,maxBuffer:limit,windowsHide:true}
const input=file=>['-v','error','-protocol_whitelist','file','-i',file]

async function embedded(file){
  const {stdout}=await run('ffprobe',[...input(file),'-select_streams','s','-show_entries',
    'stream=index,codec_name:stream_tags=language,title','-of','json'],options)
  return JSON.parse(stdout).streams.filter(stream=>
    ['subrip','mov_text','ass','ssa','webvtt','text','microdvd','sami'].includes(stream.codec_name)
  ).map(({index,tags})=>({
    index,label:['Integrados',tags?.title,tags?.language!=='und'&&tags?.language,'#'+index].filter(Boolean).join(' · ')
  }))
}

export async function subtitleResponse(item,query){
  const folder=path.dirname(item.file)
  if(!query.has('track')){
    const names=(await fs.readdir(folder,{withFileTypes:true})).filter(e=>e.isFile()&&!e.name.startsWith('.')).map(e=>e.name)
    const local=(groupSubtitles(names).get(path.basename(item.file))||[]).map(name=>({name,label:name}))
    const tracks=await embedded(item.file).catch(()=>null)
    item.subtitles=new Map([...local,...(tracks||[])].map(track=>[
      track.name?'file:'+track.name:'stream:'+track.index,track
    ]))
    const list=Array.from(item.subtitles,([id,track])=>({id,label:track.label}))
    return Response.json({tracks:list,unavailable:tracks===null},{headers:{'Cache-Control':'no-store'}})
  }
  const track=item.subtitles?.get(query.get('track'))
  if(!track)return new Response(null,{status:404})
  let bytes
  if(track.name){
    const file=path.join(folder,track.name)
    const stat=await fs.lstat(file)
    if(!stat.isFile()||stat.size>limit)return new Response(null,{status:413})
    bytes=await fs.readFile(file)
  }else{
    const {stdout}=await run('ffmpeg',[...input(item.file),'-map','0:'+track.index,'-f','srt','pipe:1'],options)
    bytes=stdout
  }
  return new Response(bytes,{headers:{'Content-Type':'application/octet-stream','Cache-Control':'no-store'}})
}
