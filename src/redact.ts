/* Solid boxes over parts of a picture before it is uploaded. Everything here runs in the visitor's browser:
 * the picture is drawn on a canvas, the boxes are painted into it, and only that new file goes to the server.
 * When a file can't be edited, or the finished file can't be checked, it is not uploaded.
 * The script is part of the start page's inline script and uses its helpers ($, row, one, up, say). */

export const REDACT_CSS = `
.bo{display:flex;align-items:center;gap:10px;margin-top:14px;font-size:14px;cursor:pointer;width:fit-content}
.bo input{appearance:auto;width:18px;height:18px;margin:0;padding:0;flex:none;accent-color:var(--root);cursor:pointer}
.bo input:focus{box-shadow:none}.bo input:focus-visible,.bx:focus-visible{outline:2px solid var(--root);outline-offset:2px}
.held{flex-wrap:wrap}.held p{flex:1 1 220px;margin:0;font-size:14px;overflow-wrap:anywhere}
#ed{width:min(1120px,calc(100vw - 32px));height:calc(100dvh - 32px);max-width:none;max-height:none;padding:0;border:0;border-radius:20px;background:var(--paper);color:var(--ink);overflow:hidden}
#ed[open]{display:flex;flex-direction:column}#ed::backdrop{background:rgba(26,18,22,.6)}
.edh{padding:16px 20px 12px}.edh h2{font:500 14px/1.4 var(--mono);letter-spacing:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.edh p{margin:4px 0 0;font-size:14px;line-height:1.45;color:var(--ink60)}
#edv{flex:1;min-height:0;display:flex;overflow:auto;padding:24px;background:var(--warm);touch-action:none;cursor:crosshair;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none}
#edg{position:relative;flex:none;margin:auto}#edc{display:block;width:100%;height:100%}
.bx{appearance:none;position:absolute;border:0;border-radius:0;padding:0;background:#000;box-shadow:0 0 0 1px rgba(255,255,255,.75);cursor:move}
.bx.on{box-shadow:0 0 0 2px #fff,0 0 0 4px var(--bloom);z-index:1}
.bx i{display:none;position:absolute;right:-14px;bottom:-14px;width:28px;height:28px;cursor:nwse-resize}
.bx i:after{content:"";position:absolute;inset:7px;border-radius:50%;background:var(--bloom);border:2px solid #fff}
.bx.on i{display:block}
.edf{display:flex;flex-wrap:wrap;align-items:center;gap:10px;padding:14px 20px}.edf .sp{flex:1}
.edf .btn[disabled]{opacity:.45;pointer-events:none}.edf .z{min-width:38px;justify-content:center}
#edm{flex-basis:100%;margin:0;font-size:14px;color:var(--root)}#edm:empty{display:none}
@media (max-width:640px){#ed{width:100vw;height:100dvh;border-radius:0}.edh{padding:12px 16px 10px}.edf{padding:12px 16px}.edf .sp{flex-basis:100%;height:0}.edf .end{flex:1;justify-content:center}}
`;

export const REDACT_TOGGLE = `<label class="bo"><input type="checkbox" id="bo" autocomplete="off">Black out parts of a picture before it’s uploaded</label>`;

export const REDACT_DIALOG = `<dialog id="ed" aria-labelledby="edt" aria-describedby="edd"><div class="edh"><h2 id="edt"></h2><p id="edd">Drag over what nobody should see. Your original stays on this device.<span class="touch"> Two fingers zoom and move.</span></p></div>
<div id="edv"><div id="edg"><canvas id="edc"></canvas></div></div>
<div class="edf"><p id="edm" role="alert"></p><button class="btn ghost sm" id="eda" type="button" autofocus>Add box</button><button class="btn ghost sm" id="edr" type="button" disabled>Remove box</button><button class="btn ghost sm z" id="edo" type="button" aria-label="Zoom out">−</button><button class="btn ghost sm z" id="edi" type="button" aria-label="Zoom in">+</button><span class="sp"></span><button class="btn ghost sm end" id="edx" type="button">Don’t upload</button><button class="btn sm end" id="edu" type="button">Upload</button></div><p class="sr" id="eds" role="status"></p></dialog>`;

