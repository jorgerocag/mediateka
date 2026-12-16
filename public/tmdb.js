export async function tmdbRequest(credential,route,params={}){
  const url=new URL('https://api.themoviedb.org/3/'+route)
  url.search=new URLSearchParams({language:'es-ES',...params})
  const headers={Accept:'application/json'}
  if(/^[a-f0-9]{32}$/i.test(credential))url.searchParams.set('api_key',credential)
  else headers.Authorization='Bearer '+credential.replace(/^Bearer\s+/i,'')
  const response=await fetch(url,{headers,signal:AbortSignal.timeout(10000),redirect:'error'})
  if(!response.ok)throw Object.assign(Error('TMDB'),{status:response.status})
  return response.json()
}

const normalized=s=>s?.normalize('NFD').toLowerCase().replace(/[^\p{L}\p{N}]/gu,'')
export async function suggestTMDB(credential,{series,title,year}){
  const type=series?'tv':'movie'
  const params={query:title,include_adult:'false'}
  if(year)params[series?'first_air_date_year':'primary_release_year']=year
  const {results}=await tmdbRequest(credential,'search/'+type,params)
  return results.filter(r=>!r.adult&&Number.isSafeInteger(r.id)&&r.id>0).map(r=>({
    id:r.id,title:series?r.name:r.title,original:series?r.original_name:r.original_title,
    year:(series?r.first_air_date:r.release_date)?.slice(0,4),
    country:r.origin_country?.join(', '),overview:r.overview,poster:r.poster_path
  }))
}

export async function lookupTMDB(credential,item){
  const results=await suggestTMDB(credential,item)
  const match=results.find(r=>(!item.year||r.year===item.year)&&
    [r.title,r.original].some(s=>normalized(s)===normalized(item.title)))
  if(!match)return null
  return tmdbDetails(credential,item.series,match)
}

export async function selectTMDB(credential,series,id){
  const info=await tmdbDetails(credential,series,{id})
  if(!info?.title)throw Object.assign(Error('Ficha no disponible'),{status:404})
  return info
}

async function tmdbDetails(credential,series,match){
  const type=series?'tv':'movie'
  const date=r=>series?r.first_air_date:r.release_date
  const name=r=>series?r.name:r.title
  const original=r=>series?r.original_name:r.original_title
  const info=await tmdbRequest(credential,type+'/'+match.id,{
    append_to_response:'images',include_image_language:'null'
  })
  if(info.adult)return null
  const backdrop=info.images?.backdrops?.find(image=>!image.iso_639_1&&image.width>=1280&&image.width>image.height)
  return {
    id:match.id,title:name(info)||match.title,original:original(info),
    year:date(info)?.slice(0,4),overview:info.overview||match.overview,
    genres:info.genres?.map(g=>g.name),rating:info.vote_count?info.vote_average.toFixed(1):null,
    runtime:series?null:info.runtime,seasons:series?info.number_of_seasons:null,
    poster:info.poster_path||match.poster,
    backdrop:backdrop?.file_path||info.backdrop_path||null
  }
}
