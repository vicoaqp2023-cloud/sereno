import {createSosAlarm} from "./sos-alarm.js";
import {openAdministration, closeAdministration} from "./administracion.js";
import * as L from "../build/panel-tools/node_modules/leaflet/dist/leaflet-src.esm.js";
import {initializeApp} from "firebase/app";
import {initializeAuth,inMemoryPersistence,signInWithEmailAndPassword,signOut} from "firebase/auth";
import {getFirestore,collection,query,where,orderBy,limit,startAfter,onSnapshot,runTransaction,doc} from "firebase/firestore";

const config={
 apiKey:"AIzaSyAzIwhhuwk8bbUxmqAm4dh2xRU5yULRFmI",authDomain:"serenompc-89386.firebaseapp.com",
 databaseURL:"https://serenompc-89386-default-rtdb.firebaseio.com",projectId:"serenompc-89386",
 storageBucket:"serenompc-89386.firebasestorage.app",messagingSenderId:"833843640782",
 appId:"1:833843640782:web:fa64a86eacc40054a2d39f"
};
const $=id=>document.getElementById(id);
const el=(tag,text)=>{const node=document.createElement(tag);node.textContent=text;return node};
let auth,db,photoRequest,listen,watch,rows=[],anchors=[],selected,photo,checking,session=0,epoch=0,revision=0,example=false;
const size=20;
const format=new Intl.DateTimeFormat("es-PE",{timeZone:"America/Lima",dateStyle:"medium",timeStyle:"short"});
const when=row=>row.timestamp?.toDate?format.format(row.timestamp.toDate()):"Sin fecha";
const clean=value=>typeof value==="string"?value.trim():"";
const normalize=s=>s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g,"");
function status(text,warn=false){$("status").textContent=text;$("status").classList.toggle("warn",warn)}
function clearPhoto(){
 photoRequest?.abort();photoRequest=null;revision++;$("viewer").close();$("large").removeAttribute("src");
 if(photo)URL.revokeObjectURL(photo);photo=null;
}
function loginError(err){
 const code=typeof err?.code==="string"&&/^[a-z0-9-]+[/][a-z0-9-]+$/.test(err.code)?err.code:"";
 const credential="Firebase no aceptó el correo o la contraseña. Usa la cuenta registrada en la app, que puede ser distinta de tu cuenta de Google.";
 const errors={
  "auth/invalid-credential":credential,"auth/invalid-login-credentials":credential,
  "auth/wrong-password":credential,"auth/user-not-found":credential,
  "auth/invalid-email":"Revisa el formato del correo.",
  "auth/user-disabled":"La cuenta está deshabilitada. Contacta al administrador.",
  "auth/too-many-requests":"Firebase ha limitado los intentos. Espera antes de reintentar.",
  "auth/network-request-failed":"No hubo conexión con Firebase. Abre el archivo en Chrome o Edge y revisa la red.",
  "auth/unauthorized-domain":"El origen del panel no está autorizado. Usa un dominio autorizado en Firebase.",
  "auth/app-not-authorized":"Firebase rechazó el origen del panel. Revisa las restricciones de la clave web.",
  "auth/invalid-api-key":"Firebase rechazó la clave web del proyecto.",
  "auth/operation-not-allowed":"Firebase no permite este método de acceso.",
  "auth/multi-factor-auth-required":"La cuenta requiere un segundo factor que este panel aún no admite."
 };
 return (errors[code]||"No se pudo validar la sesión. Abre el archivo en Chrome o Edge y vuelve a intentar.")+(code?" ("+code+")":"");
}
let admin=false, demoIncidents, incidentWrite=null;
function exit(message=""){
 admin=false;closeAdministration({clearDemo:true});$("admin").hidden=true;
 const email=$("email").value;
 stopSosMonitor();stopMap();$("home").hidden=$("mapPage").hidden=$("nav").hidden=true;
 demoEvents=demoIncidents=null;incidentWrite=null;$("incidentMessage").textContent="";session++;epoch++;clearTimeout(checking);watch?.();listen?.();watch=listen=null;
 clearPhoto();rows=[];anchors=[];selected=null;example=false;
 $("items").replaceChildren();$("detail").replaceChildren();$("form").reset();if(message)$("email").value=email;$("password").value="";$("search").value="";
 $("dashboard").hidden=$("exit").hidden=true;$("login").hidden=false;
 $("demo").disabled=$("enter").disabled=false;$("enter").textContent="Ingresar";$("error").textContent=message;
 if(auth)signOut(auth).catch(()=>{});
}
function openPanel(){
 document.querySelectorAll('[data-section="admin"]').forEach(b=>b.hidden=!(admin||example));
 $("login").hidden=true;$("exit").hidden=$("nav").hidden=false;
 $("mode").textContent=example?"Demostración · Datos ficticios":"";
 $("exit").textContent=example?"Salir de la demo":"Cerrar sesión";
 navigate("mapPage");
 startSosMonitor();
}
$("form").onsubmit=async e=>{
 e.preventDefault();sosAlarm.unlock();const current=++session;
 $("enter").disabled=$("demo").disabled=true;$("enter").textContent="Verificando…";$("error").textContent="";
 checking=setTimeout(()=>exit("No se pudo verificar la sesión. Revisa la conexión."),25000);
 try{
  if(!auth){const app=initializeApp(config);auth=initializeAuth(app,{persistence:inMemoryPersistence});db=getFirestore(app)}
  const {user}=await signInWithEmailAndPassword(auth,$("email").value.trim(),$("password").value);
  if(current!==session)return;
  $("password").value="";
  const token=await user.getIdTokenResult();
  if(current!==session)return;
  admin=token.claims.directorioAdmin===true;
  if(token.claims.sereno!==true)return exit("Tu contraseña fue aceptada. Falta el permiso sereno en Firebase Authentication. Solicítalo al administrador.");
  watch=onSnapshot(query(collection(db,"usuarios"),where("uid","==",user.uid),limit(2)),{includeMetadataChanges:true},snap=>{
    if(current!==session||snap.metadata.fromCache)return;
    if(snap.empty)return exit("La cuenta tiene permiso, pero falta su perfil en usuarios.");
    if(snap.size!==1)return exit("Hay más de un perfil para esta cuenta. Contacta al administrador.");
    if(snap.docs[0].get("tipo")!=="sereno")return exit("El perfil de Firestore no tiene el tipo sereno.");
    clearTimeout(checking);if($("nav").hidden)openPanel();
  },()=>{if(current===session)exit("No se pudo comprobar el perfil en Firestore.")});
 }catch(err){if(current===session)exit(loginError(err))}
};
$("demo").onclick=()=>{sosAlarm.unlock();example=true;$("form").reset();openPanel()};
$("exit").onclick=()=>exit();
$("close").onclick=()=>$("viewer").close();
$("prev").onclick=()=>{if(anchors.length){anchors.pop();load()}};
$("next").onclick=()=>{if(rows.length>size){anchors.push(rows[size-1].doc);load()}};
$("search").oninput=render;
function load(){
 const id=++epoch;listen?.();rows=[];selected=null;$("search").value="";render();
 if(example){
  status("Demostración · Datos ficticios",true);
  demoIncidents??=["Residuos en la vereda","Alumbrado público apagado","Música a alto volumen","Rama caída sobre la calle"].map((description,i)=>({
   id:String(i),categoria:["Basura",null,"Ruidos molestos","Áreas verdes"][i],description,lugar:["Al costado de la farmacia","Parque Central","Cerca del mercado","Plaza del barrio"][i],
   nombres:"Persona de prueba",timestamp:{toDate:()=>new Date(Date.now()-60000*(12+54*i))}
  }));rows=demoIncidents;render();return;
 }
 status("Consultando…",true);
 const cursor=anchors.length?[startAfter(anchors[anchors.length-1])]:[];
 listen=onSnapshot(query(collection(db,"alerta"),orderBy("timestamp","desc"),...cursor,limit(size+1)),
 {includeMetadataChanges:true},snap=>{
  if(id!==epoch)return;
  if(snap.metadata.fromCache){status("Esperando conexión",true);return}
  if(snap.empty&&anchors.length){anchors.pop();load();return}
  status("● En vivo");rows=snap.docs.map(doc=>({...doc.data(),id:doc.id,doc}));render();
 },()=>{if(id===epoch)exit("No se pudieron consultar las denuncias. Revisa los permisos y la conexión.")});
}
function render(){
 const term=normalize($("search").value.trim());
 const visible=rows.slice(0,size).filter(r=>normalize([r.categoria,r.description,r.lugar,r.nombres,r.apellidos,r.dni,r.celular,incidentState(r.estado).label].map(clean).join(" ")).includes(term));
 $("count").textContent=visible.length+(visible.length===1?" registro":" registros");$("page").textContent="Página "+(anchors.length+1);
 $("prev").disabled=!anchors.length;$("next").disabled=rows.length<=size;
 const current=visible.find(r=>r.id===selected)||visible[0];selected=current?.id;
 $("items").replaceChildren();
 for(const r of visible){
  const b=el("button","");b.classList.toggle("active",r===current);b.setAttribute("aria-pressed",String(r===current));
  b.append(el("time",when(r)),el("strong",[clean(r.categoria),clean(r.description)].filter(Boolean).join(" · ")||"Sin descripción"),el("span",clean(r.lugar)||"Sin referencia"),stateBadge(r.estado));
  b.onclick=()=>{selected=r.id;render();if(innerWidth<=780)$("detail").scrollIntoView({behavior:"smooth"})};
  $("items").append(b);
 }
 detail(current);
}
function incidentState(value) {
 if(value==="atendido")return {label:"Atendido",css:"attended",canAttend:false};
 if(value==null||["","nuevo","en_proceso"].includes(value))return {label:"En proceso",css:"",canAttend:true};
 return {label:"Estado sin reconocer",css:"other",canAttend:false};
}
function stateBadge(value) {
 const state=incidentState(value), badge=el("span",state.label);
 badge.className="incident-state "+state.css;
 return badge;
}
async function attendIncident(record,button) {
 if(incidentWrite||!incidentState(record.estado).canAttend||
    (!example&&!auth?.currentUser)||!window.confirm("¿Confirmas que esta incidencia ya fue atendida?"))return;
 const currentSession=session, view=epoch, demo=example;
 const operation={id:record.id};
 incidentWrite=operation;
 button.disabled=true;
 $("incidentMessage").textContent="Guardando estado…";
 try {
  if(demo)record.estado="atendido";
  else {
   const ref=doc(db,"alerta",record.id);
   await runTransaction(db,async tx=>{
    const previous=await tx.get(ref);
    if(currentSession!==session||!auth?.currentUser||!previous.exists())throw Error("unavailable");
    if(previous.get("estado")==="atendido")return;
    if(!incidentState(previous.get("estado")).canAttend)throw Error("state");
    tx.update(ref,{estado:"atendido"});
   });
   if(view===epoch){
    const row=rows.find(item=>item.id===record.id);
    if(row)row.estado="atendido";
   }
  }
  if(view===epoch)$("incidentMessage").textContent="Incidencia marcada como atendida.";
 } catch {
  if(view===epoch)$("incidentMessage").textContent="No se pudo confirmar el cambio de estado. Revisa la conexión y vuelve a intentar.";
 } finally {
  if(incidentWrite===operation){
   incidentWrite=null;
   if(view===epoch || (session===currentSession&&!$("dashboard").hidden))render();
  }
 }
}
function detail(r){
 clearPhoto();const box=$("detail");box.replaceChildren();
 if(!r){box.append(el("p","Selecciona una denuncia para ver sus detalles."));return}
 const title=el("div",clean(r.categoria)||"Detalle de la denuncia");title.className="tag";
 const fig=el("figure",example?"Vista previa sin fotografía real":"Cargando fotografía…");
 const tools=el("div","");tools.className="actions incident-tools";
 tools.append(stateBadge(r.estado));
 if(incidentState(r.estado).canAttend){
  const mark=el("button","Marcar como atendido");
  mark.type="button";mark.disabled=Boolean(incidentWrite);
  mark.onclick=()=>attendIncident(r,mark);
  tools.append(mark);
 }
 box.append(title,el("h2",clean(r.lugar)||"Lugar sin registrar"),el("time",when(r)),tools,fig,el("p",clean(r.description)||"Sin descripción"));
 const info=el("dl","");
 const valid=[r.latitude,r.longitude].every(Number.isFinite)&&Math.abs(r.latitude)<=90&&Math.abs(r.longitude)<=180;
 for(const [label,value] of [["Ciudadano",[r.nombres,r.apellidos].map(clean).join(" ").trim()],["DNI",clean(r.dni)],["Celular",clean(r.celular)],["Dirección",clean(r.direccion)],["Coordenadas",valid?r.latitude+", "+r.longitude:""]]){
  if(value)info.append(el("dt",label),el("dd",value));
 }
 box.append(info);
 if(valid){const a=el("a","Abrir ubicación en Google Maps");a.href="https://www.google.com/maps/search/?api=1&query="+r.latitude+","+r.longitude;a.target="_blank";a.rel="noopener noreferrer";const actions=el("div","");actions.className="actions";actions.append(a);box.append(actions)}
 if(!example)showPhoto(clean(r.imageUrl),fig,revision);
}
async function showPhoto(path,fig,id){
 if(!path){fig.textContent="Sin fotografía";return}
 const controller=new AbortController();
 photoRequest=controller;
 const timer=setTimeout(()=>controller.abort(),15000);
 fig.textContent="Cargando fotografía…";
 try{
  const base=new URL("https://firebasestorage.googleapis.com/v0/b/"+config.storageBucket+"/o/");
  let object=path,legacy=null;
  if(path.startsWith("https://")){
   let saved;
   try{saved=new URL(path)}catch{throw Error("path")}
   if(saved.origin!==base.origin||saved.username||saved.password||!saved.pathname.startsWith(base.pathname))throw Error("path");
   try{object=decodeURIComponent(saved.pathname.slice(base.pathname.length))}catch{throw Error("path")}
   if(saved.searchParams.get("alt")==="media"&&saved.searchParams.get("token"))legacy=saved.href;
  }
  if(!/^alerta\/(?:[A-Za-z0-9_-]{1,128}\/)?[A-Za-z0-9_-]{1,160}\.jpg$/.test(object))throw Error("path");
  const download=async()=>{
   let source=legacy;
   if(!source){
    const user=auth?.currentUser;
    if(!user)throw Error("401");
    const headers={Authorization:"Firebase "+await user.getIdToken()};
    const local=location.origin==="http://127.0.0.1:47831";
    const file=location.protocol==="file:";
    const endpoint=local?"/foto/"+encodeURIComponent(object):file?
      base.href+encodeURIComponent(object)+"?alt=media":"/api/foto?"+new URLSearchParams({path:object});
    const result=await fetch(endpoint,{
     headers,signal:controller.signal,cache:"no-store",redirect:"error",referrerPolicy:"no-referrer"
    });
    if(!local&&!file&&!result.headers.has("X-Sereno-Photo")&&[200,404].includes(result.status))throw Error("deployment");
    if(!result.ok)throw Error(String(result.status));
    const max=5*1024*1024;
    if(Number(result.headers.get("Content-Length"))>max)throw Error("413");
    const blob=await result.blob();
    if(blob.size>max)throw Error("413");
    if(id!==revision||controller.signal.aborted)return;
    source=photo=URL.createObjectURL(blob);
   }
   const img=new Image();
   img.alt="Evidencia fotográfica";
   img.referrerPolicy="no-referrer";
   controller.signal.addEventListener("abort",()=>img.removeAttribute("src"),{once:true});
   img.src=source;
   await img.decode();
   if(id!==revision||controller.signal.aborted)return;
   const enlarge=el("button","Ampliar foto");enlarge.className="light";
   enlarge.onclick=img.onclick=()=>{$("large").src=source;$("viewer").showModal()};
   fig.replaceChildren(img,enlarge);
  };
  await Promise.race([download(),new Promise((_,reject)=>controller.signal.addEventListener("abort",()=>reject(Error("timeout")),{once:true}))]);
 }catch(err){
  if(id!==revision)return;
  if(photo){URL.revokeObjectURL(photo);photo=null}
  const reason={
   "401":"La sesión no es válida. Vuelve a ingresar.",
   "403":"Storage denegó el acceso a esta fotografía. Revisa los permisos de la ruta.",
   "404":"No se encontró el archivo en Storage.",
   "429":"Storage está limitando las solicitudes. Intenta más tarde.",
   "502":"El servicio de fotos no pudo conectar con Storage.",
   "504":"Storage tardó en responder.",
   "413":"La foto supera el límite de 5 MB.",
   "415":"El archivo guardado no es una fotografía JPEG válida.",
   "deployment":"Este despliegue de Vercel no incluye la función /api/foto.",
   "path":"La ruta de la fotografía no corresponde a este proyecto.",
   "timeout":"Storage no respondió en 15 segundos.",
  }[err.message]||(err.name==="EncodingError"?"El archivo no es una imagen válida.":(location.protocol==="file:"?"No se pudo cargar desde el archivo local. Abre Abrir-Denuncias.cmd en la carpeta del panel.":"No se pudo descargar la foto. Revisa la conexión y vuelve a intentar."));
  const retry=el("button","Reintentar foto");retry.className="light";
  retry.onclick=()=>{if(id===revision){clearPhoto();showPhoto(path,fig,revision)}};
  fig.replaceChildren(el("p",reason),retry);
 }finally{clearTimeout(timer);if(photoRequest===controller)photoRequest=null}
}
window.addEventListener("pagehide",()=>exit());

