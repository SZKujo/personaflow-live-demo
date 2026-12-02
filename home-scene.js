"use strict";

// Reference case, rotated upright. CSS pixels are converted at the camera plane.
const roomCard = {width:130,height:196,depth:30,reserve:22};
const roomInsert = {width:102.5,height:187.5,depth:25};
const screenBend = 0.16;
const deckSlots = 6;
const clamp = (value,min,max) => Math.min(max,Math.max(min,value));
const wrapRoom = index => (index % showcaseRooms.length + showcaseRooms.length) % showcaseRooms.length;

function measureRoomDeck(bounds,header,footer) {
  const {width,height,top} = bounds;
  const compact = width < 700;
  const referenceScale = Math.min(width / 1728,height / 1117);
  const upper = header.bottom - top + (compact ? 28 : 39 * referenceScale);
  const lower = footer.top - top - (compact ? 36 : 73 * referenceScale);
  const scale = Math.min(Math.max(80,lower - upper) / (roomCard.height + roomCard.reserve),
    width * (compact ? 0.72 : 0.30) / roomCard.width);
  const spacing = roomCard.width * scale * (compact ? 1.24 : 1.30);
  const radius = 4 * spacing;
  const center = Math.max(upper + (roomCard.height / 2 + roomCard.reserve) * scale,
    (upper + lower + roomCard.reserve * scale) / 2 - (compact ? 0 : radius * (1 - Math.cos(0.25)) / 2));
  return {width,height,scale,spacing,radius,center,pixelToWorld:20 * Math.tan(7 * Math.PI / 180) / height};
}

function roomPoses(offset,layout) {
  const start = Math.floor(offset) - 2;
  return Array.from({length:deckSlots},(_,index) => {
    const slot = start + index;
    const distance = slot - offset;
    const angle = distance * layout.spacing / layout.radius;
    const magnitude = Math.abs(distance);
    return {slot,index:wrapRoom(slot),angle,
      x:layout.radius * Math.sin(angle), y:layout.center + layout.radius * (1 - Math.cos(angle)),
      brightness:1 - 0.30 * clamp(magnitude,0,1.75),
      opacity:1 - clamp((magnitude - 1.6) / 0.4,0,1)};
  });
}

function roomImageURL(room) {
  if (location.protocol === "file:" && typeof homeTextures !== "undefined") {
    return homeTextures[room.roleId] || room.image;
  }
  return room.image;
}

function roomImageCrop(room,image) {
  const aspect = roomCard.width / roomCard.height;
  const width = Math.min(1,aspect * image.naturalHeight / image.naturalWidth);
  const height = Math.min(1,image.naturalWidth / (aspect * image.naturalHeight));
  return {width,height,left:clamp(room.focus - width / 2,0,1 - width),bottom:(1 - height) / 2};
}

