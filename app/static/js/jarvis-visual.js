"use strict";
import * as THREE from "https://esm.sh/three@0.160.0";
import { GLTFLoader } from "https://esm.sh/three@0.160.0/examples/jsm/loaders/GLTFLoader.js";

(() => {
 const stage=document.querySelector(".interface"),canvas=document.getElementById("jarvis-core");
 if(!stage||!canvas)return;
 const modeLabel=document.getElementById("jarvis-mode-label"),stageStatus=document.getElementById("jarvis-stage-status"),voiceIndicator=document.getElementById("jarvis-voice-indicator"),clock=document.getElementById("jarvis-clock"),sideClock=document.getElementById("jarvis-side-clock");
 const labels={idle:["MARK VII / STANDBY","SUIT DIAGNOSTICS READY"],listening:["VOICE INPUT ACTIVE","LISTENING FOR COMMAND"],thinking:["PROCESSING REQUEST","ANALYZING YOUR INPUT"],speaking:["JARVIS RESPONDING","TRANSMITTING VOICE RESPONSE"]};
 window.jarvisSetMode=(mode)=>{const safe=labels[mode]?mode:"idle";stage.dataset.mode=safe;if(modeLabel)modeLabel.textContent=labels[safe][0];if(stageStatus)stageStatus.textContent=labels[safe][1];if(voiceIndicator)voiceIndicator.textContent=safe==="listening"?"LISTENING":safe==="speaking"?"OUTPUT ACTIVE":"READY";};
 const updateClock=()=>{const now=new Date().toLocaleTimeString("en-GB",{hour12:false});if(clock)clock.textContent=now;if(sideClock)sideClock.textContent=now;};updateClock();setInterval(updateClock,1000);
 let renderer,scene,camera,suit,scanPlane,scanRing,frame;
 try{
  renderer=new THREE.WebGLRenderer({canvas,alpha:true,antialias:true});renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,2));renderer.setSize(canvas.clientWidth||300,canvas.clientHeight||260,false);renderer.outputColorSpace=THREE.SRGBColorSpace;
  scene=new THREE.Scene();camera=new THREE.PerspectiveCamera(34,1,.1,100);camera.position.set(0,0,7.8);
  scene.add(new THREE.AmbientLight(0xbdefff,2.0));const key=new THREE.DirectionalLight(0x7deeff,3.2);key.position.set(3,5,6);scene.add(key);const rim=new THREE.PointLight(0x13dfff,5,15);rim.position.set(-3,1,3);scene.add(rim);
  const platform=new THREE.Group();scene.add(platform);
  const ringMat=new THREE.MeshBasicMaterial({color:0x37e8ff,transparent:true,opacity:.55});
  scanRing=new THREE.Mesh(new THREE.TorusGeometry(1.35,.009,8,128),ringMat);scanRing.rotation.x=Math.PI/2;scanRing.position.y=-1.8;platform.add(scanRing);
  const ring2=new THREE.Mesh(new THREE.TorusGeometry(1.12,.006,8,128),new THREE.MeshBasicMaterial({color:0x1689b5,transparent:true,opacity:.5}));ring2.rotation.x=Math.PI/2;ring2.position.y=-1.8;platform.add(ring2);
  scanPlane=new THREE.Mesh(new THREE.PlaneGeometry(3.4,3.4),new THREE.MeshBasicMaterial({color:0x42eaff,transparent:true,opacity:.10,side:THREE.DoubleSide,depthWrite:false}));scanPlane.rotation.x=-Math.PI/2;scanPlane.position.y=-1.8;platform.add(scanPlane);
  const loader=new GLTFLoader();
  const modelUrl="/static/models/iron_man_mark_7.glb";
  loader.load(modelUrl,(gltf)=>{
   suit=gltf.scene;const box=new THREE.Box3().setFromObject(suit),size=box.getSize(new THREE.Vector3()),center=box.getCenter(new THREE.Vector3());
   suit.position.sub(center);const maxDim=Math.max(size.x,size.y,size.z)||1;suit.scale.setScalar(4.15/maxDim);suit.position.y=0;
   suit.traverse((node)=>{if(!node.isMesh)return;node.castShadow=true;node.frustumCulled=false;
    const original=Array.isArray(node.material)?node.material:[node.material];
    original.forEach((mat)=>{if(!mat)return;mat.transparent=true;mat.opacity=.78;mat.depthWrite=false;mat.side=THREE.DoubleSide;mat.emissive=new THREE.Color(0x062c38);mat.emissiveIntensity=.45;});
    const edges=new THREE.LineSegments(new THREE.EdgesGeometry(node.geometry,28),new THREE.LineBasicMaterial({color:0x48eaff,transparent:true,opacity:.48,depthWrite:false}));
    edges.position.copy(node.position);edges.rotation.copy(node.rotation);edges.scale.copy(node.scale);node.add(edges);
   });
   platform.add(suit);
   if(modeLabel)modeLabel.textContent="MARK VII / ONLINE";
   if(stageStatus)stageStatus.textContent="HOLOGRAM MODEL LOADED";
  },(progress)=>{if(progress.total&&stageStatus)stageStatus.textContent="LOADING SUIT "+Math.round(progress.loaded/progress.total*100)+"%";},(error)=>{console.error("JARVIS suit model failed to load:",error);if(stageStatus)stageStatus.textContent="MODEL LOAD ERROR";});
  const resize=()=>{const w=Math.max(1,canvas.clientWidth),h=Math.max(1,canvas.clientHeight);renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();};if(window.ResizeObserver)new ResizeObserver(resize).observe(canvas.parentElement);else window.addEventListener("resize",resize);resize();
  const tick=(t)=>{frame=requestAnimationFrame(tick);const time=t*.001,mode=stage.dataset.mode||"idle",pulse=mode==="listening"?.10:mode==="thinking"?.18:mode==="speaking"?.22:.035;
   if(suit){suit.rotation.y=Math.sin(time*.22)*.22+Math.sin(time*.08)*.08;suit.rotation.x=Math.sin(time*.31)*.025;suit.position.y=Math.sin(time*1.1)*.045;const opacity=.66+Math.sin(time*2.1)*pulse;suit.traverse(n=>{if(n.isLineSegments&&n.material)n.material.opacity=.34+Math.sin(time*2.4)*.16;if(n.isMesh&&n.material){const mats=Array.isArray(n.material)?n.material:[n.material];mats.forEach(m=>{if(m&&m.transparent)m.opacity=opacity;});}});}
   scanRing.rotation.z=time*.12;scanPlane.position.y=-1.8+((time*.42)%3.6);scanPlane.material.opacity=.045+(Math.sin(time*3)*.025);renderer.render(scene,camera);
  };tick(0);window.addEventListener("pagehide",()=>cancelAnimationFrame(frame),{once:true});
 }catch(error){console.warn("JARVIS 3D suit visualization unavailable:",error);canvas.hidden=true;}
 const voiceStatus=document.getElementById("jarvis-voice-status");
 if(voiceStatus&&window.MutationObserver)new MutationObserver(()=>{const s=voiceStatus.textContent.toLowerCase();if(s.includes("listening"))window.jarvisSetMode("listening");else if(s.includes("processing")||s.includes("command received"))window.jarvisSetMode("thinking");else if(s.includes("speaking"))window.jarvisSetMode("speaking");else if(s.includes("ready")||s.includes("disabled")||s.includes("unavailable"))window.jarvisSetMode("idle");}).observe(voiceStatus,{childList:true,subtree:true,characterData:true});
 const messages=document.getElementById("messages");if(messages&&window.MutationObserver)new MutationObserver(()=>{if(document.getElementById("typing-indicator"))window.jarvisSetMode("thinking");}).observe(messages,{childList:true,subtree:true});
 window.jarvisSetMode("idle");
})();