let confirmed=false,map,markers,events=[],filtered=[],focusId,initialFit=true,stopEvents,mapVersion=0;
const buttons=document.querySelectorAll("[data-section]");
buttons.forEach(button=>button.onclick=()=>navigate(button.dataset.section));
function navigate(name){
 if($("nav").hidden || (name==="admin" && !(example||admin)))return;
 closeAdministration();
 $("incidentMessage").textContent="";
 epoch++;listen?.();listen=null;stopMap();clearPhoto();
 $("items").replaceChildren();$("detail").replaceChildren();rows=[];anchors=[];selected=null;
 for(const key of ["home","dashboard","mapPage","admin"])$(key).hidden=key!==name;
 buttons.forEach(b=>{if(b.dataset.section===name)b.setAttribute("aria-current","page");else b.removeAttribute("aria-current")});
 if(name==="admin")openAdministration({db,demo:example,authorized:()=>admin&&!!auth?.currentUser,getToken:()=>auth.currentUser.getIdToken()});
 if(name==="dashboard")load();
 if(name==="mapPage")startMap();
 window.scrollTo(0,0);
}
let pendingChange=null,queryId=0,saving=false,demoEvents;
// El aviso permanece activo aunque cambien la sección o el filtro del mapa.
const sosAlarm=createSosAlarm($("sosAudio"),$("sosAudioState"));
let alarmWatch=null, alarmVersion=0, pendingSos=false, monitorActive=false;

