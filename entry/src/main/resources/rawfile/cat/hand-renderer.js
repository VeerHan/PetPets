'use strict';

const OPEN_HAND_MARKS = [418,360, 300,291, 210,237, 483,344, 374,221, 303,137,
  544,319, 489,190, 418,110, 606,317, 600,218, 568,148, 368,539, 281,473, 210,427,
  480,375, 615,656, 550,875, 784,835, 562,1215, 898,1222, 528,1536, 969,1536];
const CLOSED_HAND_MARKS = [237,246, 213,151, 198,86, 357,226, 345,134, 326,64,
  470,239, 448,137, 431,74, 559,276, 542,180, 524,117, 110,330, 109,221, 113,130,
  385,390, 414,672, 282,803, 565,801, 233,1370, 650,1370, 119,2170, 709,2170];

const HAND_CALIBRATION = {
  seated: [-18.1,-4.3,-49.6,-22.2,-73.2,-38, .8,-9.1,-29.4,-43.1,-51.7,-66.3,
    18.8,-16.4,2.5,-51.4,-18.1,-73.8, 37.2,-17.1,36.6,-42.4,27.4,-61.7,
    -32.9,48.1,-58.4,34.8,-77.5,19.7, 39.8,82.6],
  unweighted: [.2,-.2,5,-7.8,6.6,-14.6, -.4,-.4,1.5,-3.7,2.1,-5.8,
    -1.2,-.8,-4.4,-1.1,-7.3,-1.3, -1.7,-.9,-8.4,-1.7,-14,-1.3,
    .4,.5,4.5,-4.7,7,-9.9, -.4,-1],
  closing: [0,0,4.4,-.2,16.5,3.6, 0,0,2.8,2.3,10.4,8.6, 0,0,0,4.7,7.5,15.3,
    0,0,-3.5,3.9,-.4,15.2, 0,0,2.9,-.7,11.7,1.5, 0,0],
  opening: [0,0,-3,2.6,-8.6,4, 0,0,-1.9,-.2,-5.2,-1.8, 0,0,.9,-2.1,-.8,-6.3,
    0,0,3.4,-1.2,4.8,-5.8, 0,0,-2,2.5,-6.4,3.8, 0,0],
  horizontal: [-.2,0,-4.8,-.3,-8.7,-.6, -.5,0,-5.9,-1.1,-8.6,-1.9,
    -1,0,-5.8,-1,-8.3,-2.3, -1.1,0,-5.8,-.1,-9,-.9, -1.1,0,-4.1,-2.7,-6.7,-4.6,-3.4,0],
  vertical: [0,-.1,-.3,-3.2,-.7,-5.9, 0,-.4,-.7,-4.9,-1.2,-7.2,
    0,-.8,-.7,-5.9,-1.2,-8.3, 0,-.9,-.4,-6.3,-.9,-9.6, 0,-.9,-.3,-3.6,-.6,-6.2,0,-2.8],
  raised: [-.6,-.2,1,.9,9.2,5.9, 0,-.3,.7,.9,5.9,5.8, .6,-.6,.6,2,7.1,9.6,
    1.2,-.6,-.2,1.9,4.4,10.1, -1.1,1.7,-.2,2.1,5.6,5.3,1.3,2.8]
};
const DIGIT_LOAD = [.14,.19,.18,.10,.065];

const FINGER_EDGES = [
  [15,11,8,7.5], [12,12,7.2,8.5], [11,12,7.5,6.5], [8,10.5,5,6.5], [12,11,5,10]
];

function withFingerEdges(points,scale) {
  const surface=points.slice();
  for(let digit=0;digit<5;digit++) for(let joint=0;joint<2;joint++) {
    const i=3*digit+joint, a=points[i], b=points[i+1], p=handBetween(a,b,joint?.60:.64);
    const dx=b.x-a.x,dy=b.y-a.y,length=Math.max(.001,Math.hypot(dx,dy));
    const offset=2*joint,width=FINGER_EDGES[digit];
    const left=-width[offset]*scale/length,right=width[offset+1]*scale/length;
    surface.push({x:p.x-dy*left,y:p.y+dx*left},{x:p.x-dy*right,y:p.y+dx*right});
  }
  return surface;
}

