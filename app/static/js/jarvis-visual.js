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
  renderer=new THREE.WebGLRenderer({canvas,alpha:true,antialias:true});
  renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,2));
  renderer.setSize(Math.max(1,canvas.clientWidth),Math.max(1,canvas.clientHeight),false);
  renderer.outputColorSpace=THREE.SRGBColorSpace;
  scene=new THREE.Scene();
  camera=new THREE.PerspectiveCamera(34,1,.05,200);
  scene.add(new THREE.AmbientLight(0xc9f7ff,2.1));
  const key=new THREE.DirectionalLight(0x8cefff,3.0);key.position.set(3,5,7);scene.add(key);
  const rim=new THREE.PointLight(0x13dfff,5,18);rim.position.set(-3,1,4);scene.add(rim);
  const platform=new THREE.Group();scene.add(platform);
  scanRing=new THREE.Mesh(new THREE.TorusGeometry(1.3,.009,8,128),new THREE.MeshBasicMaterial({color:0x37e8ff,transparent:true,opacity:.55}));
  scanRing.rotation.x=Math.PI/2;scanRing.position.y=-1.85;platform.add(scanRing);
  const ring2=new THREE.Mesh(new THREE.TorusGeometry(1.08,.006,8,128),new THREE.MeshBasicMaterial({color:0x1689b5,transparent:true,opacity:.5}));
  ring2.rotation.x=Math.PI/2;ring2.position.y=-1.85;platform.add(ring2);
  scanPlane=new THREE.Mesh(new THREE.PlaneGeometry(3.6,3.6),new THREE.MeshBasicMaterial({color:0x42eaff,transparent:true,opacity:.08,side:THREE.DoubleSide,depthWrite:false}));
  scanPlane.rotation.x=-Math.PI/2;scanPlane.position.y=-1.85;platform.add(scanPlane);
  if(stageStatus)stageStatus.textContent="LOADING MARK VII MODEL…";
  const loader=new GLTFLoader();
  loader.load("/static/models/iron_man_mark_7.glb",(gltf)=>{
   const model=gltf.scene;
   model.updateMatrixWorld(true);
   const bounds=new THREE.Box3().setFromObject(model);
   if(bounds.isEmpty())throw new Error("GLB contains no visible mesh geometry");
   const center=bounds.getCenter(new THREE.Vector3());
   const sphere=bounds.getBoundingSphere(new THREE.Sphere());
   model.position.sub(center);
   model.position.x += 0.42;
   const fitRadius=Math.max(sphere.radius,.1);
   model.scale.setScalar(2.25/fitRadius);
   model.traverse((node)=>{
    if(!node.isMesh)return;
    node.visible=true;node.frustumCulled=false;
    const materials=Array.isArray(node.material)?node.material:[node.material];
    node.material=materials.map((source)=>{
     const mat=source.clone();
     mat.transparent=true;mat.opacity=.88;mat.depthWrite=true;
     if("emissive" in mat){mat.emissive=new THREE.Color(0x073746);mat.emissiveIntensity=.32;}
     mat.needsUpdate=true;return mat;
    });
    const edge=new THREE.LineSegments(new THREE.EdgesGeometry(node.geometry,35),new THREE.LineBasicMaterial({color:0x55edff,transparent:true,opacity:.52,depthWrite:false}));
    node.add(edge);
   });
   suit=model;platform.add(suit);
   const distance=fitRadius/Math.sin(THREE.MathUtils.degToRad(camera.fov/2))*1.22;
   camera.position.set(0,0,Math.max(5,distance));camera.lookAt(0,0,0);camera.updateProjectionMatrix();
   if(modeLabel)modeLabel.textContent="MARK VII / ONLINE";
   if(stageStatus)stageStatus.textContent="HOLOGRAM MODEL LOADED";
  },(progress)=>{
   if(progress.total&&stageStatus)stageStatus.textContent="LOADING SUIT "+Math.round(progress.loaded/progress.total*100)+"%";
  },(error)=>{
   console.error("JARVIS Mark VII GLB failed:",error);
   if(stageStatus)stageStatus.textContent="MODEL LOAD FAILED — CHECK MODEL PATH";
   if(modeLabel)modeLabel.textContent="MARK VII / OFFLINE";
  });
  const resize=()=>{
   const w=Math.max(1,canvas.clientWidth),h=Math.max(1,canvas.clientHeight);
   renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();
  };
  if(window.ResizeObserver)new ResizeObserver(resize).observe(canvas.parentElement);
  else window.addEventListener("resize",resize);
  resize();
  const tick=(t)=>{
   frame=requestAnimationFrame(tick);
   const time=t*.001,mode=stage.dataset.mode||"idle";
   if(suit){
    suit.rotation.y=Math.sin(time*.2)*.24;suit.rotation.x=Math.sin(time*.27)*.025;
    suit.position.y=Math.sin(time*1.05)*.035;
    suit.traverse(n=>{if(n.isLineSegments&&n.material)n.material.opacity=.38+Math.sin(time*2.3)*.14;});
   }
   scanRing.rotation.z=time*.12;
   scanPlane.position.y=-1.85+((time*.42)%3.7);
   scanPlane.material.opacity=.045+(Math.sin(time*3)*.02);
   renderer.render(scene,camera);
  };
  tick(0);window.addEventListener("pagehide",()=>cancelAnimationFrame(frame),{once:true});
 }catch(error){console.error("JARVIS 3D initialization failed:",error);if(stageStatus)stageStatus.textContent="3D DISPLAY UNAVAILABLE";}
 const voiceStatus=document.getElementById("jarvis-voice-status");
 if(voiceStatus&&window.MutationObserver)new MutationObserver(()=>{
  const s=voiceStatus.textContent.toLowerCase();
  if(s.includes("listening"))window.jarvisSetMode("listening");
  else if(s.includes("processing")||s.includes("command received"))window.jarvisSetMode("thinking");
  else if(s.includes("speaking"))window.jarvisSetMode("speaking");
  else if(s.includes("ready")||s.includes("disabled")||s.includes("unavailable"))window.jarvisSetMode("idle");
 }).observe(voiceStatus,{childList:true,subtree:true,characterData:true});
 const messages=document.getElementById("messages");
 if(messages&&window.MutationObserver)new MutationObserver(()=>{if(document.getElementById("typing-indicator"))window.jarvisSetMode("thinking");}).observe(messages,{childList:true,subtree:true});
 window.jarvisSetMode("idle");
})();