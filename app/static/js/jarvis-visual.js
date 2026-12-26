"use strict";
(() => {
 const stage=document.querySelector(".interface"),canvas=document.getElementById("jarvis-core");
 if(!stage||!canvas)return;
 const modeLabel=document.getElementById("jarvis-mode-label"),stageStatus=document.getElementById("jarvis-stage-status"),voiceIndicator=document.getElementById("jarvis-voice-indicator"),clock=document.getElementById("jarvis-clock"),sideClock=document.getElementById("jarvis-side-clock");
 const labels={idle:["REACTOR STANDBY","AWAITING YOUR COMMAND"],listening:["VOICE INPUT ACTIVE","LISTENING FOR COMMAND"],thinking:["PROCESSING REQUEST","ANALYZING YOUR INPUT"],speaking:["JARVIS RESPONDING","TRANSMITTING VOICE RESPONSE"]};
 window.jarvisSetMode=(mode)=>{const safe=labels[mode]?mode:"idle";stage.dataset.mode=safe;if(modeLabel)modeLabel.textContent=labels[safe][0];if(stageStatus)stageStatus.textContent=labels[safe][1];if(voiceIndicator)voiceIndicator.textContent=safe==="listening"?"LISTENING":safe==="speaking"?"OUTPUT ACTIVE":"READY";};
 const updateClock=()=>{const now=new Date().toLocaleTimeString("en-GB",{hour12:false});if(clock)clock.textContent=now;if(sideClock)sideClock.textContent=now;};updateClock();setInterval(updateClock,1000);
 if(!window.THREE){canvas.hidden=true;return;}
 const T=window.THREE;let renderer,scene,camera,reactor,innerRing,outerRing,energyRing,core,spokes,particles,frame;
 try{
  renderer=new T.WebGLRenderer({canvas,alpha:true,antialias:true});renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,2));renderer.setSize(canvas.clientWidth||300,canvas.clientHeight||260,false);
  scene=new T.Scene();camera=new T.PerspectiveCamera(38,1,.1,100);camera.position.set(0,0,7.2);
  scene.add(new T.AmbientLight(0xffd9a0,1.25));const key=new T.PointLight(0xff6b32,5,12);key.position.set(2,2,4);scene.add(key);const fill=new T.PointLight(0xffc45b,3,10);fill.position.set(-3,-2,2);scene.add(fill);
  reactor=new T.Group();scene.add(reactor);
  const housing=new T.Mesh(new T.CylinderGeometry(1.08,1.18,.22,12),new T.MeshStandardMaterial({color:0x7d3022,metalness:.92,roughness:.25}));housing.rotation.x=Math.PI/2;reactor.add(housing);
  const face=new T.Mesh(new T.CircleGeometry(.98,12),new T.MeshBasicMaterial({color:0x160b09}));face.position.z=.13;reactor.add(face);
  const torus=(radius,tube,color,z,segments=96)=>{const m=new T.Mesh(new T.TorusGeometry(radius,tube,12,segments),new T.MeshStandardMaterial({color,metalness:.78,roughness:.22,emissive:color,emissiveIntensity:.45}));m.position.z=z;reactor.add(m);return m;};
  outerRing=torus(.91,.045,0xffbd58,.2);innerRing=torus(.68,.028,0xff5b32,.24);energyRing=torus(.43,.018,0xffd98a,.28);
  core=new T.Mesh(new T.CircleGeometry(.37,12),new T.MeshBasicMaterial({color:0xff8b43}));core.position.z=.22;reactor.add(core);
  const glow=new T.Mesh(new T.CircleGeometry(.27,32),new T.MeshBasicMaterial({color:0xffd68a,transparent:true,opacity:.9}));glow.position.z=.3;reactor.add(glow);
  const rayGeo=new T.BufferGeometry(),rayPositions=[];for(let i=0;i<12;i++){const a=i*Math.PI/6;rayPositions.push(Math.cos(a)*.49,Math.sin(a)*.49,.26,Math.cos(a)*.83,Math.sin(a)*.83,.26);}
  rayGeo.setAttribute("position",new T.Float32BufferAttribute(rayPositions,3));spokes=new T.LineSegments(rayGeo,new T.LineBasicMaterial({color:0xffd17a,transparent:true,opacity:.85}));reactor.add(spokes);
  const count=420,pos=new Float32Array(count*3);for(let i=0;i<count;i++){const r=1.5+Math.random()*2.2,a=Math.random()*Math.PI*2;pos[i*3]=Math.cos(a)*r;pos[i*3+1]=Math.sin(a)*r;pos[i*3+2]=(Math.random()-.5)*1.4;}
  const pg=new T.BufferGeometry();pg.setAttribute("position",new T.BufferAttribute(pos,3));particles=new T.Points(pg,new T.PointsMaterial({color:0xffbd58,size:.018,transparent:true,opacity:.72}));scene.add(particles);
  const resize=()=>{const w=Math.max(1,canvas.clientWidth),h=Math.max(1,canvas.clientHeight);renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();};if(window.ResizeObserver)new ResizeObserver(resize).observe(canvas.parentElement);else window.addEventListener("resize",resize);resize();
  const tick=(t)=>{frame=requestAnimationFrame(tick);const time=t*.001,mode=stage.dataset.mode||"idle",pulse=mode==="listening"?.12:mode==="thinking"?.2:mode==="speaking"?.24:.045;reactor.rotation.z=time*.08;outerRing.rotation.z=-time*.18;innerRing.rotation.z=time*.28;energyRing.rotation.z=-time*.42;const scale=1+Math.sin(time*(mode==="thinking"?5:2))*pulse;core.scale.setScalar(scale);particles.rotation.z=-time*.025;renderer.render(scene,camera);};tick(0);
  window.addEventListener("pagehide",()=>cancelAnimationFrame(frame),{once:true});
 }catch(error){console.warn("JARVIS reactor visualization unavailable:",error);canvas.hidden=true;}
 const voiceStatus=document.getElementById("jarvis-voice-status");
 if(voiceStatus&&window.MutationObserver)new MutationObserver(()=>{const s=voiceStatus.textContent.toLowerCase();if(s.includes("listening"))window.jarvisSetMode("listening");else if(s.includes("processing")||s.includes("command received"))window.jarvisSetMode("thinking");else if(s.includes("speaking"))window.jarvisSetMode("speaking");else if(s.includes("ready")||s.includes("disabled")||s.includes("unavailable"))window.jarvisSetMode("idle");}).observe(voiceStatus,{childList:true,subtree:true,characterData:true});
 const messages=document.getElementById("messages");if(messages&&window.MutationObserver)new MutationObserver(()=>{if(document.getElementById("typing-indicator"))window.jarvisSetMode("thinking");}).observe(messages,{childList:true,subtree:true});
 window.jarvisSetMode("idle");
})();