function handLimit(n, min, max) { return Math.max(min, Math.min(max, n)); }
function handEase(a, b, value) {
  const k = handLimit((value-a)/(b-a),0,1);
  return k*k*(3-2*k);
}
function handMix(a,b,k) { return a+(b-a)*k; }
function handBetween(a,b,k) { return {x:handMix(a.x,b.x,k), y:handMix(a.y,b.y,k)}; }
function handProject(origin,x,y,scale,angle) {
  const c=Math.cos(angle)*scale, s=Math.sin(angle)*scale;
  return {x:origin.x+c*x-s*y, y:origin.y+s*x+c*y};
}

function skinWeights(x,y,marks) {
  const n=marks.length/2, w=new Float64Array(n);
  let total=0, cx=0, cy=0;
  for(let i=0;i<n;i++) {
    const dx=marks[2*i]-x, dy=marks[2*i+1]-y, distance=dx*dx+dy*dy+3;
    w[i]=1/(distance*distance); total+=w[i]; cx+=w[i]*dx; cy+=w[i]*dy;
  }
  cx=x+cx/total; cy=y+cy/total;
  let xx=0, yy=0, xy=0;
  for(let i=0;i<n;i++) {
    const dx=marks[2*i]-cx, dy=marks[2*i+1]-cy;
    xx+=w[i]*dx*dx; yy+=w[i]*dy*dy; xy+=w[i]*dx*dy;
  }
  const det=xx*yy-xy*xy, a=((x-cx)*yy-(y-cy)*xy)/det, b=((y-cy)*xx-(x-cx)*xy)/det;
  for(let i=0;i<n;i++) w[i]*=(1/total+(marks[2*i]-cx)*a+(marks[2*i+1]-cy)*b);
  return w;
}

class HandPhoto {
  constructor(file,marks,width,height,columns,rows,occupied) {
    this.photo=new Image(); this.photo.src=file; this.width=width; this.height=height;
    this.source=this.photo;
    this.file=file;
    this.requested=file;
    this.vertices=[]; this.strips=[];
    const lookup=new Map();
    const vertex=(i,j)=>{
      const id=j*columns.length+i;
      if(lookup.has(id)) return lookup.get(id);
      const u=columns[i], v=rows[j], item={u,v,x:0,y:0,w:skinWeights(u,v,marks)};
      this.vertices.push(item); lookup.set(id,item); return item;
    };
    const triangle=(a,b,c)=>{
      const l=Math.max(0,Math.min(a.u,b.u,c.u)-5), t=Math.max(0,Math.min(a.v,b.v,c.v)-5);
      const w=Math.min(width,Math.max(a.u,b.u,c.u)+5)-l, h=Math.min(height,Math.max(a.v,b.v,c.v)+5)-t;
      return {a,b,c,l,t,w,h,area:(b.u-a.u)*(c.v-a.v)-(c.u-a.u)*(b.v-a.v)};
    };
    for(let j=0;j<rows.length-1;j++) {
      let strip=null;
      for(let i=0;i<columns.length-1;i++) {
        if(!(occupied[j] & (1<<i))) {strip=null;continue;}
        const a=vertex(i,j),b=vertex(i+1,j),c=vertex(i,j+1),d=vertex(i+1,j+1);
        if(!strip) {
          strip={top:[a],bottom:[c],triangles:[]}; this.strips.push(strip);
        }
        strip.top.push(b);strip.bottom.push(d);
        strip.triangles.push([triangle(a,b,c),triangle(c,b,d)]);
      }
    }
  }

