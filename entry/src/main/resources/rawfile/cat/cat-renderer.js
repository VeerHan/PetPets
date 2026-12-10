'use strict';

const MAX_STROKES = 8;

class CoatMesh {
  constructor(columns = 44, rows = 24) {
    this.columns = columns;
    this.rows = rows;
    this.stride = columns + 1;
    this.vertices = [];
    for (let j = 0; j <= rows; ++j) {
      for (let i = 0; i <= columns; ++i) {
        this.vertices.push({ u: i / columns, v: j / rows, x: 0, y: 0,
          pullX: 0, pullY: 0, vx: 0, vy: 0, fiberX:0, fiberY:0, sleek: 0, lift: 0 });
      }
    }
    this.lastClock = undefined;
    this.deepX = this.deepY = this.seated = 0;
    this.contact = null;
  }

  setMask(mask) {
    this.coverage = null;
    if (mask) {
      const table = new Uint16Array(129*65);
      for (let y=0;y<64;++y) {
        let row=0;
        for(let x=0;x<128;++x){
          const bit=y*128+x;
          row+=Number(!!(mask.charCodeAt(bit>>3)&(1<<(bit&7))));
          table[(y+1)*129+x+1]=table[y*129+x+1]+row;
        }
      }
      this.coverage=table;
    }
    for (const p of this.vertices) {
      p.interior = true;
      if (!mask) continue;
      const cx = Math.floor(p.u * 128), cy = Math.floor(p.v * 64);
      for (let dy = -2; dy <= 2 && p.interior; ++dy) {
        for (let dx = -2; dx <= 2; ++dx) {
          const x = cx + dx, y = cy + dy, bit = y * 128 + x;
          if (x < 0 || x >= 128 || y < 0 || y >= 64 || !(mask.charCodeAt(bit >> 3) & (1 << (bit & 7)))) {
            p.interior = false;
            break;
          }
        }
      }
    }
  }

  hasHair(a,d) {
    if (!this.coverage) return true;
    const x=Math.max(0,Math.floor(a.u*128)-3), y=Math.max(0,Math.floor(a.v*64)-3);
    const right=Math.min(128,Math.ceil(d.u*128)+3), bottom=Math.min(64,Math.ceil(d.v*64)+3);
    const t=this.coverage;
    return t[bottom*129+right]-t[bottom*129+x]-t[y*129+right]+t[y*129+x]>0;
  }

  reset() {
    for (const p of this.vertices) {
      p.pullX = p.pullY = p.vx = p.vy = p.sleek = p.lift = p.fiberX = p.fiberY = 0;
    }
    this.contact = null;
    this.lastClock = undefined;
    this.deepX = this.deepY = this.seated = 0;
  }

