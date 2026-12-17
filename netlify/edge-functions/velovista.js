const json = (data, status=200, extra={}) => new Response(JSON.stringify(data), {status, headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff",...extra}});
const cookie = (request,name) => { const line=request.headers.get("cookie")||""; const item=line.split(";").map(x=>x.trim()).find(x=>x.startsWith(name+"=")); return item?decodeURIComponent(item.slice(name.length+1)):""; };
const clearCookie = name => name+"=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax";
const b64url = bytes => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/=/g,"").replace(/\+/g,"-").replace(/\//g,"_");
const unb64url = value => Uint8Array.from(atob(value.replace(/-/g,"+").replace(/_/g,"/")+"===".slice((value.length+3)%4)),c=>c.charCodeAt(0));
const envValue = key => Netlify.env.get(key)||"";
const configured = () => !!(envValue("STRAVA_CLIENT_ID")&&envValue("STRAVA_CLIENT_SECRET")&&envValue("SESSION_SECRET"));
const encoder = new TextEncoder();
async function cryptoKey(secret){const raw=await crypto.subtle.digest("SHA-256",encoder.encode(secret));return crypto.subtle.importKey("raw",raw,{name:"AES-GCM"},false,["encrypt","decrypt"])}
async function seal(value,secret){const iv=crypto.getRandomValues(new Uint8Array(12)),key=await cryptoKey(secret),cipher=await crypto.subtle.encrypt({name:"AES-GCM",iv},key,encoder.encode(JSON.stringify(value))),all=new Uint8Array(iv.length+cipher.byteLength);all.set(iv);all.set(new Uint8Array(cipher),iv.length);return b64url(all)}
async function unseal(value,secret){const all=unb64url(value),iv=all.slice(0,12),cipher=all.slice(12),key=await cryptoKey(secret),plain=await crypto.subtle.decrypt({name:"AES-GCM",iv},key,cipher);return JSON.parse(new TextDecoder().decode(plain))}
const sessionCookie = async (token) => "vv_session="+await seal(token,envValue("SESSION_SECRET"))+"; Path=/; Max-Age=2592000; HttpOnly; Secure; SameSite=Lax";
async function auth(request){const raw=cookie(request,"vv_session");if(!raw)return {token:null,setCookie:null};let token;try{token=await unseal(raw,envValue("SESSION_SECRET"))}catch{return {token:null,setCookie:clearCookie("vv_session")}}if(token.expires_at*1000<Date.now()+60000){const params=new URLSearchParams({client_id:envValue("STRAVA_CLIENT_ID"),client_secret:envValue("STRAVA_CLIENT_SECRET"),grant_type:"refresh_token",refresh_token:token.refresh_token});const response=await fetch("https://www.strava.com/oauth/token",{method:"POST",headers:{"content-type":"application/x-www-form-urlencoded"},body:params});const next=await response.json().catch(()=>({}));if(!response.ok)throw new Error(next.message||"Impossible de renouveler la connexion Strava.");token={access_token:next.access_token,refresh_token:next.refresh_token,expires_at:next.expires_at,scope:next.scope||token.scope,athlete:token.athlete};return {token,setCookie:await sessionCookie(token)}}return {token,setCookie:null}}
async function strava(token,path){const response=await fetch("https://www.strava.com/api/v3"+path,{headers:{authorization:"Bearer "+token.access_token}});const data=await response.json().catch(()=>({}));if(!response.ok)throw new Error(response.status===429?"Limite de requêtes Strava atteinte. Réessaie plus tard.":(data.message||"Erreur Strava "+response.status));return data}
async function tokenRequest(values){const response=await fetch("https://www.strava.com/oauth/token",{method:"POST",headers:{"content-type":"application/x-www-form-urlencoded"},body:new URLSearchParams(values)});const data=await response.json().catch(()=>({}));if(!response.ok)throw new Error(data.message||"La connexion Strava a échoué.");return data}
const redirect=(url,headers={})=>new Response(null,{status:302,headers:{location:url,"cache-control":"no-store",...headers}});
export default async (request,context) => {
 const url=new URL(request.url);
 if(url.pathname==="/auth/strava"&&request.method==="GET"){
   if(!configured())return new Response("Connexion Strava non configurée. Ajoute STRAVA_CLIENT_ID, STRAVA_CLIENT_SECRET et SESSION_SECRET dans les variables Netlify (scope Functions).",{status:503,headers:{"content-type":"text/plain; charset=utf-8"}});
   const state=b64url(crypto.getRandomValues(new Uint8Array(24))),go=new URL("https://www.strava.com/oauth/authorize");
   go.search=new URLSearchParams({client_id:envValue("STRAVA_CLIENT_ID"),redirect_uri:new URL("/auth/callback",request.url).toString(),response_type:"code",approval_prompt:"auto",scope:"read,activity:read_all"}).toString();
   return redirect(go.toString(),{"set-cookie":"vv_state="+state+"; Path=/; Max-Age=600; HttpOnly; Secure; SameSite=Lax"});
 }
 if(url.pathname==="/auth/callback"&&request.method==="GET"){
   const state=url.searchParams.get("state")||"";if(!state||state!==cookie(request,"vv_state"))return new Response("Connexion expirée. Recommence depuis VeloVista.",{status:400});
   if(url.searchParams.has("error"))return redirect("/",{"set-cookie":clearCookie("vv_state")});
   try{const result=await tokenRequest({client_id:envValue("STRAVA_CLIENT_ID"),client_secret:envValue("STRAVA_CLIENT_SECRET"),code:url.searchParams.get("code")||"",grant_type:"authorization_code"});const token={access_token:result.access_token,refresh_token:result.refresh_token,expires_at:result.expires_at,scope:result.scope||"",athlete:result.athlete||null};const headers=new Headers({location:"/","cache-control":"no-store"});headers.append("set-cookie",await sessionCookie(token));headers.append("set-cookie",clearCookie("vv_state"));return new Response(null,{status:302,headers})}catch(e){return new Response("Connexion Strava échouée : "+e.message,{status:502,headers:{"content-type":"text/plain; charset=utf-8"}})}
 }
 if(url.pathname==="/api/status"&&request.method==="GET"){try{const s=await auth(request);return json({configured:configured(),connected:!!s.token,athlete:s.token?.athlete||null},200,s.setCookie?{"set-cookie":s.setCookie}:{})}catch(e){return json({configured:configured(),connected:false,error:e.message})}}
 if(!url.pathname.startsWith("/api/"))return context.next();
 if(!configured())return json({error:"Connexion Strava non configurée sur Netlify."},503);
 let state;try{state=await auth(request)}catch(e){return json({error:e.message},401)}
 if(!state.token)return json({error:"Connecte d’abord ton compte Strava."},401);
 const headers=state.setCookie?{"set-cookie":state.setCookie}:{};
 try{
   if(request.method==="POST"&&url.pathname==="/api/update"){let body={};try{body=await request.json()}catch{}const after=Number(body.after)||0,before=Number(body.before)||0;let page=1,activities=[],hasMore=false;while(page<=10){const q=new URLSearchParams({per_page:"200",page:String(page)});if(after)q.set("after",String(Math.floor(after)));if(before)q.set("before",String(Math.floor(before)));const batch=await strava(state.token,"/athlete/activities?"+q);if(!Array.isArray(batch))throw new Error("Réponse inattendue de Strava.");activities.push(...batch);if(batch.length<200)break;if(page===10)hasMore=true;page++}const oldest=activities.reduce((v,a)=>Math.min(v,Date.parse(a.start_date||a.start_date_local||0)||v),Infinity);return json({activities,newCount:activities.length,hasMore,nextBefore:hasMore?Math.floor(oldest/1000)-1:null},200,headers)}
   if(request.method==="GET"&&url.pathname==="/api/detail"){const id=url.searchParams.get("id")||"";if(!/^\d+$/.test(id))return json({error:"Identifiant invalide."},400,headers);const [activity,laps,zones]=await Promise.all([strava(state.token,"/activities/"+id+"?include_all_efforts=true"),strava(state.token,"/activities/"+id+"/laps").catch(()=>[]),strava(state.token,"/activities/"+id+"/zones").catch(()=>[])]);return json({activity,laps,zones},200,headers)}
   if(request.method==="GET"&&url.pathname==="/api/streams"){const id=url.searchParams.get("id")||"";if(!/^\d+$/.test(id))return json({error:"Identifiant invalide."},400,headers);return json(await strava(state.token,"/activities/"+id+"/streams?keys=time,distance,altitude,heartrate,cadence,watts,velocity_smooth,grade_smooth,latlng,temp,moving&key_by_type=true"),200,headers)}
   if(request.method==="GET"&&url.pathname==="/api/routes"){const routes=await strava(state.token,"/athlete/routes?per_page=200&page=1");return json({routes:Array.isArray(routes)?routes:[]},200,headers)}
   if(request.method==="POST"&&url.pathname==="/api/disconnect"){try{await fetch("https://www.strava.com/oauth/deauthorize?access_token="+encodeURIComponent(state.token.access_token),{method:"POST"})}catch{}return json({ok:true},200,{"set-cookie":clearCookie("vv_session")})}
   return json({error:"Route introuvable."},404,headers)
 }catch(e){return json({error:e.message||"Erreur Strava."},500,headers)}
};