  triangle(g,tri,sx,sy) {
      const {a,b,c,l,t,w,h,area}=tri;
      const ux=b.u-a.u, uy=b.v-a.v, vx=c.u-a.u, vy=c.v-a.v;
      const px=b.x-a.x,py=b.y-a.y,qx=c.x-a.x,qy=c.y-a.y;
      const m=(px*vy-qx*uy)/area,n=(py*vy-qy*uy)/area,o=(ux*qx-vx*px)/area,p=(ux*qy-vx*py)/area;
      const centerX=(a.x+b.x+c.x)/3,centerY=(a.y+b.y+c.y)/3;
      g.save(); g.setTransform(1,0,0,1,0,0); g.beginPath();
      for(const v of [a,b,c]) {
        const dx=v.x-centerX,dy=v.y-centerY,k=.83/Math.max(1,Math.hypot(dx,dy));
        if(v===a) g.moveTo(v.x+dx*k,v.y+dy*k); else g.lineTo(v.x+dx*k,v.y+dy*k);
      }
      g.closePath(); g.clip(); g.setTransform(m,n,o,p,a.x-m*a.u-o*a.v,a.y-n*a.u-p*a.v);
    g.drawImage(this.source,l*sx,t*sy,w*sx,h*sy,l,t,w,h); g.restore();
  }

  strip(g,run,lo,hi,view,sx,sy,tolerance) {
    const a=run.top[lo],b=run.top[hi],c=run.bottom[lo],d=run.bottom[hi];
    if(Math.min(a.y,b.y,c.y,d.y)>view.height+2 || Math.max(a.y,b.y,c.y,d.y)<-2 ||
      Math.min(a.x,b.x,c.x,d.x)>view.width+2 || Math.max(a.x,b.x,c.x,d.x)<-2) return;
    const w=b.u-a.u,h=c.v-a.v;
    const m=(b.x-a.x+d.x-c.x)/(2*w),n=(b.y-a.y+d.y-c.y)/(2*w);
    const o=(c.x-a.x+d.x-b.x)/(2*h),p=(c.y-a.y+d.y-b.y)/(2*h);
    const x=(a.x+b.x+c.x+d.x)/4-(a.u+w/2)*m-(a.v+h/2)*o;
    const y=(a.y+b.y+c.y+d.y)/4-(a.u+w/2)*n-(a.v+h/2)*p;
    let error=0;
    for(let i=lo;i<=hi;i++) {
      const top=run.top[i],bottom=run.bottom[i],X=x+top.u*m,Y=y+top.u*n;
      error=Math.max(error,Math.abs(X+top.v*o-top.x),Math.abs(Y+top.v*p-top.y),
        Math.abs(X+bottom.v*o-bottom.x),Math.abs(Y+bottom.v*p-bottom.y));
    }
    if(error>tolerance) {
      if(hi-lo>1) {
        const mid=(lo+hi)>>1;
        this.strip(g,run,lo,mid,view,sx,sy,tolerance);
        this.strip(g,run,mid,hi,view,sx,sy,tolerance);
      } else {
        for(const tri of run.triangles[lo]) this.triangle(g,tri,sx,sy);
      }
      return;
    }
    const bleed=Math.min(4,1.3/Math.max(.1,Math.hypot(m,n),Math.hypot(o,p)));
    const l=Math.max(0,a.u-bleed),t=Math.max(0,a.v-bleed);
    const W=Math.min(this.width,b.u+bleed)-l,H=Math.min(this.height,c.v+bleed)-t;
    g.setTransform(m,n,o,p,x,y); g.drawImage(this.source,l*sx,t*sy,W*sx,H*sy,l,t,W,H);
  }

  setOutfit(tone,sleeve,onReady) {
    const path=outfitFile(this.file,tone,sleeve);
    if(path===this.requested) return;
    this.requested=path;
    const display=(photo)=>{
      if(this.requested!==path) return;
      this.source=photo;
      onReady();
    };
    if(path===this.file) {
      display(this.photo);
      return;
    }
    const photo=new Image();
    photo.onload=()=>display(photo);
    photo.onerror=()=>{
      if(this.requested!==path) return;
      this.requested=this.file;
      this.source=this.photo;
      onReady();
    };
    photo.src=path;
  }

