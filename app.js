'use strict';
const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const icons = name => '<svg aria-hidden="true"><use href="#'+name+'"/></svg>';
const types = {
  income: ['Ahorro inicial','Sueldo','Trabajo extra','Ventas','Regalo','Otros'],
  expense: ['Comida','Transporte','Vivienda','Compras','Salud','Ocio','Servicios','Otros']
};
// Las versiones anteriores incluían fotos de muestra y un vehículo fijo.
function adapt(data){
  if(data.schema===2)return data;
  const title=data.title==='Mi primer carro'?'Mi meta':data.title;
  const subtitle=data.model==='Renault Logan · 2011'?'':data.model;
  const photos=data.photos.filter(p=>!['frente','trasera','lateral','interior','colombia'].includes(p.name));
  return {schema:2,title,subtitle,photos,entries:data.entries,goal:data.goal,theme:data.theme};
}
const media = matchMedia('(prefers-color-scheme:dark)');
const reduced = () => matchMedia('(prefers-reduced-motion:reduce)').matches;
let state = {schema:2, title:'Mi meta', subtitle:'', goal:600000, theme:'light', entries:[], photos:[]};
let db, revision=0, busy=false, current='home', photoIndex=0, period='week', offset=0, filter='all';
const pad = n => String(n).padStart(2,'0');
const iso = d => [d.getFullYear(),pad(d.getMonth()+1),pad(d.getDate())].join('-');
const dateOf = s => new Date(s+'T12:00:00');
const dateText = (d, options) => d.toLocaleDateString('es-ES',options).replaceAll(' de ',' ');
const labelDate = s => dateText(dateOf(s),{day:'numeric',month:'short',year:'numeric'});
const moneyParts = c => [(c<0?'−':'')+'$'+Math.floor(Math.abs(c)/100).toString().replace(/\B(?=(\d{3})+(?!\d))/g,'.'),','+pad(Math.abs(c)%100)];
const cash = c => moneyParts(c).slice(0,c%100?2:1).join('');
const inputAmount = n => n%100 ? (n/100).toFixed(2).replace('.',',') : String(n/100);
function cents(v){
  const raw=v.trim().replace(/^\$\s*/,'');
  const normalized=/^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(raw)?raw.replaceAll('.',''):raw;
  if(!/^\d{1,9}([,.]\d{1,2})?$/.test(normalized)) return 0;
  const [i,f='']=normalized.split(/[.,]/);
  return Number(i)*100+Number(f.padEnd(2,'0'));
}
function totals(entries){
  let income=0,expense=0;
  for(const e of entries) if(e.type==='income')income+=e.amount;else expense+=e.amount;
  return {income,expense,net:income-expense};
}
const check = ok=>{if(!ok)throw Error('Formato de copia no válido.')};
const validText=(s,max)=>typeof s==='string'&&s.length<=max&&s.trim().length>0;
const validAmount=n=>Number.isSafeInteger(n)&&n>0&&n<1e11;
function validate(data){
  check(validText(data.title,45)&&typeof data.subtitle==='string'&&data.subtitle.length<=54&&validAmount(data.goal));
  check(['auto','light','dark'].includes(data.theme)&&Array.isArray(data.entries)&&Array.isArray(data.photos));
  const ids=new Set();
  for(const e of data.entries){
    check(validText(e.id,70)&&!ids.has(e.id)&&validAmount(e.amount)&&['income','expense'].includes(e.type));
    check(types[e.type].includes(e.category)&&typeof e.note==='string'&&e.note.length<=100);
    check(typeof e.date==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(e.date)&&iso(dateOf(e.date))===e.date);
    ids.add(e.id);
  }
  const {income,expense}=totals(data.entries);
  check(Number.isSafeInteger(income)&&Number.isSafeInteger(expense));
  for(const p of data.photos){
    check(p.name==='personal'&&typeof p.src==='string'&&/^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(p.src));
  }
}
function openDB(){
  return new Promise((resolve,reject)=>{
    const req=indexedDB.open('logan.'+location.pathname.replace(/index\.html$/,''),1);
    req.onupgradeneeded=()=>req.result.createObjectStore('local');
    req.onerror=()=>reject(req.error);
    req.onsuccess=()=>{db=req.result;db.onversionchange=()=>db.close();resolve()};
  });
}
async function read(){
  const saved=await new Promise((resolve,reject)=>{
    const req=db.transaction('local').objectStore('local').get('data');
    req.onsuccess=()=>resolve(req.result);
    req.onerror=()=>reject(req.error);
  });
  if(saved&&saved.revision!==revision){
    const next=adapt(saved.state);validate(next);state=next; revision=saved.revision;return true;
  }
  return false;
}
// Compare revisions inside the same transaction to avoid overwriting a second window.
async function commit(next){
  if(busy)return false;
  busy=true;
  let conflict=false;
  try{
    validate(next);
    await new Promise((resolve,reject)=>{
      const tx=db.transaction('local','readwrite'), store=tx.objectStore('local'), req=store.get('data');
      tx.oncomplete=resolve;
      tx.onabort=()=>reject(tx.error);
      req.onsuccess=()=>{
        if((req.result?.revision||0)!==revision){conflict=true;tx.abort();return}
        store.put({state:next,revision:revision+1},'data');
      };
    });
    revision++;state=next;return true;
  }catch{
    if(conflict){
      await read();$$('dialog[open]').forEach(d=>d.close());render();gallery();
    }
    message(conflict?'Hubo cambios en otra ventana. Revisa los datos e inténtalo de nuevo.':'No se guardaron los cambios. Revisa el espacio disponible y los datos.');
    return false;
  }finally{busy=false}
}
let toastTimer;
function message(text,ms=3100){
  clearTimeout(toastTimer);
  const t=$('#toast'), top=$('dialog[open] .error');
  if(top){top.textContent=text;return}
  (document.querySelector('dialog[open]')||document.body).append(t);
  t.textContent=text;t.classList.add('show');toastTimer=setTimeout(()=>t.classList.remove('show'),ms);
}
function selected(id,key,value){
  $$('#'+id+' button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset[key]===value)));
}
function theme(){
  const dark=state.theme==='dark'||state.theme==='auto'&&media.matches;
  document.documentElement.classList.toggle('dark',dark);
  $('meta[name=theme-color]').content=dark?'#121212':'#F8F5F0';
  $('#toggle use').setAttribute('href',dark?'#moon':'#sun');
  $('#toggle').ariaLabel=dark?'Usar modo claro':'Usar modo oscuro';
  selected('theme','theme',state.theme);
}
media.addEventListener('change',theme);
async function changeTheme(value){
  if(await commit({...state,theme:value}))theme();
}
$('#toggle').onclick=()=>changeTheme(document.documentElement.classList.contains('dark')?'light':'dark');
$$('#theme button').forEach(b=>b.onclick=()=>changeTheme(b.dataset.theme));
const pct=(n,g)=>Math.min(100,Math.max(0,n/g*100));
let frame;
function render(old){
  theme();
  $('#title').textContent=state.title;
  $('#model').textContent=state.subtitle||'Ahorro acumulado';
  $('#rename').ariaLabel='Editar meta, '+state.title;
  document.title='logan. · '+state.title;
  $('#objective').textContent='de '+cash(state.goal);
  const {income,expense,net}=totals(state.entries);
  $('#income').textContent=cash(income);$('#expense').textContent=cash(expense);
  const progress=pct(net,state.goal);
  $('.track').setAttribute('aria-valuenow',progress.toFixed(2));
  $('#distance').textContent=net>=state.goal?'100% · ¡Llegaste a tu meta!':Math.floor(progress+1e-10)+'% · '+cash(state.goal-net)+' restantes';
  $('#goalText').textContent=state.title;
  const caption=document.createElement('small');
  caption.textContent=[state.subtitle,cash(state.goal)].filter(Boolean).join(' · ');$('#goalText').append(caption);
  cancelAnimationFrame(frame);
  const start=performance.now(),duration=old&&!reduced()?920:0;
  function draw(now){
    const t=duration?1-(1-Math.min(1,(now-start)/duration))**3:1;
    const value=t===1?net:Math.round(old.net+(net-old.net)*t);
    const pos=t===1?progress:old.progress+(progress-old.progress)*t;
    const [whole,frac]=moneyParts(value);
    $('#whole').textContent=whole;$('#fraction').textContent=frac;
    $('.road').style.setProperty('--pos',pos+'%');
    $('.road').style.setProperty('--ratio',pos/100);
    const box=$('#money');
    box.style.fontSize='';
    if(box.scrollWidth>box.clientWidth&&box.clientWidth)box.style.fontSize=(parseFloat(getComputedStyle(box).fontSize)*box.clientWidth/box.scrollWidth*.97)+'px';
    if(t<1)frame=requestAnimationFrame(draw);
  }
  draw(start);
  if(current==='activity')activity();
  if(old){
    const milestone=[100,75,50,25].find(m=>old.progress<m&&progress>=m);
    if(milestone)celebrate(milestone);
  }
}
function celebrate(m){
  const words={25:'¡Ya recorriste un cuarto del camino!',50:'¡Ya estás a mitad de camino!',75:'¡Solo queda el último tramo!',100:'¡Lo lograste! '+state.title+' ya está a tu alcance.'};
  message(m+'% · '+words[m],4100);
  if(reduced())return;
  for(let n=0;n<44;n++){
    const i=document.createElement('i');i.className='confetti';i.ariaHidden='true';
    i.style.cssText='left:'+Math.random()*100+'%;--wind:'+(Math.random()-.5)*180+'px;background:'+['#df7757','#eeae62','#c75b38','#988570'][n%4]+';animation-delay:'+Math.random()*.65+'s';
    document.body.append(i);setTimeout(()=>i.remove(),3200);
  }
}
function navigate(page){
  current=page;
  $$('nav button').forEach(b=>b.dataset.page===page?b.setAttribute('aria-current','page'):b.removeAttribute('aria-current'));
  $$('.page').forEach(s=>s.hidden=s.id!==page);
  $('main').scrollTop=0;
  if(page==='activity')activity();
  if(page==='home'){render();jump(photoIndex,false)}
}
$$('nav button').forEach(b=>b.onclick=()=>navigate(b.dataset.page));
function sheet(title,html){
  $('#heading').textContent=title;$('#content').innerHTML=html;$('#sheet').showModal();
}
$$('.dismiss').forEach(b=>b.onclick=()=>b.closest('dialog').close());
function ask(title,details,action){
  const d=$('#confirm');
  $('#question').textContent=title;$('#explain').textContent=details;
  $('#accept').textContent=action;$('#accept').onclick=()=>d.close('yes');
  d.returnValue='';d.showModal();$('.cancel').focus();
  return new Promise(resolve=>d.addEventListener('close',()=>resolve(d.returnValue==='yes'),{once:true}));
}
async function saveMoney(next){
  const net=totals(state.entries).net, progress=pct(net,state.goal);
  if(!await commit(next))return;
  $('#sheet').close();
  render({net,progress});
  navigator.storage?.persist?.().catch(()=>{});
}
function options(element,values){
  element.replaceChildren(...values.map(v=>new Option(v,v)));
}
function movement(entry){
  let type=entry?.type||'income';
  sheet(entry?'Editar movimiento':'Nuevo movimiento',`
    <form id="form">
    <div class="seg" id="kind"><button type="button" data-type="income">Ingreso</button><button type="button" data-type="expense">Gasto</button></div>
    <label>Importe ($)<input name="amount" placeholder="0,00" autocomplete="off" inputmode="decimal" required maxlength="15"></label>
    <div class="formrow"><label>Categoría<select name="category"></select></label>
    <label>Fecha<input name="date" type="date" min="1900-01-01" required></label></div>
    <label>Nota (opcional)<input name="note" maxlength="100" placeholder="¿De qué se trata?"></label>
    <div role="alert" class="error"></div><button class="primary">${entry?'Guardar cambios':'Guardar movimiento'}</button>
    ${entry?'<button type="button" class="danger">Eliminar movimiento</button>':''}</form>`);
  const f=$('#form'), fields=f.elements;
  function pick(k){
    type=k;selected('kind','type',k);options(fields.category,types[k]);
    if(entry?.type===k)fields.category.value=entry.category;
    else if(k==='income'&&state.entries.length)fields.category.value='Sueldo';
  }
  pick(type);$$('#kind button').forEach(b=>b.onclick=()=>pick(b.dataset.type));
  fields.date.max=iso(new Date());fields.date.value=entry?.date||fields.date.max;
  if(entry){
    fields.amount.value=inputAmount(entry.amount);fields.note.value=entry.note;
    $('.danger').onclick=async()=>{
      if(await ask('¿Eliminar movimiento?',entry.category+' · '+cash(entry.amount)+' · '+labelDate(entry.date),'Eliminar')){
        await saveMoney({...state,entries:state.entries.filter(e=>e.id!==entry.id)});
      }
    };
  }else fields.amount.focus();
  f.onsubmit=async ev=>{
    ev.preventDefault();
    const amount=cents(fields.amount.value);
    if(!amount){$('.error').textContent='Escribe un importe positivo con hasta dos decimales.';fields.amount.focus();return}
    const item={id:entry?.id||Array.from(crypto.getRandomValues(new Uint32Array(4))).join('-'),type,amount,category:fields.category.value,date:fields.date.value,note:fields.note.value.trim()};
    const entries=entry?state.entries.map(e=>e.id===item.id?item:e):[item,...state.entries];
    await saveMoney({...state,entries});
  };
}
$('#new').onclick=$('#addEntry').onclick=()=>movement();
$('#rename').onclick=$('#editGoal').onclick=()=>{
  sheet('Editar meta',`<form id="form"><label>Nombre de la meta<input name="title" placeholder="Ej. Viaje a la playa" required maxlength="45"></label>
    <label>Descripción (opcional)<input name="subtitle" placeholder="Ej. Vacaciones de diciembre" maxlength="54"></label>
    <label>Cantidad objetivo ($)<input name="amount" required inputmode="decimal" maxlength="15"></label>
    <div role="alert" class="error"></div><button class="primary">Guardar cambios</button></form>`);
  const f=$('#form'), fields=f.elements;
  fields.title.value=state.title;fields.subtitle.value=state.subtitle;fields.amount.value=inputAmount(state.goal);
  f.onsubmit=async ev=>{
    ev.preventDefault();
    const title=fields.title.value.trim(),subtitle=fields.subtitle.value.trim(),goal=cents(fields.amount.value);
    if(!title||!goal){$('.error').textContent='Escribe un nombre y una cantidad mayor que cero.';return}
    await saveMoney({...state,title,subtitle,goal});
  };
};
function activity(){
  const today=new Date(),weekly=period==='week';
  const from=new Date(today.getFullYear(),today.getMonth()+(weekly?0:offset),weekly?today.getDate()-(today.getDay()+6)%7+offset*7:1,12);
  const to=new Date(from.getFullYear(),from.getMonth()+(weekly?0:1),weekly?from.getDate()+6:0,12);
  $('#now').textContent=weekly?dateText(from,{day:'numeric',month:'short'})+' – '+labelDate(iso(to)):dateText(from,{month:'long',year:'numeric'});
  $('#forward').disabled=offset===0;
  selected('period','period',period);selected('filter','type',filter);
  const start=iso(from),end=iso(to);
  const inPeriod=state.entries.filter(e=>e.date>=start&&e.date<=end);
  const {income,expense,net}=totals(inPeriod);
  $('#netLabel').textContent=weekly?'Ahorro semanal':'Ahorro mensual';
  $('#net').textContent=cash(net);$('#periodIn').textContent=cash(income);$('#periodOut').textContent=cash(expense);
  const groups=Array.from({length:weekly?7:Math.ceil(to.getDate()/7)},(_,i)=>{
    const label=weekly?'LMXJVSD'[i]:String(i*7+1)+'–'+Math.min(i*7+7,to.getDate());
    return {label,...totals(inPeriod.filter(e=>weekly?(dateOf(e.date).getDay()+6)%7===i:Math.floor((dateOf(e.date).getDate()-1)/7)===i))};
  });
  const peak=Math.max(1,...groups.flatMap(g=>[g.income,g.expense]));
  $('#chart').innerHTML=groups.map(g=>`<div class="column" role="img" aria-label="${g.label}, ingresos ${cash(g.income)}, gastos ${cash(g.expense)}"><div class="pair"><i style="height:${100*g.income/peak}%"></i><i style="height:${100*g.expense/peak}%"></i></div>${g.label}</div>`).join('');
  $('#scope').options[1].textContent=weekly?'Semana elegida':'Mes elegido';
  const cat=$('#category').value;
  const entries=($('#scope').value==='range'?inPeriod:state.entries).filter(e=>(!cat||e.category===cat)&&(filter==='all'||e.type===filter)).sort((a,b)=>b.date.localeCompare(a.date));
  const list=$('#list');list.replaceChildren();
  if(!entries.length){
    list.innerHTML=state.entries.length?'<div class="empty">Sin movimientos para estos filtros.<br><button>Quitar filtros</button></div>':'<div class="empty">Aquí verás cada paso hacia tu meta.<br><button>Registrar mi primer movimiento</button></div>';
    list.querySelector('button').onclick=()=>{if(!state.entries.length)return movement();filter='all';$('#category').value='';$('#scope').value='all';activity()};
  }
  for(const e of entries){
    const b=document.createElement('button');
    b.className='entry '+e.type;
    const text=document.createElement('span'),small=document.createElement('small'),amount=document.createElement('strong');
    text.textContent=e.note||e.category;small.textContent=(e.note?e.category+' · ':'')+labelDate(e.date);
    amount.textContent=(e.type==='income'?'+':'−')+cash(e.amount);
    text.append(small);b.append(text,amount);b.onclick=()=>movement(e);list.append(b);
  }
}
options($('#category'),[...new Set([...types.income,...types.expense])]);
$('#category').prepend(new Option('Categorías',''));$('#category').value='';
$('#category').onchange=$('#scope').onchange=activity;
$$('#period button').forEach(b=>b.onclick=()=>{period=b.dataset.period;offset=0;activity()});
$$('#filter button').forEach(b=>b.onclick=()=>{filter=b.dataset.type;activity()});
$('#previous').onclick=()=>{offset--;activity()};
$('#forward').onclick=()=>{if(offset<0)offset++;activity()};
$('#now').onclick=()=>{offset=0;activity()};

const strip=$('.gallery'),viewer=$('#viewer');
function caption(){return 'Foto de mi meta'}
function counter(){
  const count=state.photos.length;
  $('#counter').textContent=count?(photoIndex+1)+' de '+count:'';
  const dots=$('#dots');dots.replaceChildren();
  const first=Math.max(0,Math.min(photoIndex-3,count-7));
  for(let i=first;i<Math.min(first+7,count);i++){
    const b=document.createElement('button');b.ariaLabel='Ir a la foto '+(i+1);
    if(i===photoIndex)b.setAttribute('aria-current','true');
    b.onclick=()=>jump(i);dots.append(b);
  }
}
function jump(i,smooth=true){
  photoIndex=Math.max(0,Math.min(i,state.photos.length-1));
  const slide=strip.children[photoIndex];
  if(slide)strip.scrollTo({left:slide.offsetLeft-strip.firstElementChild.offsetLeft,behavior:smooth&&!reduced()?'smooth':'instant'});
  counter();
}
strip.onscroll=()=>{
  if(!strip.clientWidth||!state.photos.length)return;
  const index=Math.min(state.photos.length-1,Math.max(0,Math.round(strip.scrollLeft/(strip.firstElementChild.offsetWidth+11))));
  if(index!==photoIndex){photoIndex=index;counter()}
};
function gallery(){
  strip.replaceChildren();
  $('.album .row').hidden=!state.photos.length;
  $('.pager').hidden=state.photos.length<2;
  strip.classList.toggle('single',state.photos.length<=1);
  if(!state.photos.length){
    strip.innerHTML='<button class="photo upload"><span class="photoIcon">'+icons('photo')+icons('plus')+'</span><strong>Añadir una foto</strong><span>Elige una imagen para tu meta</span></button>';
    strip.firstChild.onclick=()=>$('#photos').click();
  }
  state.photos.forEach((p,i)=>{
    const slide=document.createElement('button'),img=new Image();
    slide.className='photo';
    slide.ariaLabel='Ampliar foto '+(i+1)+', '+caption(p);
    img.src=p.src;img.alt=caption(p);img.draggable=false;
    slide.append(img);slide.onclick=()=>displayPhoto(i);strip.append(slide);
  });
  jump(photoIndex,false);
}
function zoom(on){
  const box=$('.zoom');box.classList.toggle('large',on);
  $('#magnify').textContent=on?'Reducir':'Ampliar';
  box.scrollTo((box.scrollWidth-box.clientWidth)/2,(box.scrollHeight-box.clientHeight)/2);
}
function displayPhoto(i){
  jump(i,false);
  $('.zoom img').src=state.photos[photoIndex].src;
  $('.zoom img').alt=caption(state.photos[photoIndex]);
  $('#position').textContent=$('#counter').textContent;
  $('#prevPhoto').style.visibility=$('#nextPhoto').style.visibility=state.photos.length<2?'hidden':'visible';
  $('#position').hidden=state.photos.length<2;
  $('#prevPhoto').disabled=photoIndex===0;
  $('#nextPhoto').disabled=photoIndex===state.photos.length-1;
  if(!viewer.open)viewer.showModal();zoom(false);
}
$('#prevPhoto').onclick=()=>displayPhoto(photoIndex-1);
$('#nextPhoto').onclick=()=>displayPhoto(photoIndex+1);
$('#magnify').onclick=$('.zoom img').onclick=()=>zoom(!$('.zoom').classList.contains('large'));
viewer.onkeydown=e=>{
  if(e.key==='ArrowLeft')$('#prevPhoto').click();
  if(e.key==='ArrowRight')$('#nextPhoto').click();
};
let touch;
$('.zoom').ontouchstart=e=>touch=e.touches.length===1?e.touches[0]:null;
$('.zoom').ontouchend=e=>{
  if(!touch||$('.zoom').classList.contains('large'))return;
  const dx=e.changedTouches[0].clientX-touch.clientX,dy=e.changedTouches[0].clientY-touch.clientY;
  if(Math.abs(dx)>55&&Math.abs(dx)>Math.abs(dy))$(dx>0?'#prevPhoto':'#nextPhoto').click();
};
$('#erase').onclick=async()=>{
  if(!await ask('¿Eliminar foto?','Se quitará de tu álbum en este dispositivo.','Eliminar'))return;
  if(await commit({...state,photos:state.photos.filter((_,i)=>i!==photoIndex)})){
    gallery();if(state.photos.length)displayPhoto(photoIndex);else viewer.close();
  }
};
async function encodePhoto(file){
  const img=new Image(),url=URL.createObjectURL(file);
  try{
    img.src=url;await img.decode();
    const scale=Math.min(1,1800/Math.max(img.naturalWidth,img.naturalHeight));
    const canvas=document.createElement('canvas');
    canvas.width=Math.max(1,Math.round(img.naturalWidth*scale));canvas.height=Math.max(1,Math.round(img.naturalHeight*scale));
    const ctx=canvas.getContext('2d');
    ctx.fillStyle='#f8f5f0';ctx.fillRect(0,0,canvas.width,canvas.height);
    ctx.drawImage(img,0,0,canvas.width,canvas.height);
    return {name:'personal',src:canvas.toDataURL('image/jpeg',.86)};
  }finally{URL.revokeObjectURL(url)}
}
$('#addPhoto').onclick=()=>$('#photos').click();
$('#photos').onchange=async e=>{
  const files=Array.from(e.target.files);e.target.value='';
  if(!files.length)return;
  const extra=[];
  for(const file of files){try{extra.push(await encodePhoto(file))}catch{}}
  if(extra.length&&await commit({...state,photos:[...state.photos,...extra]})){
    photoIndex=state.photos.length-extra.length;gallery();
  }
  if(extra.length<files.length)message('Alguna imagen no se pudo abrir. Prueba con JPEG o PNG.');
};

$('#replacePhoto').onclick=()=>$('#replacement').click();
$('#replacement').onchange=async e=>{
  const file=e.target.files[0],index=photoIndex,previous=state.photos[index];
  e.target.value='';
  if(!file)return;
  try{
    const photo=await encodePhoto(file);
    if(state.photos[index]!==previous)return;
    const photos=state.photos.slice();photos[index]=photo;
    if(await commit({...state,photos})){gallery();displayPhoto(index)}
  }catch{message('No se pudo abrir la foto. Prueba con JPEG o PNG.')}
};
$('#export').onclick=async()=>{
  const snapshot=state;
  try{
    const copy=snapshot;
    const blob=new Blob([JSON.stringify({format:'logan-1',data:copy})],{type:'application/json'});
    const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='logan-'+iso(new Date())+'.json';
    document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),60000);
  }catch{message('No se pudo crear la copia con todas las fotos.')}
};
$('#import').onclick=()=>$('#backup').click();
$('#backup').onchange=async e=>{
  const file=e.target.files[0];e.target.value='';if(!file)return;
  try{
    const {format,data}=JSON.parse(await file.text());
    const album=format==='logan-album-1';
    check(album||format==='logan-1');
    const next=album?{...state,photos:[...data.photos.map(p=>({name:'personal',src:p.src})),...state.photos]}:adapt(data);
    validate(next);
    for(const p of next.photos){const img=new Image();img.src=p.src;await img.decode()}
    const ok=album?await ask('¿Cargar el álbum?', 'Añade las imágenes del archivo a tus fotos actuales. Tus movimientos y ajustes se conservarán.', 'Cargar álbum'):
      await ask('¿Restaurar la copia?', 'Se reemplazarán tus datos actuales por '+next.entries.length+' movimientos, '+next.photos.length+' fotos y los ajustes de la copia.', 'Restaurar');
    if(ok&&await commit(next)){
      photoIndex=0;offset=0;filter='all';$('#category').value='';$('#scope').value='all';
      navigate('home');gallery();message(album?'Álbum cargado':'Copia restaurada');
    }
  }catch{message('Archivo inválido o incompleto. Se conservaron tus datos.')}
};
$('#install').onclick=()=>sheet('Instalar en iPhone','<p>Abre la dirección HTTPS de logan. en Safari y toca Compartir.</p><p>Elige <b>Añadir a pantalla de inicio</b>, activa «Abrir como app web» si aparece y toca Añadir.</p><p>Abre la app una vez con conexión. Si empezaste en Safari, exporta una copia y restáurala en el icono instalado.</p>');
$('#sources').onclick=()=>sheet('Privacidad y créditos','<p>Tus fotos y movimientos se guardan en este dispositivo. Al exportar una copia también se incluyen las fotos. Guarda ese archivo en un lugar privado.</p><p>DM Sans y Fraunces se distribuyen bajo la licencia SIL Open Font License.</p>');
async function start(){
  render();gallery();
  try{
    await openDB();
    if(await read()){render();gallery()}
    document.addEventListener('visibilitychange',async()=>{
      if(document.visibilityState==='visible'&&!busy&&!$('dialog[open]')&&await read()){render();gallery()}
    });
  }catch{
    message('No se pudo acceder a tus datos. Revisa los permisos de almacenamiento y vuelve a abrir la app.',12000);
  }
}
start();
if('serviceWorker' in navigator&&location.protocol!=='file:')navigator.serviceWorker.register('./sw.js').catch(()=>message('No se pudo preparar el modo sin conexión.'));