  step(view, motion, longHair) {
    const time = Number.isFinite(motion.clock) ? motion.clock : performance.now() / 1000;
    if (this.lastClock !== undefined && (time < this.lastClock || time - this.lastClock > 0.45)) this.reset();
    const dt = clamp(time - (this.lastClock ?? (time - 1 / 60)), 0, 0.065);
    this.lastClock = time;
    const contact = 'contact' in motion ? motion.contact : motion.strokes[motion.strokes.length - 1];
    const aspect = view.h / view.w;
    const previous = this.contact;
    const travelX = contact && previous ? contact.x - previous.x : 0;
    const travelY = contact && previous ? (contact.y - previous.y) * aspect : 0;
    const travel2 = travelX * travelX + travelY * travelY;
    const continuous = contact && previous && travel2 < 0.048 && travel2 > 0.000001;
    const dragX = contact ? clamp(contact.dx || 0, -1, 1) : 0;
    const dragY = contact ? clamp(contact.dy || 0, -1.5, 1.5) * (view.rig ? view.rig.h / view.rig.w : aspect) : 0;
    const magnitude = Math.hypot(dragX, dragY);
    const movement = Math.tanh(magnitude * 4.2);
    const dirX = dragX / (magnitude || 1), dirY = dragY / (magnitude || 1);
    const contactLoad = contact ? clamp(contact.load, 0, 1) : 0;
    const faceEnd = view.faceEnd ?? .25;
    const zoneWeight = contact && view.torso ?
      softTorso(view.torso, contact.x, view.unrestY(contact.x, contact.y)) : 1;
    const load = contactLoad * zoneWeight * smooth(faceEnd, faceEnd + .075, contact?.x ?? 0);
    const follow = -Math.expm1(-dt/.16);
    this.deepX += (dirX * movement * load - this.deepX) * follow;
    this.deepY += (dirY * movement * load - this.deepY) * follow;
    this.seated += (load - this.seated) * -Math.expm1(-dt/.24);
    const combDecay = Math.exp(-dt / (longHair ? .68 : .47));
    const flatDecay = Math.exp(-dt / (longHair ? 1.08 : .76));
    const liftDecay = Math.exp(-dt / (longHair ? 1.68 : .98));
    const substeps = Math.max(1, Math.ceil(dt / .014));
    const h = dt / substeps;
    const pressureX = contact?.x ?? 0;
    const pressureY = contact?.y ?? 0;
    const pads = contact?.pads ?? [];
    const palm = pads.find((pad) => pad.weight > .3) ?? (pads.length ? null : contact);

    for (const p of this.vertices) {
      const u = p.u, v = p.v;
      const deform = smooth(faceEnd, faceEnd + .085, u) * (view.torso ? softTorso(view.torso, u, v) : 1);
      const back = smooth(.11, .34, u) * (1 - smooth(motion.root - .16, motion.root, u));
      const ears = (1 - smooth(.05, .25, u)) * (1 - smooth(.26, .62, v));
      const registered = view.restY ? view.restY(u, v) : v;
      const earTip = ears * (1 - smooth(.15, .29, v));
      const restY = registered + motion.ear * ears + (motion.earFlick ?? 0) * earTip +
        deform * (registered - .5) * back * motion.breath;
      const soft = (.63 + .37 * smooth(.14, .32, u)) * (1 - smooth(motion.root - .09, motion.root + .025, u));
      const shoulder = (1 - smooth(.53,.88,u)) * (.47 + .53 * back);
      p.tone=0;
      const forward = (1 - smooth(.37, .76, u)) * (.7 + .3 * ears);
      let goalX = .009 * shoulder * this.deepX - .037 * forward * (motion.stretch ?? 0);
      let goalY = .005 * shoulder * this.deepY/aspect;
      p.fiberX *= combDecay;
      p.fiberY *= combDecay;
      p.sleek *= flatDecay;
      p.lift *= liftDecay;
      if (load > .005 && soft > .002 && deform > 0) {
        const dx = u - pressureX, dy = (restY - pressureY) * aspect;
        const along = dx * dirX + dy * dirY, across = -dx * dirY + dy * dirX;
        const narrow = Math.exp(-0.5 * (dx * dx / .0045 + dy * dy / .004));
        const broad = Math.exp(-0.5 * (dx * dx / .014 + dy * dy / .0095));
        let fingertip = 0;
        if (pads.length && Math.abs(dx) < .20 && Math.abs(dy) < .16) {
          for (const pad of pads) {
            if (pad.weight > .3) continue;
            const fx = (u - pad.x) / .0255, fy = (restY - pad.y) * aspect / .026;
            if (Math.abs(fx) > 3 || Math.abs(fy) > 3) continue;
            fingertip = Math.max(fingertip, Math.exp(-.5 * (fx * fx + fy * fy)));
          }
        }
        const palmX = u - (palm?.x ?? pressureX), palmY = (restY - (palm?.y ?? pressureY)) * aspect;
        const palmWell = palm ? Math.exp(-.5 * (palmX*palmX + palmY*palmY) / .0022) : 0;
        const press = .65*narrow + .25*fingertip + .26*palmWell;
        const shadeX=dx+.035,shadeY=dy+.038;
        p.tone = deform*load*(.11*Math.exp(-(shadeX*shadeX+shadeY*shadeY)/.0028)-
          .17*narrow-.065*fingertip);
        const bank = movement*Math.exp(-.5*(((along-.052)/.042)**2+(across/.07)**2));
        const resting = (1 - movement) ** 2;
        const trailingX = (dx + Math.sign(dragX) * .10) / .06;
        const trailing = Math.exp(-.5 * (trailingX ** 2 + (dy / .055) ** 2));
        const grainPull = dragX < 0 ? .017 * dragX : -.020 * dragX;
        goalX += load*soft*(dirX*(movement*.049*press+.005*bank) +
          dx*(.046*broad-.30*press)-.0054*press-.0008*bank +
          (.214*dx+.0021)*narrow*resting+grainPull*trailing);
        goalY += load*soft/aspect*(dirY*(movement*.035*press+.012*bank) +
          dy*(.163*broad-.34*press)+.0213*press-.0058*bank-.0053*this.seated*broad+
          .0045*palmWell+.0023*fingertip);
        const t = continuous ? clamp(-(dx * travelX + dy * travelY) / travel2, 0, 1) : 0;
        const pathX = dx + t * travelX, pathY = dy + t * travelY;
        const brush = Math.min(1, Math.exp(-.5 * (pathX * pathX / .0026 + pathY * pathY / .0017)) + .42 * fingertip) * load * soft;
        if (movement > .035 && brush > .014) {
          const comb = -Math.expm1(-dt * 26 * brush * movement);
          p.fiberX += (.0187 * load * dirX - p.fiberX) * comb;
          p.fiberY += (.0265 * load * dirY / aspect - p.fiberY) * comb;
          const grainY = clamp((v - .46) * 2.6, -1.1, 1.1);
          const agreement = (dirX + dirY * grainY) / Math.hypot(1, grainY);
          const rake = clamp(-1.22 * agreement + .40 * Math.abs(dirY - grainY * dirX), 0, 1);
          const deposit = -Math.expm1(-dt * 46 * brush * movement);
          p.lift += (rake - p.lift) * deposit;
          p.sleek += (1 - rake - p.sleek) * deposit;
        }
      }
      for (let k = 0; k < substeps; ++k) {
        p.vx += ((goalX - p.pullX) * 560 - 40 * p.vx) * h;
        p.vy += ((goalY - p.pullY) * 560 - 40 * p.vy) * h;
        p.pullX += p.vx * h;
        p.pullY += p.vy * h;
      }
      if (p.lift < .003) p.lift = 0;
      if (p.sleek < .003) p.sleek = 0;
      p.x = u + deform * (p.pullX + p.fiberX);
      p.y = restY + deform * (p.pullY + p.fiberY);
      const joint = view.pawJoint;
      if (joint && Math.abs(motion.pawAngle) > .001 && v > joint.startY &&
          u > joint.minX && u < joint.maxX) {
        const hinge = smooth(joint.startY, joint.startY + .1, v) *
          smooth(joint.minX, joint.minX + .09, u) * (1 - smooth(joint.maxX - .065, joint.maxX, u));
        const angle = hinge * motion.pawAngle;
        const x = p.x - joint.pivotX, y = (p.y - joint.pivotY) * aspect;
        p.x = joint.pivotX + x * Math.cos(angle) - y * Math.sin(angle);
        p.y = joint.pivotY + (x * Math.sin(angle) + y * Math.cos(angle)) / aspect;
      }
    }
    this.contact = contact ? { x: pressureX, y: pressureY, load: contactLoad } : null;
  }