  draw(g,points,opacity,view) {
    if(opacity<.001 || !this.source.naturalWidth) return;
    let left=view.width,top=view.height,right=0,bottom=0;
    for(const v of this.vertices) {
      let x=0,y=0;
      for(let i=0;i<v.w.length;i++) { x+=v.w[i]*points[i].x; y+=v.w[i]*points[i].y; }
      v.x=x; v.y=y;
      left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y);
    }
    left=Math.max(0,Math.floor(left)-2);right=Math.min(view.width,Math.ceil(right)+2);
    top=Math.max(0,Math.floor(top)-2);bottom=Math.min(view.height,Math.ceil(bottom)+2);
    if(right<=left || bottom<=top) return;
    const scale=Math.min(1,1.15/(view.density||1));
    const width=Math.ceil((right-left)*scale),height=Math.ceil((bottom-top)*scale);
    if(!this.rasterContext) this.rasterContext=document.createElement('canvas').getContext('2d',{willReadFrequently:true});
    const ink=this.rasterContext,buffer=ink.canvas;
    if(buffer.width<width) buffer.width=Math.ceil(width/32)*32;
    if(buffer.height<height) buffer.height=Math.ceil(height/32)*32;
    ink.setTransform(1,0,0,1,0,0);
    ink.clearRect(0,0,width,height);
    for(const v of this.vertices) {v.x=(v.x-left)*scale;v.y=(v.y-top)*scale;}
    const sx=this.source.naturalWidth/this.width, sy=this.source.naturalHeight/this.height;
    const tolerance=Math.max(.72,(view.baseW||view.w)/831*1.04)*scale,clip={width,height};
    for(const strip of this.strips) {
      this.strip(ink,strip,0,strip.top.length-1,clip,sx,sy,tolerance);
    }
    g.setTransform(1,0,0,1,0,0);g.globalAlpha=opacity;
    g.drawImage(buffer,0,0,width,height,left,top,width/scale,height/scale);
  }
}

class HandRenderer {
  constructor() {
    const marks=[];
    for(let i=0;i<OPEN_HAND_MARKS.length;i+=2) marks.push({x:OPEN_HAND_MARKS[i],y:OPEN_HAND_MARKS[i+1]});
    this.open=new HandPhoto('hand-open.webp',withFingerEdges(marks,3.4).flatMap(p=>[p.x,p.y]),1024,1536,
      [172,242,312,382,452,522,592,662,739,820,906,995],[80,140,200,266,332,395,452,509,572,632,700,787,863,943,1010,1130,1315,1536],
      [30,126,127,127,126,255,255,254,252,252,504,496,480,992,992,2016,2016]);
    this.grip=new HandPhoto('hand-grip.webp',CLOSED_HAND_MARKS,725,2170,
      [24,125,223,325,429,532,630,725],[35,102,159,222,330,473,600,705,800,902,1104,1370,1720,2170],
      [62,63,63,63,63,62,60,60,60,60,126,126,126]);
    this.shadow='';
  }

  setLook(tone,sleeve,onReady) {
    this.open.setOutfit(tone,sleeve,onReady);
    this.grip.setOutfit(tone,sleeve,onReady);
  }

  openJoints(view,hand,origin,k,yaw) {
    const c=HAND_CALIBRATION, pressure=hand.pressure, air=hand.altitude||0;
    const bearing=handEase(0,.64,pressure)*(1-air), tuck=hand.tuck||0;
    const slack=1-handEase(0,.74,pressure)*(1-air), s=hand.sweep||0, f=hand.forward||0;
    const joints=[];
    for(let i=0;i<32;i+=2) {
      const position=j=>c.seated[j]+c.unweighted[j]*slack+c.raised[j]*air+
        (tuck>0?c.closing[j]*tuck:c.opening[j]*-tuck)*bearing+
        (c.horizontal[j]*s+c.vertical[j]*f)*bearing;
      joints.push(handProject(origin,position(i),position(i+1),k,yaw));
    }
    const wrist=joints.pop(); joints.push({...origin},wrist);
    return joints;
  }

