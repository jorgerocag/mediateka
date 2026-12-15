// Use a detached video so preview seeks never affect playback or saved progress.
export function captureFrame(url){
  return new Promise(resolve=>{
    const video=document.createElement('video')
    const timer=setTimeout(()=>finish(null),12000)
    let finished=false
    function finish(blob){
      if(finished)return
      finished=true
      clearTimeout(timer)
      video.onerror=video.onloadedmetadata=video.onseeked=null
      video.removeAttribute('src')
      video.load()
      resolve(blob)
    }
    video.muted=true
    video.playsInline=true
    video.preload='auto'
    video.onerror=()=>finish(null)
    video.onloadedmetadata=()=>{
      if(!Number.isFinite(video.duration)||video.duration<=0||!video.videoWidth)return finish(null)
      const canvas=document.createElement('canvas')
      const scale=Math.min(1,800/Math.max(video.videoWidth,video.videoHeight))
      canvas.width=Math.max(1,Math.round(video.videoWidth*scale))
      canvas.height=Math.max(1,Math.round(video.videoHeight*scale))
      const context=canvas.getContext('2d')
      if(!context)return finish(null)
      const times=[0.1,0.25,0.5].map(part=>video.duration*part)
      video.onseeked=()=>{
        try{
          context.drawImage(video,0,0,canvas.width,canvas.height)
          // Sample the central row to skip black opening credits.
          const row=context.getImageData(0,Math.floor(canvas.height/2),canvas.width,1).data
          if(times.length&&!row.some((value,n)=>n%4!==3&&value>35)){
            video.currentTime=times.shift()
            return
          }
          canvas.toBlob(finish,'image/jpeg',0.85)
        }catch{finish(null)}
      }
      video.currentTime=times.shift()
    }
    video.src=url
  })
}