  sample(u, v) {
    const fx = clamp(u, 0, .9999) * this.columns;
    const fy = clamp(v, 0, .9999) * this.rows;
    const x = Math.floor(fx), y = Math.floor(fy), i = y * this.stride + x;
    const tx = fx - x, ty = fy - y;
    const a = this.vertices[i], b = this.vertices[i + 1];
    const c = this.vertices[i + this.stride], d = this.vertices[i + this.stride + 1];
    return { x: (a.x + (b.x - a.x) * tx) * (1 - ty) + (c.x + (d.x - c.x) * tx) * ty,
      y: (a.y + (b.y - a.y) * tx) * (1 - ty) + (c.y + (d.y - c.y) * tx) * ty };
  }
}

class CpuCoatSurface {
  constructor() {
    this.points=[];
  }

  static mix(a,b,t) {
    const s=256-t;
    const rb=(((a&0xff00ff)*s+(b&0xff00ff)*t)>>>8)&0xff00ff;
    const ga=((((a>>>8)&0xff00ff)*s+((b>>>8)&0xff00ff)*t)&0xff00ff00);
    return rb|ga;
  }

  draw(g,view,mesh,material) {
    const width=g.canvas.width,height=g.canvas.height;
    const sx=width/view.width,sy=height/view.height;
    const fresh=this.material!==material || !this.frame || this.frame.width!==width || this.frame.height!==height || this.view!==view;
    if(fresh){
      this.material=material;this.view=view;
      this.frame=g.createImageData(width,height);
      this.output=new Uint32Array(this.frame.data.buffer);
      this.points=mesh.vertices.map(p=>({u:p.u*(material.w-1),v:p.v*(material.h-1)}));
      this.cells=[];
      for(let y=0;y<mesh.rows;++y) for(let x=0;x<mesh.columns;++x) {
        const i=y*mesh.stride+x;
        if(mesh.hasHair(mesh.vertices[i],mesh.vertices[i+mesh.stride+1]))this.cells.push(i);
      }
    }
    let left=width,right=0,top=height,bottom=0;
    const marginX=Math.ceil(view.w*sx/mesh.columns*2.2+3),marginY=Math.ceil(view.h*sy/mesh.rows*2.9+3);
    for(let i=0;i<mesh.vertices.length;++i) {
      const p=mesh.vertices[i],q=this.points[i];
      const dx=(p.x-.5)*view.w,dy=(p.y-.5)*view.h;
      q.x=(view.cx+view.cos*dx-view.sin*dy)*sx;q.y=(view.cy+view.sin*dx+view.cos*dy)*sy;
      q.flat=p.sleek*255;q.lift=p.lift*255;q.light=(p.tone||0)*255;
      if(!fresh && Math.abs(q.x-q.lastX)+Math.abs(q.y-q.lastY)<.23 &&
          Math.abs(q.lift-q.lastLift)+Math.abs(q.flat-q.lastFlat)+Math.abs(q.light-q.lastLight)<2.6)continue;
      left=Math.min(left,q.x,q.lastX??q.x);right=Math.max(right,q.x,q.lastX??q.x);
      top=Math.min(top,q.y,q.lastY??q.y);bottom=Math.max(bottom,q.y,q.lastY??q.y);
      q.lastX=q.x;q.lastY=q.y;q.lastFlat=q.flat;q.lastLift=q.lift;q.lastLight=q.light;
    }
    if (!fresh && right<=left) return;
    this.left=fresh?0:Math.max(0,Math.floor(left-marginX));
    this.right=fresh?width:Math.min(width,Math.ceil(right+marginX));
    this.top=fresh?0:Math.max(0,Math.floor(top-marginY));
    this.bottom=fresh?height:Math.min(height,Math.ceil(bottom+marginY));
    if(this.left>=this.right||this.top>=this.bottom)return;
    if(!fresh) for(let y=this.top;y<this.bottom;++y)this.output.fill(0,y*width+this.left,y*width+this.right);
    for(const i of this.cells){
      const a=this.points[i],b=this.points[i+1],c=this.points[i+mesh.stride],d=this.points[i+mesh.stride+1];
      if(Math.max(a.x,b.x,c.x,d.x)<this.left||Math.min(a.x,b.x,c.x,d.x)>=this.right||
         Math.max(a.y,b.y,c.y,d.y)<this.top||Math.min(a.y,b.y,c.y,d.y)>=this.bottom)continue;
      this.triangle(a,b,c);this.triangle(d,c,b);
    }
    g.putImageData(this.frame,0,0,this.left,this.top,this.right-this.left,this.bottom-this.top);
  }