  seat(view,hand,points,k) {
    if(!hand.onBody || typeof outlineOf!=='function') { this.support=null; return; }
    const outline=outlineOf(coat),palm=points[15],local=toCat(hand.x,hand.y);
    const column=handLimit(Math.floor(local.x*128),0,127);
    const width=view.rig?.w||view.w;
    const along=view.rig?(hand.x-view.rig.x)/width:local.x;
    const neck=handEase(.12,.18,along)*(1-handEase(.36,.45,along));
    const liveSurface=renderer.currentCat===cat && this.support?.view===view && renderer.mesh.lastClock!==undefined;
    const surfaceY=(x,y,moving)=>{
      const rest=view.restY?view.restY(x,y):y;
      return moving && liveSurface?handMix(rest,renderer.mesh.sample(x,y).y,1-.70*neck):rest;
    };
    const cross=(i,upper,moving=true)=>{
      const x=(i+.5)/128,profile=upper?outline.upper:outline.lower;
      let average=0,total=0;
      for(let j=Math.max(0,i-2);j<=Math.min(127,i+2);j++) {
        if(outline.upper[j]>=outline.lower[j]) continue;
        const weight=3-Math.abs(j-i);average+=surfaceY((j+.5)/128,profile[j],moving)*weight;total+=weight;
      }
      return view.cy+((total?average/total:surfaceY(x,profile[i],moving))-.5)*view.h;
    };
    const top=cross(column,true),bottom=cross(column,false),upper=hand.y-top<bottom-hand.y;
    const surface=upper?top:bottom,side=upper?1:-1;
    const left=Math.max(0,column-3),right=Math.min(127,column+3);
    const slope=(cross(right,upper,false)-cross(left,upper,false))/Math.max(1,(right-left)*view.w/128);
    const normalY=side/Math.hypot(1,slope),normalX=-normalY*slope;
    const clearance=Math.max(0,(hand.y-surface)*normalY);
    let lead=0,tangent=0,weight=0;
    for(let i=0;i<4;i++) {
      const finger=points[i*3+2], dx=finger.x-palm.x,dy=finger.y-palm.y;
      const outward=-(dx*normalX+dy*normalY),w=Math.exp(outward/(width*.018));
      lead=Math.max(lead,outward); tangent+=w*(-dx*normalY+dy*normalX); weight+=w;
    }
    const compliance=(hand.load??hand.pressure)*width*(.006+.016*handEase(.45,.62,along));
    const inside=handLimit(lead-clearance+width*.009+compliance,0,95*k);
    const drift=tangent/weight*.76*handEase(0,Math.max(1,lead),inside);
    let dx=normalX*inside+normalY*drift,dy=normalY*inside-normalX*drift;
    const time=typeof clock==='number'?clock:null,last=this.support;
    if(time!==null && last && last.view===view && time>=last.time &&
       Math.hypot(hand.x-last.x,hand.y-last.y)<width*.12) {
      const step=1-Math.exp(-(time-last.time)/.062);
      dx=handMix(last.dx,dx,step);dy=handMix(last.dy,dy,step);
    }
    this.support={dx,dy,time,x:hand.x,y:hand.y,view};
    for(const point of points) {point.x+=dx;point.y+=dy;}
  }

