"use strict";
(() => {
 const stage=document.querySelector(".interface"),canvas=document.getElementById("jarvis-core");
 if(!stage||!canvas)return;
 const modeLabel=document.getElementById("jarvis-mode-label"),stageStatus=document.getElementById("jarvis-stage-status"),voiceIndicator=document.getElementById("jarvis-voice-indicator"),clock=document.getElementById("jarvis-clock"),sideClock=document.getElementById("jarvis-side-clock");
 const labels={idle:["SYSTEM STANDBY","AWAITING YOUR COMMAND"],listening:["VOICE INPUT ACTIVE","LISTENING FOR COMMAND"],thinking:["PROCESSING REQUEST","ANALYZING YOUR INPUT"],speaking:["JARVIS RESPONDING","TRANSMITTING VOICE RESPONSE"]};
 window.jarvisSetMode=(mode)=>{const safe=labels[mode]?mode:"idle";stage.dataset.mode=safe;if(modeLabel)modeLabel.textContent=labels[safe][0];if(stageStatus)stageStatus.textContent=labels[safe][1];if(voiceIndicator)voiceIndicator.textContent=safe==="listening"?"LISTENING":safe==="speaking"?"OUTPUT ACTIVE":"READY";};
 const updateClock=()=>{const now=new Date().toLocaleTimeString("en-GB",{hour12:false});if(clock)clock.textContent=now;if(sideClock)sideClock.textContent=now;};updateClock();setInterval(updateClock,1000);
 if(!window.THREE){canvas.hidden=true;return;}
 const T=window.THREE;let renderer,scene,camera,core,wire,inner,ringA,ringB,particles,frame;
 try{
  renderer=new T.WebGLRenderer({canvas,alpha:true,antialias:true});renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,2));renderer.setSize(canvas.clientWidth||300,canvas.clientHeight||260,false);renderer.setClearColor(0,0);
  scene=new T.Scene();camera=new T.PerspectiveCamera(38,1,.1,100);camera.position.set(0,0,7.4);
  scene.add(new T.AmbientLight(0x75dfff,1.5));const key=new T.PointLight(0x23cfff,4,12);key.position.set(3,3,4);scene.add(key);const fill=new T.PointLight(0x176dff,3,10);fill.position.set(-3,-2,2);scene.add(fill);
  const group=new T.Group();scene.add(group);const geo=new T.IcosahedronGeometry(1.18,2);
  core=new T.Mesh(geo,new T.MeshPhysicalMaterial({color:0x073b5a,metalness:.72,roughness:.2,transparent:true,opacity:.48,emissive:0x032b48,emissiveIntensity:.8}));group.add(core);
  wire=new T.Mesh(geo,new T.MeshBasicMaterial({color:0x57eaff,wireframe:true,transparent:true,opacity:.62}));wire.scale.setScalar(1.012);group.add(wire);
  inner=new T.Mesh(new T.IcosahedronGeometry(.62,2),new T.MeshBasicMaterial({color:0x19bce8,wireframe:true,transparent:true,opacity:.5}));group.add(inner);
  ringA=new T.Mesh(new T.TorusGeometry(1.55,.008,8,120),new T.MeshBasicMaterial({color:0x36dfff,transparent:true,opacity:.78}));ringA.rotation.x=Math.PI/2.5;group.add(ringA);
  ringB=new T.Mesh(new T.TorusGeometry(1.78,.006,8,120),new T.MeshBasicMaterial({color:0x247eff,transparent:true,opacity:.7}));ringB.rotation.y=Math.PI/2.4;group.add(ringB);
  const count=650,pos=new Float32Array(count*3);for(let i=0;i<count;i++){const r=2.1+Math.random()*2.2,theta=Math.random()*Math.PI*2,phi=Math.acos(2*Math.random()-1);pos[i*3]=r*Math.sin(phi)*Math.cos(theta);pos[i*3+1]=r*Math.sin(phi)*Math.sin(theta);pos[i*3+2]=r*Math.cos(phi);}
  const pg=new T.BufferGeometry();pg.setAttribute("position",new T.BufferAttribute(pos,3));particles=new T.Points(pg,new T.PointsMaterial({color:0x4adfff,size:.018,transparent:true,opacity:.72}));scene.add(particles);
  const resize=()=>{const w=Math.max(1,canvas.clientWidth),h=Math.max(1,canvas.clientHeight);renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();};
  if(window.ResizeObserver)new ResizeObserver(resize).observe(canvas.parentElement);else window.addEventListener("resize",resize);resize();
  const tick=(t)=>{frame=requestAnimationFrame(tick);const time=t*.001;group.rotation.y=time*.18;group.rotation.x=Math.sin(time*.32)*.09;wire.rotation.y=-time*.12;inner.rotation.y=time*.42;inner.rotation.x=-time*.28;ringA.rotation.z=time*.22;ringB.rotation.x=Math.PI/2.4+Math.sin(time*.3)*.12;particles.rotation.y=-time*.025;const mode=stage.dataset.mode||"idle",pulse=mode==="listening"?.07:mode==="thinking"?.13:mode==="speaking"?.18:.035,scale=1+Math.sin(time*(mode==="thinking"?5:2))*pulse;core.scale.setScalar(scale);wire.scale.setScalar(scale*1.012);renderer.render(scene,camera);};tick(0);
  window.addEventListener("pagehide",()=>cancelAnimationFrame(frame),{once:true});
 }catch(error){console.warn("JARVIS 3D visualization unavailable:",error);canvas.hidden=true;}
 const voiceStatus=document.getElementById("jarvis-voice-status");
 if(voiceStatus&&window.MutationObserver)new MutationObserver(()=>{const s=voiceStatus.textContent.toLowerCase();if(s.includes("listening"))window.jarvisSetMode("listening");else if(s.includes("processing")||s.includes("command received"))window.jarvisSetMode("thinking");else if(s.includes("speaking"))window.jarvisSetMode("speaking");else if(s.includes("ready")||s.includes("disabled")||s.includes("unavailable"))window.jarvisSetMode("idle");}).observe(voiceStatus,{childList:true,subtree:true,characterData:true});
 const messages=document.getElementById("messages");if(messages&&window.MutationObserver)new MutationObserver(()=>{if(document.getElementById("typing-indicator"))window.jarvisSetMode("thinking");}).observe(messages,{childList:true,subtree:true});
 window.jarvisSetMode("idle");
})();