function updateSosMonitor(state, pending) {
 if(pending!==undefined)pendingSos=pending;
 const status=$("sosPendingState");
 const message=state==="live"?(pendingSos?"Hay SOS nuevos":"Sin SOS nuevos"):
  state==="loading"?"Conectando aviso SOS…":
  pendingSos?"Sin conexión confirmada · Hay SOS pendientes":"Sin conexión confirmada con el aviso SOS";
 if(status.textContent!==message)status.textContent=message;
 status.classList.toggle("pending",pendingSos);
 status.classList.toggle("offline",state==="offline" || state==="error");
 $("retrySosMonitor").hidden=state!=="error";
 sosAlarm.setPending(pendingSos);
}
function startSosMonitor() {
 if($("nav").hidden)return;
 monitorActive=true;
 $("sosMonitor").hidden=false;
 const version=++alarmVersion;
 alarmWatch?.();alarmWatch=null;
 if(example){
  updateSosMonitor("live",demoEvents.some(row=>row.estado==="nuevo"));
  return;
 }
 updateSosMonitor("loading");
 const active=query(collection(db,"eventos"),where("estado","==","nuevo"),limit(1));
 alarmWatch=onSnapshot(active,{includeMetadataChanges:true},result=>{
  if(version!==alarmVersion||!monitorActive)return;
  if(result.metadata.fromCache || result.metadata.hasPendingWrites){
   updateSosMonitor("offline");return;
  }
  updateSosMonitor("live",!result.empty);
 },()=>{
  if(version===alarmVersion&&monitorActive)updateSosMonitor("error");
 });
}
function stopSosMonitor() {
 monitorActive=false;alarmVersion++;
 alarmWatch?.();alarmWatch=null;pendingSos=false;
 $("sosMonitor").hidden=true;
 sosAlarm.reset();
}
$("retrySosMonitor").onclick=startSosMonitor;
const isHistory=()=>$("filter").value==="finalizado";
function peruDay(date){
 return new Intl.DateTimeFormat("sv-SE",{timeZone:"America/Lima"}).format(date);
}
function notice(text,error=false){
 $("result").textContent=text;$("result").classList.toggle("error",error);
}
function stopMap(){
 queryId++;$("decision").close();pendingChange=null;notice("");
 confirmed=false;mapVersion++;stopEvents?.();stopEvents=null;map?.remove();map=null;markers=null;
 events=[];filtered=[];focusId=null;initialFit=true;
 $("sosList").replaceChildren();$("tileError").textContent="";
}
function mapStatus(text,warn=false){
 $("sosState").textContent=text;$("sosState").classList.toggle("warn",warn);
}
function startMap(){
 const key=mapVersion;
 $("retryMap").hidden=true;$("filter").value="";
 map=L.map("map",{attributionControl:true,scrollWheelZoom:false}).setView([-16.077,-72.493],14);
 map.attributionControl.setPrefix(false);
 const tiles=L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png",{
  maxZoom:19,referrerPolicy:"strict-origin-when-cross-origin",
  attribution:'&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>'
 });
 tiles.on("tileerror",()=>{if(key===mapVersion)$("tileError").textContent="No se pudo cargar parte del mapa. Selecciona un SOS para consultar sus coordenadas."});
 tiles.addTo(map);markers=L.layerGroup().addTo(map);
 $("historyDay").value=peruDay(new Date());
 subscribeSOS();
}
function subscribeSOS(){
 const key=++queryId;
 stopEvents?.();stopEvents=null;
 const history=isHistory(),day=$("historyDay").value;
 $("dayLabel").hidden=!history;
 $("retryMap").hidden=true;
 confirmed=false;events=[];drawMap(false);
 if(history&&!day){mapStatus("Selecciona una fecha",true);return}
 if(example){
  demoEvents??=[[-16.077,-72.493],[-16.081,-72.488],[-16.073,-72.498],[-16.076,-72.495]].map(([latitude,longitude],i)=>({
   id:String(i),ubicacion:{latitude,longitude},estado:["nuevo","atendido","nuevo","finalizado"][i],
   timestamp:{toDate:()=>new Date(start-i*280000)},nombres:"Ejemplo "+(i+1)
  }));
  events=demoEvents;confirmed=true;mapStatus("Demostración · Datos ficticios",true);drawMap();return;
 }
 mapStatus("Conectando…",true);
 const since=history?new Date(day+"T00:00:00-05:00"):null;
 const source=collection(db,"eventos");
 // Evitar descargar el historial completo o exigir un índice compuesto en el proyecto compartido.
 const q=history?query(source,where("timestamp",">=",since),where("timestamp","<",new Date(+since+86400000))):
  query(source,where("estado","in",["nuevo","atendido"]));
 stopEvents=onSnapshot(q,{includeMetadataChanges:true},snap=>{
  if(key!==queryId)return;
  if(snap.metadata.fromCache||snap.metadata.hasPendingWrites){
   confirmed=false;mapStatus("Sin confirmar · Esperando conexión",true);drawMap(false);return;
  }
  events=snap.docs.map(d=>({...d.data(),id:d.id})).sort((a,b)=>(b.timestamp?.toMillis?.()||0)-(a.timestamp?.toMillis?.()||0));
  confirmed=true;mapStatus("● En vivo");drawMap();
 },()=>{
  if(key!==queryId)return;
  confirmed=false;mapStatus("No se pudieron consultar los SOS",true);$("retryMap").hidden=false;
  events=[];drawMap(false);
 });
}
const changes={nuevo:"atendido",atendido:"finalizado"};
function actionButton(r){
 const finish=r.estado==="atendido";
 const button=el("button",finish?"Finalizar SOS":"Iniciar atención");
 button.className="advance"+(finish?" finish":"");
 button.disabled=!confirmed||saving;
 button.onclick=()=>{
  if(!confirmed||saving)return;
  pendingChange={id:r.id,from:r.estado,to:changes[r.estado],version:mapVersion};
  $("question").textContent=finish?"¿Marcar este SOS como finalizado?":"¿Iniciar la atención de este SOS?";
  $("summary").textContent=[clean(r.nombres),clean(r.apellidos),when(r),position(r)?.join(", ")].filter(Boolean).join(" · ");
  $("closeReason").hidden=!finish;
  const reason=$("sosReason");
  reason.value="";
  reason.required=finish;
  reason.setCustomValidity("");
  $("confirmChange").textContent=finish?"Sí, finalizar":"Sí, iniciar";
  $("decision").showModal();if(finish)reason.focus();
 };
 return button;
}
$("cancelChange").onclick=()=>$("decision").close();
$("sosReason").oninput=()=>$("sosReason").setCustomValidity("");
$("confirmChange").onclick=async()=>{
 const change=pendingChange;
 if(!change||saving||change.version!==mapVersion)return;
 const {id,from,to}=change;
 const input=$("sosReason");
 const reason=to==="finalizado"?input.value.trim():"";
 if(to==="finalizado"&&(!reason||reason.length>500)){
  input.setCustomValidity("Escribe qué se atendió para finalizar el SOS.");
  input.reportValidity();return;
 }
 $("decision").close();pendingChange=null;
 const update=to==="finalizado"?{estado:to,motivoAtencion:reason}:{estado:to};
 if(!confirmed||!events.some(r=>r.id===id&&r.estado===from)){
  notice("El SOS cambió o se perdió la conexión. Revisa la lista.",true);return;
 }
 saving=true;notice("Guardando el estado…");drawMap();
 try{
  if(example){
   Object.assign(demoEvents.find(r=>r.id===id),update);
   updateSosMonitor("live",demoEvents.some(row=>row.estado==="nuevo"));
  }else{
   const ref=doc(db,"eventos",id);
   await runTransaction(db,async tx=>{
    const current=await tx.get(ref);
    if(!current.exists()||current.get("estado")!==from||changes[from]!==to)throw Error("changed");
    tx.update(ref,update);
   });
  }
  if(change.version===mapVersion)notice(to==="finalizado"?"SOS finalizado. Puedes consultarlo en Finalizados.":"SOS en atención.");
 }catch(err){
  if(change.version===mapVersion)notice(err.message==="changed"?"Otro operador modificó este SOS. Revisa su estado.":"No se pudo guardar. Revisa la conexión y los permisos.",true);
 }finally{
  saving=false;if(map)drawMap();
 }
};
const start=Date.now();
function position(r){
 const {latitude:y,longitude:x}=r.ubicacion||{};
 return Number.isFinite(y)&&Number.isFinite(x)&&Math.abs(y)<=90&&Math.abs(x)<=180?[y,x]:null;
}
function fit(){
 const points=filtered.map(position).filter(Boolean);
 if(points.length)map.fitBounds(points,{padding:[45,45],maxZoom:16,animate:false});
}
function drawMap(ready=confirmed){
 const list=$("sosList");list.replaceChildren();markers.clearLayers();
 filtered=events.filter(r=>isHistory()?r.estado==="finalizado"&&r.timestamp?.toDate&&peruDay(r.timestamp.toDate())===$("historyDay").value:
  (r.estado==="nuevo"||r.estado==="atendido")&&(!$("filter").value||r.estado===$("filter").value));
 if(!isHistory())filtered.sort((a,b)=>Number(b.estado==="nuevo")-Number(a.estado==="nuevo"));
 $("sosCount").textContent=(isHistory()?"Finalizados · ":"SOS activos · ")+filtered.length;
 const count=filtered.filter(position).length;
 $("located").textContent=count+" en el mapa · "+(filtered.length-count)+" sin ubicación";
 $("fit").disabled=!count;
 if(!filtered.length)list.append(el("p",ready?"No hay SOS para este filtro.":"Sin datos confirmados."));
 if(!filtered.some(r=>r.id===focusId))focusId=null;
 const bounds=map.getBounds();
 if(count&&(initialFit||!focusId||!filtered.some(r=>position(r)&&bounds.contains(position(r))))){fit();initialFit=false}
 filtered.forEach((r,i)=>{
  const pos=position(r),done=r.estado==="finalizado",fresh=r.estado==="nuevo",label=(i+1)+" · "+(done?"Finalizado":fresh?"Nuevo":"En atención");
  const b=el("button","");b.classList.toggle("serving",!fresh&&!done);b.classList.toggle("done",done);b.classList.toggle("active",r.id===focusId);
  b.append(el("strong",label),el("span",[clean(r.nombres),clean(r.apellidos)].join(" ").trim()||"SOS ciudadano"),el("time",when(r)));
  if(done&&clean(r.motivoAtencion))b.append(el("span",clean(r.motivoAtencion)));
  list.append(b);if(!done)list.append(actionButton(r));
  if(!pos){b.append(el("span","Sin ubicación válida"));b.disabled=true;return}
  const coords=pos.map(v=>v.toFixed(5)).join(", ");
  const popup=el("div","");
  popup.append(el("strong",label),el("p",when(r)),el("p",coords));
  if(done&&clean(r.motivoAtencion))popup.append(el("p",clean(r.motivoAtencion)));
  if(clean(r.celular))popup.append(el("p","Celular: "+clean(r.celular)));
  const a=el("a","Abrir en Google Maps");a.target="_blank";a.rel="noopener noreferrer";
  a.href="https://www.google.com/maps/search/?api=1&query="+pos.join(",");popup.append(a);if(!done)popup.append(actionButton(r));
  const marker=L.marker(pos,{title:label,icon:L.divIcon({className:"pin"+(done?" done":fresh?"":" serving"),html:String(i+1),iconSize:[34,34],popupAnchor:[0,-16]})}).addTo(markers).bindPopup(popup);
  marker.on("popupopen",()=>{focusId=r.id;list.querySelectorAll("button").forEach(other=>other.classList.toggle("active",other===b))});
  b.onclick=()=>{map.setView(pos,Math.max(16,map.getZoom()),{animate:false});marker.openPopup();if(innerWidth<=780)$("mapCard").scrollIntoView({behavior:"smooth"})};
 });
}
$("filter").onchange=()=>{
 initialFit=true;focusId=null;notice("");
 if(isHistory()!==!$("dayLabel").hidden)subscribeSOS();else drawMap();
};
$("historyDay").onchange=()=>{initialFit=true;focusId=null;notice("");subscribeSOS()};
$("fit").onclick=()=>{map.closePopup();focusId=null;fit()};
$("retryMap").onclick=subscribeSOS;

// Enable the controls once the handlers have been registered.
$("error").textContent="";
$("enter").disabled=$("demo").disabled=false;