  closedJoints(view,hand,origin,k) {
    const tangent=hand.gripAngle||0, amount=hand.gripAmount??hand.grip;
    const goal=.24*Math.sin(tangent)+.026*Math.tanh((hand.gripSlide||0)*4);
    const time=typeof clock==='number'?clock:null, last=this.wristTurn;
    const angle=(amount<.07 || !last || time===null || time<last.time)?goal:
      handMix(last.angle,goal,1-Math.exp(-(time-last.time)/.09));
    this.wristTurn={angle,time};
    const radius=hand.gripRadius==null?17:hand.gripRadius/k;
    const folds=handMix(-6,handLimit((17-radius)*.46,-3.5,5.4)+hand.pressure*1.63,amount);
    const slide=handLimit((hand.gripSlide||0)*4,-2,2), rim=(hand.gripUpper??hand.gripRadius??17*k)/k;
    const along=Math.cos(tangent-angle), across=Math.abs(Math.sin(tangent-angle));
    const clearance=(rim+35.2*across)/Math.max(.65,along)-(21.2-folds);
    const rise=k*handLimit(clearance,0,.87*rim)*handEase(.25,.80,along)*handEase(0,1,amount);
    const pocket={x:origin.x+Math.sin(angle)*rise,y:origin.y-Math.cos(angle)*rise};
    const base=[[-25,14,-32,-10,-31,-22], [2,9,-6,-15,-8,-29],
      [27,10,20,-15,18,-25], [50,17,44,-7,42,-18], [-55,20,-51,8,-53,-4]];
    const points=[];
    base.forEach((finger,i)=>{
      for(let j=0;j<3;j++) {
        const fraction=j/2,dx=finger[j*2]-slide*fraction+(i===4?.62*folds:-.035*folds*(i-1.5));
        points.push(handProject(pocket,dx,finger[j*2+1]+folds*fraction*(i===4?.45:1),k,angle));
      }
    });
    points.push(handProject(pocket,5,45,k,angle),handProject(pocket,25,113,k,angle));
    return {points,angle,pocket};
  }

  sleeve(view,wrist,palm,hand,k,yaw,closedAngle) {
    const g=hand.grip||0, rig=view.rig||{x:0,w:view.width};
    const at=(palm.x-rig.x)/rig.w;
    const openAngle=.37*yaw+handLimit((at-.346)*.87+.16*hand.sweep,-.32,.46);
    const arm=hand.gripClosing?1:g;
    const axis=handMix(openAngle,.53*closedAngle+handEase(.79,.99,at)*.12,arm);
    const mid=handProject(wrist,handMix(74,21,arm),handMix(158,135,arm),k,axis);
    const end=handProject(wrist,handMix(96,30,arm),handMix(302,291,arm),k,axis);
    const reach=Math.max(0,view.height+5*k-end.y),endWidth=handMix(153,143,g)*k;
    mid.y+=reach*.43; end.y+=reach+Math.abs(Math.sin(axis))*endWidth/2;
    const cuff=handProject(wrist,handMix(18,4,g),handMix(52,22,g),k,handMix(yaw,axis,.45));
    const sides=(p,width,tilt)=>[handProject(p,-width/2,0,k,tilt),handProject(p,width/2,0,k,tilt)];
    return [...sides(cuff,handMix(71,79,g),handMix(-.13,.01,g)+axis*.52),
      ...sides(mid,handMix(105,109,g),axis*.53),...sides(end,endWidth/k,axis*.35)];
  }