  triangle(a,b,c) {
    if (a.y>b.y) [a,b]=[b,a];
    if (b.y>c.y) [b,c]=[c,b];
    if (a.y>b.y) [a,b]=[b,a];
    const dx1=b.x-a.x,dx2=c.x-a.x,dy1=b.y-a.y,dy2=c.y-a.y;
    const determinant=dx1*dy2-dx2*dy1;
    if(Math.abs(determinant)<.0001||dy2<.0001)return;
    const inv=1/determinant;
    const ux=((b.u-a.u)*dy2-(c.u-a.u)*dy1)*inv,uy=((c.u-a.u)*dx1-(b.u-a.u)*dx2)*inv;
    const vx=((b.v-a.v)*dy2-(c.v-a.v)*dy1)*inv,vy=((c.v-a.v)*dx1-(b.v-a.v)*dx2)*inv;
    const fx=((b.flat-a.flat)*dy2-(c.flat-a.flat)*dy1)*inv,fy=((c.flat-a.flat)*dx1-(b.flat-a.flat)*dx2)*inv;
    const lx=((b.lift-a.lift)*dy2-(c.lift-a.lift)*dy1)*inv,ly=((c.lift-a.lift)*dx1-(b.lift-a.lift)*dx2)*inv;
    const hx=((b.light-a.light)*dy2-(c.light-a.light)*dy1)*inv,hy=((c.light-a.light)*dx1-(b.light-a.light)*dx2)*inv;
    const minY=Math.max(this.top,Math.ceil(a.y-.5)),maxY=Math.min(this.bottom,Math.ceil(c.y-.5));
    const stride=this.frame.width;
    const tex=this.material.data,photoWidth=this.material.w,rowWidth=photoWidth*3;
    const longSlope=dx2/dy2, upperSlope=dy1>.0001?dx1/dy1:0;
    const lowerSlope=c.y-b.y>.0001?(c.x-b.x)/(c.y-b.y):0;
    const mix=CpuCoatSurface.mix;
    for(let y=minY;y<maxY;++y){
      const ry=y+.5-a.y, first=a.x+longSlope*ry;
      const second=y+.5<b.y?a.x+upperSlope*ry:b.x+lowerSlope*(y+.5-b.y);
      const x0=Math.max(this.left,Math.ceil(Math.min(first,second)-.5));
      const x1=Math.min(this.right,Math.ceil(Math.max(first,second)-.5));
      const rx=x0+.5-a.x;
      let u=a.u+ux*rx+uy*ry,v=a.v+vx*rx+vy*ry;
      let flat=a.flat+fx*rx+fy*ry,lift=a.lift+lx*rx+ly*ry,light=a.light+hx*rx+hy*ry;
      for(let k=y*stride+x0,stop=y*stride+x1;k<stop;++k,u+=ux,v+=vx,flat+=fx,lift+=lx,light+=hx){
        const i=u|0,j=v|0,px=(u-i)*256|0,py=(v-j)*256|0,addr=j*rowWidth+i;
        const base=mix(mix(tex[addr],tex[addr+1],px),mix(tex[addr+rowWidth],tex[addr+rowWidth+1],px),py);
        if(!(base>>>24))continue;
        const near=addr+(px>127?1:0)+(py>127?rowWidth:0);
        let color=base;
        if(flat>2)color=mix(color,tex[near+photoWidth],flat|0);
        if(lift>2)color=mix(color,tex[near+2*photoWidth],lift|0);
        if(Math.abs(light)>1){
          const shade=1+light/255;
          const r=Math.min(255,(color&255)*shade),gr=Math.min(255,((color>>>8)&255)*shade),bl=Math.min(255,((color>>>16)&255)*shade);
          color=(color&0xff000000)|(bl<<16)|(gr<<8)|r;
        }
        this.output[k]=(base&0xff000000)|(color&0xffffff);
      }
    }
  }
}

class CatRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.mesh = new CoatMesh();
    this.cache = new WeakMap();
    try {
      this.gl = canvas.getContext('webgl', { alpha: true, depth: false, antialias: false, powerPreference: 'low-power' });
      if (this.gl) {
        this.initializeGL();
        canvas.addEventListener('webglcontextlost', (event) => { event.preventDefault(); this.useCanvas(); }, { once: true });
        return;
      }
    } catch (error) {
      console.warn('切换到 Canvas 绘制猫咪', error.message);
    }
    this.useCanvas();
  }

  useCanvas() {
    if (this.gl) {
      const replacement = this.canvas.cloneNode();
      this.canvas.replaceWith(replacement);
      this.canvas = replacement;
      this.gl = null;
    }
    this.context = this.canvas.getContext('2d');
  }

  material(cat) {
    let material = this.cache.get(cat);
    if (material) return material;
    const file = (cat.currentSrc || cat.src).split('/').pop().split('?')[0];
    const key = file.replace(/\.webp$/i, '');
    const atlas = new Image();
    atlas.src = 'fur/' + file;
    const encoded = typeof CAT_FUR_ANCHORS === 'undefined' ? '' : CAT_FUR_ANCHORS[key];
    const bytes = atob(encoded || '');
    const fibers = [];
    for (let i = 0; i + 6 < bytes.length; i += 7) {
      const value = at => bytes.charCodeAt(i + at);
      const angle = value(2) * Math.PI * 2 / 255;
      fibers.push({ u: value(0) / 255, v: value(1) / 255,
        dx: Math.cos(angle), dy: Math.sin(angle), length: value(3) * .052 / 255,
        color: 'rgb(' + value(4) + ',' + value(5) + ',' + value(6) + ')' });
    }
    material = { key, atlas, fibers, mask: typeof COAT_MASKS !== 'undefined' ? COAT_MASKS[key] : null,
      longHair: /^(forest|ragdoll|siberian|animal-(dog|lion|fox|raccoon|red-panda))/.test(key) };
    this.cache.set(cat, material);
    return material;
  }

  static acceptPixels(key,encoded) {
    const waiter=CatRenderer.pixelRequests?.get(key);
    if (!waiter) return;
    const binary=atob(encoded),bytes=new Uint8Array(binary.length);
    for(let i=0;i<bytes.length;++i)bytes[i]=binary.charCodeAt(i);
    const blob=new Blob([bytes],{type:'image/webp'});
    createImageBitmap(blob).then(bitmap=>{
      try {
        const scratch=document.createElement('canvas');
        scratch.width=bitmap.width;scratch.height=bitmap.height;
        const g=scratch.getContext('2d',{willReadFrequently:true});
        g.drawImage(bitmap,0,0);
        const image=g.getImageData(0,0,bitmap.width,bitmap.height);
        waiter.resolve({w:bitmap.width/3,h:bitmap.height,data:new Uint32Array(image.data.buffer)});
      } catch(error) { waiter.reject(error); }
      finally { bitmap.close(); }
    },waiter.reject);
  }

  requestPixels(key,material) {
    if(material.loading || material.pixels || material.pixelError)return;
    CatRenderer.pixelRequests ??= new Map();
    let waiter=CatRenderer.pixelRequests.get(key);
    if (!waiter) {
      const script=document.createElement('script');
      script.src='pixels/'+key+'.js';
      waiter={};
      waiter.promise=new Promise((resolve,reject)=>{waiter.resolve=resolve;waiter.reject=reject;});
      CatRenderer.pixelRequests.set(key,waiter);
      script.onerror=()=>waiter.reject(Error('毛面像素资源加载失败'));
      waiter.promise.finally(()=>{script.remove();CatRenderer.pixelRequests.delete(key);}).catch(()=>{});
      document.head.appendChild(script);
    }
    material.loading=true;
    waiter.promise.then(pixels=>{material.pixels=pixels;},error=>{material.pixelError=String(error);});
  }

  initializeGL() {
    const gl = this.gl;
    const vertex = `
      attribute vec2 local; attribute vec2 texCoord; attribute vec2 finish;
      uniform vec2 origin, extent, stage, rotation;
      varying vec2 uv; varying vec2 nap;
      void main() {
        uv = texCoord; nap = finish;
        vec2 p = (local - 0.5) * extent;
        vec2 screen = (origin + vec2(p.x*rotation.x-p.y*rotation.y,p.x*rotation.y+p.y*rotation.x)) / stage;
        gl_Position = vec4(screen.x*2.-1.,1.-screen.y*2.,0.,1.);
      }`;
    const fragment = `
      precision mediump float;
      uniform sampler2D picture, fur; uniform float ready, aspect;
      uniform vec3 touch;
      varying vec2 uv; varying vec2 nap;
      void main() {
        vec4 color = texture2D(picture, uv);
        if (ready > 0.5) {
          vec4 smoothCoat = texture2D(fur, vec2(uv.x*.5,uv.y));
          vec4 raisedCoat = texture2D(fur, vec2(uv.x*.5+.5,uv.y));
          color.rgb = mix(color.rgb,smoothCoat.rgb,nap.x);
          color.rgb = mix(color.rgb,raisedCoat.rgb,nap.y);
        }
        vec2 d = (uv-touch.xy)*vec2(1.,aspect);
        float press = exp(-dot(d,d)/.0052);
        float rim = exp(-dot(d-vec2(-.035,-.038),d-vec2(-.035,-.038))/.003);
        color.rgb *= 1.+touch.z*(rim*.13-press*.22);
        gl_FragColor = vec4(min(color.rgb,vec3(color.a)), color.a);
      }`;
    const program = gl.createProgram();
    for (const [type, source] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,fragment]]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader,source); gl.compileShader(shader);
      if (!gl.getShaderParameter(shader,gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader));
      gl.attachShader(program,shader); gl.deleteShader(shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program,gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program));
    gl.useProgram(program);
    this.uniforms = {};
    for (const name of ['origin', 'extent', 'stage', 'rotation', 'ready', 'aspect', 'touch', 'picture', 'fur']) {
      this.uniforms[name] = gl.getUniformLocation(program, name);
    }
    gl.uniform1i(this.uniforms.picture, 0);
    gl.uniform1i(this.uniforms.fur, 1);
    this.packed = new Float32Array(this.mesh.vertices.length * 6);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, this.packed.byteLength, gl.DYNAMIC_DRAW);
    for (const [name, offset] of [['local',0],['texCoord',2],['finish',4]]) {
      const attr = gl.getAttribLocation(program, name);
      gl.enableVertexAttribArray(attr); gl.vertexAttribPointer(attr, 2, gl.FLOAT, false, 24, offset * 4);
    }
    const indices = [];
    for (let j = 0; j < this.mesh.rows; ++j) for (let i = 0; i < this.mesh.columns; ++i) {
      const a = j * this.mesh.stride + i, b = a + this.mesh.stride;
      indices.push(a, a + 1, b, b, a + 1, b + 1);
    }
    this.indexCount = indices.length;
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(indices), gl.STATIC_DRAW);
    for (const unit of [0,1]) {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
    }
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  }

  draw(view, cat, motion) {
    const material = this.material(cat);
    if (!this.gl) this.requestPixels(material.key,material);
    const software = !this.gl && material.pixels;
    const scale=software?Math.min(1,1/(view.density||1),920/view.width,620/view.height):1;
    const width=Math.max(1,Math.round(view.width*scale)),height=Math.max(1,Math.round(view.height*scale));
    if(this.canvas.width!==width||this.canvas.height!==height){
      this.canvas.width=width;this.canvas.height=height;this.displayedView=null;
    }
    if (this.currentCat !== cat) {
      this.currentCat = cat;
      this.mesh.reset();
      this.mesh.setMask(material.mask);
    }
    this.mesh.step(view, motion, material.longHair);
    const atlas = material.atlas.complete && material.atlas.naturalWidth ? material.atlas : null;
    if (software) {
      this.renderBackend='CanvasImageData';
      this.cpuSurface ??= new CpuCoatSurface();
      this.cpuSurface.draw(this.context,view,this.mesh,material.pixels);
      return;
    }
    if (this.gl) {
      this.renderBackend='WebGL';
      try { this.drawGL(view, cat, atlas); return; }
      catch (error) { this.useCanvas(); }
    }
    this.renderBackend='Canvas2D';
    this.drawCanvas(view, cat, atlas);
  }

  drawGL(view, cat, atlas) {
    const gl = this.gl, u = this.uniforms;
    for (const [unit, image] of [[0, cat], [1, atlas]]) {
      if (!image || (unit ? this.atlasTexture : this.bodyTexture) === image) continue;
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
      if (gl.getError() !== gl.NO_ERROR) throw Error('纹理上传失败');
      if (unit) this.atlasTexture = image;
      else this.bodyTexture = image;
    }
    let index = 0;
    for (const p of this.mesh.vertices) {
      this.packed[index++] = p.x; this.packed[index++] = p.y;
      this.packed[index++] = p.u; this.packed[index++] = p.v;
      this.packed[index++] = p.sleek; this.packed[index++] = p.lift;
    }
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.packed);
    gl.viewport(0, 0, view.width, view.height); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.uniform2f(u.origin, view.cx, view.cy); gl.uniform2f(u.extent, view.w, view.h);
    gl.uniform2f(u.stage, view.width, view.height); gl.uniform2f(u.rotation, view.cos, view.sin);
    gl.uniform1f(u.ready, atlas ? 1 : 0); gl.uniform1f(u.aspect, view.h / view.w);
    const touch = this.mesh.contact;
    gl.uniform3f(u.touch, touch?.x ?? 0, touch?.y ?? 0, touch?.load ?? 0);
    gl.drawElements(gl.TRIANGLES, this.indexCount, gl.UNSIGNED_SHORT, 0);
  }

  drawCanvas(view, cat, atlas) {
    const g = this.context;
    const fresh = this.displayedCat !== cat || this.displayedView !== view;
    const {columns,rows,stride,vertices} = this.mesh;
    const tiles = new Map();
    const tileW = Math.max(32, Math.round(view.w / 8));
    const tileH = Math.max(24, Math.round(view.h / 6));
    const visit = (box, action) => {
      for (let y = Math.floor(box.top / tileH); y <= Math.floor(box.bottom / tileH); ++y) {
        for (let x = Math.floor(box.left / tileW); x <= Math.floor(box.right / tileW); ++x) {
          const key = (y + 32) * 128 + x;
          let tile = tiles.get(key);
          if (!tile) {
            tile = { x:x*tileW, y:y*tileH, cells:[], dirty:false, solid:true };
            tiles.set(key,tile);
          }
          action(tile);
        }
      }
    };
    if (fresh) {
      this.displayedCat = cat;
      this.displayedView = view;
      this.previousCells = [];
      g.setTransform(1,0,0,1,0,0);
      g.clearRect(0,0,view.width,view.height);
      this.localTransform(g,view);
      g.drawImage(cat,0,0,view.w,view.h);
      visit({left:0,top:0,right:view.w,bottom:view.h},t=>{t.dirty=true; t.solid=false;});
    }
    const atlasChanged = this.lastCanvasAtlas !== atlas;
    this.lastCanvasAtlas = atlas;
    let index = 0;
    for (let row=0; row<rows; row+=3) for (let col=0; col<columns; col+=3,++index) {
      const i=row*stride+col, end=Math.min(row+3,rows)*stride+col;
      const step=Math.min(3,columns-col);
      const a=vertices[i], b=vertices[i+step], c=vertices[end], d=vertices[end+step];
      if (!this.mesh.hasHair(a,d)) continue;
      const box = { left:Math.min(a.x,b.x,c.x,d.x)*view.w-2, right:Math.max(a.x,b.x,c.x,d.x)*view.w+2,
        top:Math.min(a.y,b.y,c.y,d.y)*view.h-2, bottom:Math.max(a.y,b.y,c.y,d.y)*view.h+2 };
      const sleek=(a.sleek+b.sleek+c.sleek+d.sleek)*.25, lift=(a.lift+b.lift+c.lift+d.lift)*.25;
      const coords = [a.x,a.y,b.x,b.y,c.x,c.y,d.x,d.y];
      const previous = this.previousCells[index];
      const changed = !previous || (atlasChanged && sleek+lift>.015) ||
        Math.abs(sleek-previous.sleek)+Math.abs(lift-previous.lift)>.023 ||
        coords.some((v,k)=>Math.abs(v-previous.coords[k])*(k%2?view.h:view.w)>.46);
      const cell = {a,b,c,d,box,solid:a.interior&&b.interior&&c.interior&&d.interior,sleek,lift};
      visit(box,t=>{t.cells.push(cell); t.solid=t.solid&&cell.solid; t.dirty=t.dirty||changed;});
      if (changed) {
        if (previous) visit(previous.box,t=>{t.dirty=true;});
        this.previousCells[index]={coords,box,sleek,lift};
      }
    }
    const touch=this.mesh.contact;
    const shadow = touch && touch.load>.02 ? {x:touch.x*view.w,y:touch.y*view.h,r:.095*view.w,load:touch.load}:null;
    const lastShadow=this.lastShadow;
    const changedShadow = !lastShadow !== !shadow || (shadow && lastShadow &&
      Math.abs(shadow.x-lastShadow.x)+Math.abs(shadow.y-lastShadow.y)>1) ||
      (shadow && lastShadow && Math.abs(shadow.load-lastShadow.load)>.025);
    if (fresh||changedShadow) {
      for (const s of [shadow,lastShadow]) if (s)
        visit({left:s.x-s.r,top:s.y-s.r,right:s.x+s.r,bottom:s.y+s.r},t=>{t.dirty=true;});
      this.lastShadow=shadow;
    }
    const dirty=[...tiles.values()].filter(tile=>tile.dirty).sort((a,b)=>a.y-b.y||a.x-b.x);
    const interior=[], borders=[];
    for (const tile of dirty) {
      if(tile.solid && tile.cells.length) { interior.push(tile); continue; }
      const run=borders[borders.length-1],previous=run?.[run.length-1];
      if(previous && run.length<2 && previous.y===tile.y && previous.x+tileW===tile.x) run.push(tile);
      else borders.push([tile]);
    }
    const redraw=(group,erase)=>{
      if (!group.length) return;
      g.save();this.localTransform(g,view);
      g.beginPath();
      const draws=new Set();
      for (const tile of group) {
        g.rect(tile.x,tile.y,tileW,tileH);
        for(const cell of tile.cells) draws.add(cell);
      }
      g.clip();
      if(erase) {
        const first=group[0];
        g.clearRect(first.x,first.y,tileW*group.length,tileH);
      }
      for(const cell of draws) this.drawCell(g,view,cat,atlas,cell.a,cell.b,cell.c,cell.d);
      if (shadow && group.some(tile=>shadow.x+shadow.r>=tile.x && shadow.x-shadow.r<tile.x+tileW &&
          shadow.y+shadow.r>=tile.y && shadow.y-shadow.r<tile.y+tileH)) {
        this.localTransform(g,view);
        const s=shadow, grad=g.createRadialGradient(s.x+.08*s.r,s.y+.10*s.r,0,s.x,s.y,s.r);
        grad.addColorStop(0,'rgba(37,24,20,'+(.20*s.load)+')');
        grad.addColorStop(.72,'rgba(37,24,20,'+(.022*s.load)+')');
        grad.addColorStop(1,'rgba(37,24,20,0)');
        g.globalCompositeOperation='source-atop';g.fillStyle=grad;g.fillRect(s.x-s.r,s.y-s.r,s.r*2,s.r*2);
      }
      g.restore();
    };
    redraw(interior,false);
    for(const run of borders) redraw(run,true);
    g.setTransform(1,0,0,1,0,0);
  }

  localTransform(g,view) {
    const x=view.cx-view.cos*view.w/2+view.sin*view.h/2;
    const y=view.cy-view.sin*view.w/2-view.cos*view.h/2;
    g.setTransform(view.cos,view.sin,-view.sin,view.cos,Math.round(x),Math.round(y));
  }

  drawCell(g, view, cat, atlas, a, b, c, d) {
    const du = b.u - a.u, dv = c.v - a.v;
    const mw = du * view.w, mh = dv * view.h;
    const overlap = a.interior && b.interior && c.interior && d.interior ? .68 : 0;
    const dx = a.u > 0 ? overlap : 0, dy = a.v > 0 ? overlap : 0;
    const gw = mw + dx + (b.u < 1 ? overlap : 0), gh = mh + dy + (c.v < 1 ? overlap : 0);
    const su = a.u - dx / view.w, sv = a.v - dy / view.h;
    const sw = gw / view.w, sh = gh / view.h;
    const co=view.cos,si=view.sin;
    const ox=Math.round(view.cx-co*view.w/2+si*view.h/2),oy=Math.round(view.cy-si*view.w/2-co*view.h/2);
    const sleek=(a.sleek+b.sleek+c.sleek+d.sleek)*.25,lift=(a.lift+b.lift+c.lift+d.lift)*.25;
    const paint=(x,y,ux,uy,vx,vy)=>{
      g.setTransform(co*ux-si*uy,si*ux+co*uy,co*vx-si*vy,si*vx+co*vy,ox+co*x-si*y,oy+si*x+co*y);
      g.globalAlpha=1;
      g.drawImage(cat,su*cat.width,sv*cat.height,sw*cat.width,sh*cat.height,-dx,-dy,gw,gh);
      if (!atlas) return;
      const width=atlas.naturalWidth/2,height=atlas.naturalHeight;
      if(sleek>.025){
        g.globalAlpha=sleek;
        g.drawImage(atlas,su*width,sv*height,sw*width,sh*height,-dx,-dy,gw,gh);
      }
      if(lift>.025){
        g.globalAlpha=lift;
        g.drawImage(atlas,(1+su)*width,sv*height,sw*width,sh*height,-dx,-dy,gw,gh);
      }
    };
    const ax=a.x*view.w,ay=a.y*view.h,bx=b.x*view.w,by=b.y*view.h;
    const cx=c.x*view.w,cy=c.y*view.h,ex=d.x*view.w,ey=d.y*view.h;
    const twistX=ex-bx-cx+ax,twistY=ey-by-cy+ay;
    if (Math.abs(twistX)+Math.abs(twistY)<.82) {
      paint(ax-twistX/4,ay-twistY/4,(bx-ax+twistX/2)/mw,(by-ay+twistY/2)/mw,
        (cx-ax+twistX/2)/mh,(cy-ay+twistY/2)/mh);
    } else {
      const triangle=(x,y,second)=>{
        const mx=(x+bx+cx)/3,my=(y+by+cy)/3;
        const margin=overlap>.1?.9:.28;
        const edge=(u,v,start)=>{
          const k=margin/Math.max(1,Math.hypot(u-mx,v-my));
          if(start)g.moveTo(u+(u-mx)*k,v+(v-my)*k);
          else g.lineTo(u+(u-mx)*k,v+(v-my)*k);
        };
        g.save();this.localTransform(g,view);g.beginPath();
        edge(x,y,true);edge(bx,by,false);edge(cx,cy,false);g.closePath();g.clip();
        const tx=second?bx+cx-ex:ax,ty=second?by+cy-ey:ay;
        paint(tx,ty,(bx-tx)/mw,(by-ty)/mw,(cx-tx)/mh,(cy-ty)/mh);
        g.restore();
      };
      triangle(ax,ay,false);triangle(ex,ey,true);
    }
    g.globalAlpha=1;
  }

  drawContactFur(g, view, cat, motion) {
    const contact = motion.contact;
    if (!contact || contact.load < .08 || !cat) return;
    const material = this.material(cat);
    if (!material.longHair) return;
    const pads = contact.tips ?? [];
    if (!pads.length) return;
    const aspect = view.h / view.w;
    g.save();
    g.translate(view.cx, view.cy);
    g.transform(view.cos, view.sin, -view.sin, view.cos, 0, 0);
    g.translate(-view.w / 2, -view.h / 2);
    g.globalCompositeOperation = 'source-atop';
    g.globalAlpha = .35 + .21 * contact.load;
    for (const hair of material.fibers) {
      if (Math.abs(hair.u - contact.x) > .23) continue;
      if (view.torso && softTorso(view.torso, hair.u, hair.v) <= .08) continue;
      const root = this.mesh.sample(hair.u, hair.v);
      let pad, nearest = Infinity;
      for (let j=0;j<pads.length;++j) {
        const p=pads[j],joint=contact.joints?.[j];
        const x=root.x-p.x, y=(root.y-p.y)*aspect;
        const fingerX=joint?p.x-joint.x:0, fingerY=joint?(p.y-joint.y)*aspect:-1;
        if (x*fingerX+y*fingerY<=0) continue;
        const dist2=x*x+y*y;
        if (dist2<nearest) { nearest=dist2;pad=p; }
      }
      if (nearest > .00027 || nearest < .000009) continue;
      const rx = root.x * view.w, ry = root.y * view.h;
      const dist = Math.sqrt(nearest);
      const towardX = (pad.x - root.x)/dist, towardY = (pad.y-root.y)*aspect/dist;
      const dx = .68*towardX+.32*hair.dx, dy = .68*towardY+.32*hair.dy;
      const length = hair.length * view.w * (.115 + .075 * contact.load);
      const tx = rx + length*dx, ty = ry + length*dy;
      const width = Math.max(.24, .00050 * view.w);
      g.fillStyle = hair.color;
      g.beginPath();
      g.moveTo(rx-dy*width,ry+dx*width);
      g.quadraticCurveTo(rx+length*.57*hair.dx-dy*width,ry+length*.57*hair.dy+dx*width,tx,ty);
      g.quadraticCurveTo(rx+length*.57*hair.dx+dy*width*.23,ry+length*.57*hair.dy-dx*width*.23,rx+dy*width,ry-dx*width);
      g.fill();
    }
    g.restore();
  }
}