function coverTexture(T,room,image) {
  const surface = document.createElement("canvas");
  const {width,height} = roomCard;
  surface.width = width * 5;
  surface.height = height * 5;
  const ink = surface.getContext("2d");
  ink.scale(5,5);
  ink.fillStyle = "#252525";
  ink.fillRect(0,0,width,height);
  if (image) {
    const crop = roomImageCrop(room,image);
    ink.drawImage(image,crop.left * image.naturalWidth,crop.bottom * image.naturalHeight,
      crop.width * image.naturalWidth,crop.height * image.naturalHeight,
      width * .028,height * .028,width * .944,height * .944);
  }
  const sheen = ink.createLinearGradient(0,0,width,height);
  sheen.addColorStop(0,"#ffffff29");
  sheen.addColorStop(.31,"#0000");
  sheen.addColorStop(.77,"#0000000b");
  sheen.addColorStop(1,"#00000070");
  ink.fillStyle = sheen;
  ink.fillRect(0,0,width,height);
  ink.strokeStyle = "#c9c9c97d";
  ink.lineWidth = .65;
  ink.strokeRect(1.5,1.5,width - 3,height - 3);
  ink.strokeStyle = "#09080c80";
  ink.strokeRect(width * .028,height * .028,width * .944,height * .944);
  ink.fillStyle = room.color;
  ink.fillRect(6,height - 3.1,13,.55);

  let seed = room.roleId.length * 151;
  const random = () => {
    seed = (Math.imul(seed,1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < 210; i++) {
    const edge = i % 4;
    const across = random();
    const inset = random() ** 2 * 3.2;
    const x = edge === 0 ? inset : edge === 1 ? width - inset : across * width;
    const y = edge === 2 ? inset : edge === 3 ? height - inset : across * height;
    const length = .16 + random() ** 3 * 2.2;
    ink.fillStyle = "rgba(215,208,204," + (.12 + random() * .39) + ")";
    ink.fillRect(x,y,edge < 2 ? .37 : length,edge < 2 ? length : .37);
  }
  const texture = new T.CanvasTexture(surface);
  texture.colorSpace = T.SRGBColorSpace;
  return texture;
}

function insertTexture(T) {
  const surface = document.createElement("canvas");
  const {width,height} = roomInsert;
  surface.width = Math.round(width * 4);
  surface.height = Math.round(height * 4);
  const ink = surface.getContext("2d");
  ink.scale(4,4);
  const plastic = ink.createLinearGradient(0,0,0,50);
  plastic.addColorStop(0,"#535353");
  plastic.addColorStop(.13,"#2d2d2d");
  plastic.addColorStop(1,"#171717");
  ink.fillStyle = plastic;
  ink.fillRect(0,0,width,height);
  ink.strokeStyle = "#929292a0";
  ink.lineWidth = .72;
  ink.strokeRect(1,1,width - 2,height - 2);
  for (const start of [5,width - 20]) {
    for (let rib = 0; rib < 7; rib++) {
      ink.fillStyle = rib % 2 ? "#595959" : "#191919";
      ink.fillRect(start + rib * 2,4,1.15,19);
    }
  }
  ink.fillStyle = "#0d0d0d";
  ink.beginPath();
  ink.roundRect(22,4,width - 44,27,4);
  ink.fill();
  ink.strokeStyle = "#767676";
  ink.stroke();
  const glass = ink.createLinearGradient(24,5,width - 24,29);
  glass.addColorStop(0,"#656565");
  glass.addColorStop(.5,"#343434");
  glass.addColorStop(1,"#131313");
  ink.fillStyle = glass;
  ink.beginPath();
  ink.roundRect(24,6,width - 48,23,3);
  ink.fill();
  const texture = new T.CanvasTexture(surface);
  texture.colorSpace = T.SRGBColorSpace;
  return texture;
}

function createRoomScene(canvas,onReady,onFallback) {
  const T = window.PFThree;
  if (!T) return null;
  const context = canvas.getContext("webgl2",{alpha:true,antialias:true,premultipliedAlpha:false});
  if (!context) return null;
  const renderer = new T.WebGLRenderer({canvas,context,alpha:true,premultipliedAlpha:false});
  renderer.setClearColor(0x000000,0);
  const scene = new T.Scene();
  scene.add(new T.AmbientLight(0xffffff,1.05));
  const key = new T.DirectionalLight(0xffffff,1.55);
  key.position.set(-3,6,6);
  scene.add(key);
  const camera = new T.PerspectiveCamera(14,1,0.1,100);
  camera.position.z = 10;
  const target = new T.WebGLRenderTarget(1,1);
  const output = new T.Scene();
  const outputCamera = new T.OrthographicCamera(-1,1,1,-1,0,1);
  const crt = new T.ShaderMaterial({
    uniforms:{picture:{value:target.texture},bend:{value:screenBend}},
    depthTest:false, depthWrite:false,
    vertexShader:`varying vec2 uvScreen;
      void main() {
        uvScreen = uv;
        gl_Position = vec4(position.xy, 0.0, 1.0);
      }`,
    fragmentShader:`uniform sampler2D picture;
      uniform float bend;
      varying vec2 uvScreen;
      void main() {
        vec2 centered = 2.0 * uvScreen - 1.0;
        vec2 curved = centered * (1.0 + bend * centered.yx * centered.yx);
        vec2 sampleAt = 0.5 + 0.5 * curved;
        vec2 margin = min(sampleAt, 1.0 - sampleAt);
        float edge = smoothstep(0.0, 0.105, min(margin.x, margin.y));
        vec4 color = texture2D(picture, clamp(sampleAt, 0.0, 1.0));
        gl_FragColor = vec4(color.rgb, color.a * edge);
        #include <colorspace_fragment>
      }`
  });
  output.add(new T.Mesh(new T.PlaneGeometry(2,2),crt));

  const {width,height,depth} = roomCard;
  const panel = 1.55;
  const panelGeometry = new T.BoxGeometry(width,height,panel);
  const railGeometry = new T.BoxGeometry(panel,height,depth - 2 * panel);
  const bottomGeometry = new T.BoxGeometry(width - 2 * panel,panel,depth - 2 * panel);
  const insertGeometry = new T.BoxGeometry(roomInsert.width,roomInsert.height,roomInsert.depth);
  const cassetteMap = insertTexture(T);
  const cards = Array.from({length:deckSlots},() => {
    const body = new T.Group();
    const sleeve = new T.Group();
    const shell = new T.MeshStandardMaterial({color:0x414141,roughness:.61,transparent:true});
    const front = new T.MeshBasicMaterial({color:0xffffff,transparent:true});
    const plastic = new T.MeshStandardMaterial({color:0x242424,roughness:.5,transparent:true});
    const insertFront = new T.MeshBasicMaterial({map:cassetteMap,color:0xffffff,transparent:true});

    const cover = new T.Mesh(panelGeometry,[shell,shell,shell,shell,front,shell]);
    cover.position.z = (depth - panel) / 2;
    const back = new T.Mesh(panelGeometry,shell);
    back.position.z = -(depth - panel) / 2;
    for (const direction of [-1,1]) {
      const rail = new T.Mesh(railGeometry,shell);
      rail.position.x = direction * (width - panel) / 2;
      sleeve.add(rail);
    }
    const bottom = new T.Mesh(bottomGeometry,shell);
    bottom.position.y = -(height - panel) / 2;
    const insert = new T.Mesh(insertGeometry,[plastic,plastic,plastic,plastic,insertFront,plastic]);
    sleeve.add(cover,back,bottom);
    body.add(sleeve,insert);
    scene.add(body);
    return {body,sleeve,insert,front,shell,plastic,insertFront};
  });
  const textures = showcaseRooms.map(room => new Promise(resolve => {
    const image = new Image();
    image.onload = () => resolve(coverTexture(T,room,image));
    image.onerror = () => resolve(coverTexture(T,room,null));
    image.src = roomImageURL(room);
  }));
  let maps = [];
  let lost = false;
  Promise.all(textures).then(results => {
    maps = results;
    if (!lost) onReady();
  });
  canvas.addEventListener("webglcontextlost",() => { lost = true; onFallback(); },{once:true});

  const drawingSize = new T.Vector2();
  const raycaster = new T.Raycaster();
  const point = new T.Vector2();
  return {
    resize(layout) {
      if (lost) return;
      renderer.setPixelRatio(Math.min(1.5,window.devicePixelRatio || 1));
      renderer.setSize(layout.width,layout.height,false);
      renderer.getDrawingBufferSize(drawingSize);
      target.setSize(drawingSize.x,drawingSize.y);
      camera.aspect = layout.width / layout.height;
      camera.updateProjectionMatrix();
    },
    paint(poses,layout) {
      if (lost || maps.length === 0) return false;
      const unit = layout.pixelToWorld;
      cards.forEach(({body,sleeve,insert,front,shell,plastic,insertFront},index) => {
        const pose = poses[index];
        body.visible = pose.opacity > 0.01;
        if (!body.visible) return;
        const map = maps[pose.index];
        if (front.map !== map) { front.map = map; front.needsUpdate = true; }
        const exposure = pose.brightness ** 2.2;
        front.color.setScalar(exposure * (1 + .13 * pose.peek));
        insertFront.color.setScalar(exposure);
        shell.color.set(0x414141).multiplyScalar(exposure);
        front.opacity = shell.opacity = plastic.opacity = insertFront.opacity = pose.opacity;
        const travel = pose.peek * roomCard.reserve / 2;
        sleeve.position.y = -travel;
        insert.position.y = travel + pose.peek * (roomCard.height - roomInsert.height) / 2;
        body.userData.slot = pose.slot;
        body.position.set(pose.x * unit,(layout.height / 2 - pose.y) * unit,-Math.abs(pose.angle) * 0.12);
        body.rotation.set(pose.tiltX,pose.tiltY - pose.angle * .52,-pose.angle);
        body.scale.setScalar(layout.scale * unit);
      });
      renderer.setRenderTarget(target);
      renderer.render(scene,camera);
      renderer.setRenderTarget(null);
      renderer.render(output,outputCamera);
      return true;
    },
    hit(x,y) {
      const rect = canvas.getBoundingClientRect();
      const px = 2 * (x - rect.left) / rect.width - 1;
      const py = 1 - 2 * (y - rect.top) / rect.height;
      point.set(px * (1 + screenBend * py ** 2),py * (1 + screenBend * px ** 2));
      if (Math.abs(point.x) > 1 || Math.abs(point.y) > 1) return null;
      raycaster.setFromCamera(point,camera);
      const targets = cards.flatMap(({body}) => body.visible ? [body] : []);
      let hit = raycaster.intersectObjects(targets,true)[0]?.object;
      while (hit && hit.userData.slot === undefined) hit = hit.parent;
      return hit?.userData.slot ?? null;
    }
  };
}