export const REDACT_JS = String.raw`
// Boxes need one flat picture. Anything animated would lose all but its first frame, so it is turned down.
function still(b){const s=(i,n)=>String.fromCharCode(...b.subarray(i,i+n)),u=i=>((b[i]<<24)|(b[i+1]<<16)|(b[i+2]<<8)|b[i+3])>>>0;
if(s(0,4)==='GIF8')return false;
if(s(0,4)==='RIFF'&&s(8,4)==='WEBP')return!(s(12,4)==='VP8X'&&b[20]&2);
if(s(1,3)==='PNG'){for(let i=8;i+8<=b.length;i+=u(i)+12){const t=s(i+4,4);if(t==='acTL')return false;if(t==='IDAT')break}return true}
if(s(4,4)==='ftyp')return!/avis|msf1|hevc/.test(s(8,Math.min(u(0),256)-8));
return true}
// Whole pixels, rounded outwards: a box edge between two pixels would leave a see-through line of the original.
function whole(x0,y0,x1,y1,w,h){const c=(v,m)=>Math.min(m,Math.max(0,v)),x=Math.floor(c(Math.min(x0,x1),w)),y=Math.floor(c(Math.min(y0,y1),h));return{x,y,w:Math.ceil(c(Math.max(x0,x1),w))-x,h:Math.ceil(c(Math.max(y0,y1),h))-y}}

const redact=(()=>{
const D=$('#ed'),V=$('#edv'),G=$('#edg'),C=$('#edc'),X=C.getContext('2d'),tell=t=>{$('#eds').textContent=t};
let Q=[],cur=null,bmp=null,boxes=[],on=null,z=1,fit=1,nth=0,saving=false,op=null,pinch=null;const pts=new Map();

// queue: pictures open one after the other
const title=()=>{$('#edt').textContent=(nth+Q.length>1?nth+' of '+(nth+Q.length)+' · ':'')+cur.name};
async function next(){if(cur)return;const f=Q.shift();if(!f){nth=0;if(D.open)D.close();return}
cur=f;nth++;let b=null,big=false;
try{if(/^image\/(?!svg)/.test(f.type)&&f.size<=100*MiB&&still(new Uint8Array(await f.arrayBuffer())))b=await createImageBitmap(f)}catch(e){}
if(cur!==f){if(b)b.close();return}
if(b){C.width=b.width;C.height=b.height;X.fillRect(b.width-1,b.height-1,1,1);
// browsers silently give up on a canvas that is too large
try{big=!X.getImageData(b.width-1,b.height-1,1,1).data[3]}catch(e){big=true}}
if(!b||big){if(b)b.close();C.width=C.height=1;cur=null;held(f,big?' is too large to edit in this browser.':' can’t be edited here. Boxes work on still pictures only.');return next()}
bmp=b;paint();title();boxes.forEach(x=>x.el.remove());boxes=[];pick(null);z=1;$('#edm').textContent='';if(!D.open)D.showModal();layout();V.scrollTo(0,0)}
function held(f,t){const d=row('held'),p=document.createElement('p'),a=document.createElement('button'),c=document.createElement('button');p.textContent=f.name+t+' It hasn’t been uploaded.';
a.className='btn ghost sm';a.type=c.type='button';a.textContent='Upload it as it is';a.onclick=()=>{d.remove();one(f)};c.className='x';c.textContent='Dismiss';c.onclick=()=>d.remove();d.append(p,a,c);say(p.textContent)}
function leave(f){if(bmp)bmp.close();bmp=null;cur=null;saving=false;op=pinch=null;pts.clear();C.width=C.height=1;boxes.forEach(x=>x.el.remove());boxes=[];pick(null);if(f)one(f);next()}
const paint=()=>{X.clearRect(0,0,C.width,C.height);X.drawImage(bmp,0,0)};

// view
const scale=()=>fit*z;
function layout(){if(!bmp)return;const w=V.offsetWidth-48,h=V.offsetHeight-48,all=Math.min(1,w/bmp.width,h/bmp.height),wide=Math.min(1,w/bmp.width);
// a long scroll capture would be a thin strip, so it fills the width and scrolls
fit=all<wide*.4?wide:all;G.style.width=bmp.width*scale()+'px';G.style.height=bmp.height*scale()+'px'}
function zoom(v,cx,cy){const r=G.getBoundingClientRect(),q=V.getBoundingClientRect();if(cx==null){cx=q.left+q.width/2;cy=q.top+q.height/2}
const rx=(cx-r.left)/r.width,ry=(cy-r.top)/r.height;z=Math.min(Math.max(8,2/fit),Math.max(1,v));layout();const n=G.getBoundingClientRect();V.scrollLeft+=n.left+rx*n.width-cx;V.scrollTop+=n.top+ry*n.height-cy}
new ResizeObserver(layout).observe(D);
$('#edi').onclick=()=>zoom(z*1.5);$('#edo').onclick=()=>zoom(z/1.5);
V.addEventListener('wheel',e=>{if(e.ctrlKey){e.preventDefault();zoom(z*Math.exp(-e.deltaY/200),e.clientX,e.clientY)}},{passive:false});

// boxes, kept in picture pixels
function put(b,r){Object.assign(b,r);const s=b.el.style;s.left=b.x/bmp.width*100+'%';s.top=b.y/bmp.height*100+'%';s.width=b.w/bmp.width*100+'%';s.height=b.h/bmp.height*100+'%'}
function make(r){const el=document.createElement('button'),b={el};el.type='button';el.className='bx';el.setAttribute('aria-label','Black box. Arrow keys move it, Shift and arrow keys resize it, Delete removes it.');el.append(document.createElement('i'));
el.onfocus=()=>pick(b);el.onkeydown=e=>key(e,b);G.append(el);boxes.push(b);put(b,r);return b}
function pick(b){on=b;boxes.forEach(x=>x.el.classList.toggle('on',x===b));$('#edr').disabled=!b;$('#edu').textContent=boxes.length?'Upload':'Upload without boxes'}
function drop1(b){b.el.remove();boxes=boxes.filter(x=>x!==b);pick(null)}
function remove(b){drop1(b);tell('Box removed');const l=boxes[boxes.length-1];(l?l.el:$('#eda')).focus()}
const clamp=(v,m)=>Math.min(Math.max(0,v),m);
const moved=(b,x,y)=>({x:clamp(Math.round(x),bmp.width-b.w),y:clamp(Math.round(y),bmp.height-b.h)});
const sized=(b,w,h)=>({w:Math.max(1,Math.min(Math.ceil(w),bmp.width-b.x)),h:Math.max(1,Math.min(Math.ceil(h),bmp.height-b.y))});
function key(e,b){if(saving)return;if(e.key==='Delete'||e.key==='Backspace'){e.preventDefault();return remove(b)}
const k={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key];if(!k)return;e.preventDefault();
// a step is 8 pixels on screen, so zooming in makes it finer
const s=Math.max(1,Math.round(8/scale())),dx=k[0]*s,dy=k[1]*s;put(b,e.shiftKey?sized(b,b.w+dx,b.h+dy):moved(b,b.x+dx,b.y+dy));b.el.scrollIntoView({block:'nearest',inline:'nearest'})}
$('#edr').onclick=()=>{if(on&&!saving)remove(on)};
$('#eda').onclick=()=>{if(!bmp||saving)return;const q=V.getBoundingClientRect(),p=at(q.left+q.width/2,q.top+q.height/2),s=scale(),o=boxes.length%6*14/s,w=70/s,h=16/s;
const b=make(whole(p.x+o-w,p.y+o-h,p.x+o+w,p.y+o+h,bmp.width,bmp.height));b.el.focus();tell('Box added')};

// drawing, moving and resizing with a mouse, pen or finger; a second finger zooms and moves the picture instead
const at=(cx,cy)=>{const r=G.getBoundingClientRect();return{x:clamp((cx-r.left)/r.width*bmp.width,bmp.width),y:clamp((cy-r.top)/r.height*bmp.height,bmp.height)}};
const inside=e=>{const r=V.getBoundingClientRect();return e.clientX<r.left+V.clientWidth&&e.clientY<r.top+V.clientHeight};
const two=()=>{const[a,b]=[...pts.values()];return{d:Math.hypot(a.x-b.x,a.y-b.y)||1,x:(a.x+b.x)/2,y:(a.y+b.y)/2}};
function undo(){if(!op)return;if(op.was)put(op.b,op.was);else if(op.b)drop1(op.b);op=null}
V.onmousedown=e=>{if(inside(e))e.preventDefault()};
V.onpointerdown=e=>{if(!bmp||saving||e.button||!inside(e))return;V.setPointerCapture(e.pointerId);pts.set(e.pointerId,{x:e.clientX,y:e.clientY});
if(pts.size===2){undo();pinch={...two(),z}}if(pts.size>1)return;
const p=at(e.clientX,e.clientY),b=boxes.find(x=>x.el.contains(e.target));
if(b){b.el.focus({preventScroll:true});pick(b);op={k:e.target===b.el?'move':'size',b,p,was:{x:b.x,y:b.y,w:b.w,h:b.h}}}else op={k:'draw',b:null,p,cx:e.clientX,cy:e.clientY}};
V.onpointermove=e=>{if(!pts.has(e.pointerId))return;pts.set(e.pointerId,{x:e.clientX,y:e.clientY});
if(pinch){if(pts.size!==2)return;const t=two();V.scrollLeft-=t.x-pinch.x;V.scrollTop-=t.y-pinch.y;pinch.x=t.x;pinch.y=t.y;return zoom(pinch.z*t.d/pinch.d,t.x,t.y)}
if(!op)return;const p=at(e.clientX,e.clientY),w=op.was;
if(op.k==='move')put(op.b,moved(op.b,w.x+p.x-op.p.x,w.y+p.y-op.p.y));
else if(op.k==='size')put(op.b,sized(op.b,w.w+p.x-op.p.x,w.h+p.y-op.p.y));
else{if(!op.b&&Math.hypot(e.clientX-op.cx,e.clientY-op.cy)<4)return;const r=whole(op.p.x,op.p.y,p.x,p.y,bmp.width,bmp.height);if(op.b)put(op.b,r);else{op.b=make(r);pick(op.b)}}};
V.onpointerup=V.onpointercancel=e=>{if(!pts.delete(e.pointerId))return;if(e.type==='pointercancel')undo();
if(op){const b=op.b,d=op.k==='draw';op=null;if(!b){pick(null);$('#eda').focus({preventScroll:true})}else if(d){if(b.w*scale()<4||b.h*scale()<4)drop1(b);else b.el.focus({preventScroll:true})}}
if(!pts.size)pinch=null};

// The finished file is opened again and has to be black under every box. Some privacy settings hand out a scrambled canvas.
async function covered(blob){const b=await createImageBitmap(blob),c=document.createElement('canvas');c.width=c.height=1;const x=c.getContext('2d',{willReadFrequently:true});let ok=b.width===bmp.width&&b.height===bmp.height;
for(const r of boxes)for(const[u,v]of[[.5,.5],[.25,.25],[.75,.25],[.25,.75],[.75,.75]]){x.clearRect(0,0,1,1);x.drawImage(b,Math.floor(r.x+r.w*u),Math.floor(r.y+r.h*v),1,1,0,0,1,1);const d=x.getImageData(0,0,1,1).data;if(d[0]>60||d[1]>60||d[2]>60||d[3]<255)ok=false}
b.close();return ok}
const KIND={'image/jpeg':'image/jpeg','image/heic':'image/jpeg','image/heif':'image/jpeg','image/webp':'image/webp','image/avif':'image/webp'},EXT={'image/jpeg':/\.(jpe?g|jpe|jfif)$/i,'image/png':/\.png$/i,'image/webp':/\.webp$/i};
async function save(){const f=cur;if(!f||!bmp||saving)return;if(!boxes.length)return leave(f);
saving=true;undo();const u=$('#edu');u.disabled=true;u.textContent='Saving …';$('#edm').textContent='';let out=null;
try{X.fillStyle='#000';for(const b of boxes)X.fillRect(b.x,b.y,b.w,b.h);
out=await new Promise(r=>C.toBlob(r,KIND[f.type]||'image/png',.92));if(cur===f&&(!out||!EXT[out.type]||!await covered(out)))out=null}catch(e){out=null}
u.disabled=false;if(cur!==f)return;
if(!out){saving=false;paint();pick(on);$('#edm').textContent='The boxes couldn’t be saved, so nothing was uploaded. A privacy setting in your browser may be blocking picture editing.';return}
leave(new File([out],EXT[out.type].test(f.name)?f.name:f.name.replace(/\.[^.]*$/,'')+'.'+out.type.slice(6).replace('jpeg','jpg'),{type:out.type}))}
$('#edu').onclick=save;$('#edx').onclick=()=>leave();
// Esc and the back gesture close the dialog: the open picture is not uploaded
D.onclose=()=>{if(cur&&bmp){say(cur.name+' wasn’t uploaded');leave()}};
D.ondragover=e=>e.preventDefault();D.ondrop=e=>{e.preventDefault();up(e.dataTransfer.files)};
return fl=>{Q.push(...fl);if(cur&&bmp)title();next()}})();
`;