  pose(view,hand) {
    const k=(view.baseW||view.w)/831, g=hand.grip||0;
    const origin={x:hand.x,y:hand.y};
    if(hand.onBody && view.rig) {
      const shoulder=handEase(.08,.32,(hand.x-view.rig.x)/view.rig.w);
      const settle=(.009+.008*shoulder)*(hand.load??hand.pressure)-.004*(hand.lift||0);
      origin.y+=view.rig.h*handLimit(settle,0,.013)*(1-(hand.altitude||0));
    }
    const yaw=(hand.turned??(.45*handEase(.75,.94,hand.x/view.width)+.17*hand.sweep-.058*hand.forward))+.033*(hand.sweep||0);
    const points=this.openJoints(view,hand,origin,k,yaw);
    this.seat(view,hand,points,k);
    const closed=this.closedJoints(view,hand,hand.gripContact || origin,k);
    const endPose=hand.gripClosing?closed.points:points;
    const endWrist=endPose[16];
    if(g>0) for(let i=0;i<points.length;i++) points[i]=handBetween(points[i],closed.points[i],g);
    if(hand.gripFromWrist && hand.gripProgress<1) {
      const wrist=points[16];
      const target=handBetween(hand.gripFromWrist,endWrist,hand.gripProgress);
      const dx=target.x-wrist.x+(hand.gripCarryX||0), dy=target.y-wrist.y+(hand.gripCarryY||0);
      for(const p of points){p.x+=dx;p.y+=dy;}
    }
    const wrist=points[16],palm=points[15];
    points.push(...this.sleeve(view,wrist,palm,hand,k,yaw,closed.angle));
    const fingers=[],pads=[],joints=[];
    for(let i=0;i<5;i++) {
      const root=points[3*i], joint=points[3*i+1], tip=points[3*i+2];
      joints.push({root,joint,tip}); fingers.push(tip);
      pads.push({...handBetween(tip,joint,.24),weight:DIGIT_LOAD[i]});
    }
    pads.push({...palm,weight:.325});
    return {points,openSurface:withFingerEdges(points,k),palm,wrist,fingers,joints,pads,gripCenter:closed.pocket};
  }

  makeLayers(canvas) {
    const stack=document.createElement('div'), layer=document.createElement('canvas');
    Object.assign(stack.style,{position:'absolute',inset:'0',pointerEvents:'none',isolation:'isolate'});
    Object.assign(layer.style,{position:'absolute',inset:'0',width:'100%',height:'100%',mixBlendMode:'plus-lighter'});
    layer.setAttribute('aria-hidden','true');
    canvas.parentNode.insertBefore(stack,canvas);
    stack.append(canvas,layer);
    this.stack=stack; this.overlay=layer.getContext('2d');
  }

  draw(g,view,hand,cat,touch,pose) {
    g.setTransform(1,0,0,1,0,0); g.clearRect(0,0,view.width,view.height);
    if(!this.stack) this.makeLayers(g.canvas);
    const ink=this.overlay, layer=ink.canvas;
    layer.style.display='none';g.canvas.style.opacity='1';
    if(hand.opacity<.001) return;
    pose=pose||this.pose(view,hand);
    const level=Math.round((hand.altitude||0)*10)/10, k=(view.baseW||view.w)/(831*(view.density||1));
    const light=handMix(1.035,1.12,Math.round((hand.grip||0)*12)/12);
    const shadow=`brightness(${light.toFixed(3)}) contrast(.97) drop-shadow(${(1.1*k).toFixed(2)}px ${(1.6*k).toFixed(2)}px ${(1.5*k).toFixed(2)}px rgba(54,35,23,${(.31*(1-level)).toFixed(2)})) `+
      `drop-shadow(${((3+8*level)*k).toFixed(2)}px ${((5+10*level)*k).toFixed(2)}px ${((4+6*level)*k).toFixed(2)}px rgba(55,38,29,.26))`;
    if(this.shadow!==shadow) {this.stack.style.filter=shadow; this.shadow=shadow;}
    const mix=handEase(.28,.76,hand.grip||0);
    g.save();
    if(mix>.001 && mix<.999) {
      if(layer.width!==view.width || layer.height!==view.height) {
        layer.width=view.width;layer.height=view.height;
      }
      ink.setTransform(1,0,0,1,0,0);ink.clearRect(0,0,view.width,view.height);
      this.open.draw(g,pose.openSurface,1,view);this.grip.draw(ink,pose.points,1,view);
      g.canvas.style.opacity=String((1-mix)*hand.opacity);
      layer.style.opacity=String(mix*hand.opacity);layer.style.display='block';
    } else if(mix>=.999) {
      this.grip.draw(g,pose.points,hand.opacity,view);
    } else {
      this.open.draw(g,pose.openSurface,hand.opacity,view);
    }
    g.restore();
  }
}
