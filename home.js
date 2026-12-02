"use strict";

const stage = document.getElementById("room-stage");
const screen = document.getElementById("monitor-screen");
const header = document.getElementById("monitor-header");
const caption = document.getElementById("room-caption");
const flatDeck = document.getElementById("flat-deck");
const openRoom = document.getElementById("open-room");
const monoButton = document.getElementById("mono-button");
const roomHost = document.getElementById("room-host");
const roomDescription = document.getElementById("room-description");
const glassRim = document.getElementById("glass-rim");
const cursorCaption = document.getElementById("cursor-caption");
const cursorText = cursorCaption.firstElementChild;
const monoState = document.getElementById("mono-state");
const clock = document.getElementById("session-clock");
const day = document.getElementById("monitor-date");
const source = document.getElementById("monitor-source");
const startedAt = performance.now();
const motionPreference = matchMedia("(prefers-reduced-motion: reduce)");
const selectedKey = "personaflow-home-room";
const monochromeKey = "personaflow-home-monochrome";
const wheelIdle = 140;
const snapThreshold = .12;

function readSetting(key) {
  try { return sessionStorage.getItem(key); } catch { return null; }
}
function remember(key,value) {
  try { sessionStorage.setItem(key,value); } catch {}
}

const initial = Math.max(0,showcaseRooms.findIndex(room => room.id === readSetting(selectedKey)));
const peeks = showcaseRooms.map((_,index) => Number(index === initial));
let current = initial;
let offset = initial;
let target = initial;
let velocity = 0;
let frame = 0;
let lastFrame = 0;
let layout;
let pointer;
let mouse;
let hoveredSlot = null;
const tilt = {x:0,y:0};
const cursor = {x:0,y:0,vx:0,vy:0,visible:false};
let scene;
let rendererReady = false;
let wheelTimer = 0;
let wheelOrigin = initial;
let opening = false;

const flatCards = Array.from({length:deckSlots},() => {
  const card = document.createElement("div");
  card.className = "flat-card";
  const insert = document.createElement("span");
  insert.className = "flat-insert";
  const sleeve = document.createElement("div");
  sleeve.className = "flat-sleeve";
  const image = document.createElement("img");
  image.alt = "";
  image.draggable = false;
  sleeve.append(image);
  card.append(insert,sleeve);
  flatDeck.append(card);
  return {card,image,insert,sleeve};
});

function updateCaption(index) {
  current = index;
  const {host,title,description,genre,color,id} = showcaseRooms[index];
  roomHost.textContent = host + " / " + genre;
  openRoom.textContent = title;
  roomDescription.textContent = description;
  screen.style.setProperty("--host-color",color);
  openRoom.href = "workbench.html#room/" + id + "/director";
  openRoom.setAttribute("aria-label","进入" + title + "导播台");
  remember(selectedKey,id);
}

function drawScanlines() {
  const canvas = document.getElementById("scanlines");
  const context = canvas.getContext("2d");
  if (!context) return;
  const {width,height} = layout;
  const ratio = Math.min(devicePixelRatio || 1,1.5);
  canvas.width = Math.round(width * ratio);
  canvas.height = Math.round(height * ratio);
  context.scale(ratio,ratio);
  context.strokeStyle = "rgba(0, 0, 0, .30)";
  context.lineWidth = 1;
  const overscan = Math.ceil(height * screenBend / 3) * 3;
  const columns = Math.ceil(width / 12);
  for (let y = 1 - overscan; y < height + overscan; y += 3) {
    context.beginPath();
    for (let column = 0; column <= columns; column++) {
      const x = width * column / columns;
      const normalizedX = 2 * column / columns - 1;
      const bendY = height / 2 + (y - height / 2) / (1 + screenBend * normalizedX ** 2);
      if (column === 0) context.moveTo(x,bendY);
      else context.lineTo(x,bendY);
    }
    context.stroke();
  }
}

function glassOutline(width,height,inset) {
  const left = inset, right = width - inset;
  const top = inset, bottom = height - inset;
  const cornerX = Math.min(width * .085,62);
  const cornerY = Math.min(width * .11,height * .074,59);
  const bowX = Math.min(width * .014,11);
  const bowY = Math.min(width * .019,height * .016,13);
  return `M ${left + cornerX} ${top + bowY}
    Q ${width / 2} ${top - bowY} ${right - cornerX} ${top + bowY}
    Q ${right - bowX} ${top + bowY} ${right - bowX} ${top + cornerY}
    Q ${right + bowX} ${height / 2} ${right - bowX} ${bottom - cornerY}
    Q ${right - bowX} ${bottom - bowY} ${right - cornerX} ${bottom - bowY}
    Q ${width / 2} ${bottom + bowY} ${left + cornerX} ${bottom - bowY}
    Q ${left + bowX} ${bottom - bowY} ${left + bowX} ${bottom - cornerY}
    Q ${left - bowX} ${height / 2} ${left + bowX} ${top + cornerY}
    Q ${left + bowX} ${top + bowY} ${left + cornerX} ${top + bowY} Z`.replace(/\s+/g," ");
}

function drawGlassRim({width,height}) {
  const outerPath = glassOutline(width,height,1);
  const clip = `path("${outerPath}")`;
  if (!CSS.supports("clip-path",clip)) return;
  const context = glassRim.getContext("2d");
  if (!context) return;
  screen.style.setProperty("--glass-outline",clip);
  screen.classList.add("has-glass-outline");

  const ratio = Math.min(devicePixelRatio || 1,2);
  glassRim.width = Math.round(width * ratio);
  glassRim.height = Math.round(height * ratio);
  context.setTransform(glassRim.width / width,0,0,glassRim.height / height,0,0);

  context.strokeStyle = "#060606b0";
  context.lineWidth = 7;
  context.stroke(new Path2D(outerPath));

  const reflection = context.createLinearGradient(0,0,width * .12,height);
  reflection.addColorStop(0,"#ffffff38");
  reflection.addColorStop(.22,"#ffffff15");
  reflection.addColorStop(.69,"#ffffff12");
  reflection.addColorStop(1,"#ffffff29");
  context.shadowColor = "#ffffff50";
  context.shadowBlur = 5 * ratio;
  context.strokeStyle = reflection;
  context.lineWidth = 1.65;
  context.stroke(new Path2D(glassOutline(width,height,4.5)));
}

function paintFlat(poses) {
  flatCards.forEach(({card,image},index) => {
    const pose = poses[index];
    card.hidden = pose.opacity <= 0.01;
    if (card.hidden) return;
    const room = showcaseRooms[pose.index];
    if (image.dataset.room !== room.id) {
      image.dataset.room = room.id;
      image.src = room.image;
      image.style.objectPosition = (room.focus * 100) + "% center";
      card.style.setProperty("--cover-color",room.color);
    }
    card.dataset.slot = pose.slot;
    card.style.top = pose.y + "px";
    card.style.opacity = pose.opacity;
    card.style.zIndex = String(10 - Math.floor(Math.abs(pose.angle) * 8));
    card.style.filter = "brightness(" + pose.brightness + ")";
    card.style.transform = `translate(-50%, -50%) translateX(${pose.x}px) perspective(${layout.height}px)
      rotateZ(${pose.angle}rad) rotateY(${pose.tiltY}rad) rotateX(${pose.tiltX}rad)`;
    const travel = pose.peek * layout.scale;
    card.style.setProperty("--peek", (roomCard.reserve + roomCard.height - roomInsert.height) / 2 * travel + "px");
    card.style.setProperty("--sleeve-shift", roomCard.reserve / 2 * travel + "px");
  });
}

function render() {
  const poses = roomPoses(offset,layout);
  const speed = motionPreference.matches ? 0 : (pointer?.dragging ? pointer.speed : velocity) * layout.spacing;
  poses.forEach(pose => {
    const response = Math.max(pose.slot === hoveredSlot ? .4 : 0, 1 - Math.abs(pose.slot - offset));
    const peek = peeks[pose.index];
    pose.peek = peek * peek * (3 - 2 * peek);
    pose.tiltX = -.14 * tilt.y * response - Math.min(.12,Math.abs(speed) * .00009);
    pose.tiltY = .21 * tilt.x * response - clamp(speed * .00011,-.3,.3);
  });
  if (rendererReady && scene?.paint(poses,layout)) {
    stage.dataset.renderer = "3d";
  } else {
    stage.dataset.renderer = "flat";
    paintFlat(poses);
  }
}

function scheduleFrame() {
  if (!frame && !document.hidden) frame = requestAnimationFrame(draw);
}

function easeToward(value,goal,rate,dt,precision = .001) {
  const next = goal + (value - goal) * Math.exp(-rate * dt);
  return Math.abs(next - goal) < precision ? goal : next;
}

function spring(position,speed,goal,rate,dt) {
  const distance = position - goal;
  const momentum = speed + rate * distance;
  const fade = Math.exp(-rate * dt);
  return {position:goal + (distance + momentum * dt) * fade,speed:(speed - rate * momentum * dt) * fade};
}

function draw(now) {
  frame = 0;
  const dt = lastFrame ? Math.min((now - lastFrame) / 1000,.05) : 1 / 60;
  const moving = !motionPreference.matches && !pointer?.dragging && (Math.abs(target - offset) > .004 || Math.abs(velocity) > .025);
  if (moving) {
    const step = spring(offset,velocity,target,7,dt);
    offset = step.position;
    velocity = step.speed;
  } else if (!pointer?.dragging && (!wheelTimer || !motionPreference.matches)) {
    offset = target;
    velocity = 0;
    if (!wheelTimer && wrapRoom(target) !== current) updateCaption(wrapRoom(target));
  }
  const nearest = Math.round(offset);
  const reveal = !wheelTimer && !pointer?.dragging && nearest === target && Math.abs(offset - nearest) < snapThreshold;
  let lifting = false;
  peeks.forEach((peek,index) => {
    const goal = Number(reveal && index === wrapRoom(nearest));
    peeks[index] = motionPreference.matches ? goal : easeToward(peek,goal,goal ? 2.2 : 4,dt);
    lifting ||= peeks[index] !== goal;
  });
  let tracking = false;
  if (layout) {
    const rect = mouse ? stage.getBoundingClientRect() : null;
    const x = rect ? 2 * (mouse.x - rect.left) / rect.width - 1 : 0;
    const y = rect ? 1 - 2 * (mouse.y - rect.top) / rect.height : 0;
    const animateTilt = !motionPreference.matches && !pointer?.dragging;
    const goalX = animateTilt ? x * (1 + screenBend * y ** 2) : 0;
    const goalY = animateTilt ? y * (1 + screenBend * x ** 2) : 0;
    tilt.x = easeToward(tilt.x,goalX,2.4,dt);
    tilt.y = easeToward(tilt.y,goalY,2.4,dt);
    render();
    tracking = updatePointerCaption(rect,dt) || tilt.x !== goalX || tilt.y !== goalY;
  }
  lastFrame = moving || lifting || tracking ? now : 0;
  if (lastFrame) scheduleFrame();
}

function settleSlot(value,origin) {
  const nearest = Math.round(value);
  const distance = value - origin;
  return nearest === origin && Math.abs(distance) > snapThreshold ? origin + Math.sign(distance) : nearest;
}

function select(slot) {
  clearTimeout(wheelTimer);
  wheelTimer = 0;
  target = Math.round(slot);
  if (motionPreference.matches) {
    offset = target;
    velocity = 0;
    updateCaption(wrapRoom(target));
  }
  scheduleFrame();
}

function resize() {
  const bounds = stage.getBoundingClientRect();
  if (!bounds.width || !bounds.height) return;
  layout = measureRoomDeck(bounds,header.getBoundingClientRect(),caption.getBoundingClientRect());
  stage.style.setProperty("--card-width",roomCard.width * layout.scale + "px");
  stage.style.setProperty("--card-height",roomCard.height * layout.scale + "px");
  scene?.resize(layout);
  drawScanlines();
  drawGlassRim(layout);
  scheduleFrame();
}

function pickFlat(x,y) {
  return flatCards.filter(({card}) => !card.hidden && Number(card.style.opacity) > 0.12)
    .sort((a,b) => Number(b.card.style.zIndex) - Number(a.card.style.zIndex))
    .find(({sleeve,insert}) => [sleeve,insert].some(part => {
      const rect = part.getBoundingClientRect();
      return x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom;
    }))?.card.dataset.slot ?? null;
}

function pickRoom(x,y) {
  const slot = stage.dataset.renderer === "3d" ? scene.hit(x,y) : pickFlat(x,y);
  return slot === null ? null : Number(slot);
}

function updatePointerCaption(rect,dt) {
  const visible = !!rect && !opening;
  hoveredSlot = visible && !pointer?.dragging ? pickRoom(mouse.x,mouse.y) : null;
  stage.dataset.cardHover = String(hoveredSlot !== null);
  cursorCaption.dataset.visible = String(visible);
  if (!visible) {
    cursor.visible = false;
    return false;
  }
  const text = hoveredSlot === null ? "[滚动 / 拖动]" : Math.abs(hoveredSlot - offset) < .25 ? "[打开直播间]" : "[切换直播间]";
  if (cursorText.textContent !== text) cursorText.textContent = text;
  const x = mouse.x - rect.left;
  const y = mouse.y - rect.top;
  if (!cursor.visible || motionPreference.matches) {
    Object.assign(cursor,{x,y,vx:0,vy:0,visible:true});
  } else {
    const horizontal = spring(cursor.x,cursor.vx,x,16,dt);
    const vertical = spring(cursor.y,cursor.vy,y,16,dt);
    Object.assign(cursor,{x:horizontal.position,y:vertical.position,vx:horizontal.speed,vy:vertical.speed});
  }
  const moving = Math.hypot(cursor.x - x,cursor.y - y) > .15 || Math.hypot(cursor.vx,cursor.vy) > 1;
  if (!moving) Object.assign(cursor,{x,y,vx:0,vy:0});
  const flip = x > rect.width - 152;
  const labelX = cursor.x + (flip ? -18 : 18);
  const labelY = Math.max(4,cursor.y - 10);
  cursorCaption.style.transform = `translate3d(${labelX}px, ${labelY}px, 0) translateX(${flip ? "-100%" : "0"})`;
  return moving;
}

stage.addEventListener("pointerdown",event => {
  if (!layout || opening || event.button !== 0 || !event.isPrimary) return;
  pointer = {id:event.pointerId,x:event.clientX,y:event.clientY,start:offset,
    lastX:event.clientX,lastAt:performance.now(),speed:0,dragging:false};
});

stage.addEventListener("pointermove",event => {
  if (event.pointerType === "mouse") {
    mouse = {x:event.clientX,y:event.clientY};
    scheduleFrame();
  }
  if (pointer?.id !== event.pointerId) return;
  const deltaX = event.clientX - pointer.x;
  const deltaY = event.clientY - pointer.y;
  if (!pointer.dragging) {
    if (Math.abs(deltaY) > 10 && Math.abs(deltaY) > Math.abs(deltaX)) { pointer = null; return; }
    if (Math.abs(deltaX) < 8 || Math.abs(deltaX) <= Math.abs(deltaY)) return;
    pointer.dragging = true;
    clearTimeout(wheelTimer);
    wheelTimer = 0;
    velocity = 0;
    stage.setPointerCapture(event.pointerId);
    stage.classList.add("is-dragging");
  }
  const now = performance.now();
  const dt = Math.max(now - pointer.lastAt,8) / 1000;
  const speed = (pointer.lastX - event.clientX) / layout.spacing / dt;
  pointer.speed += (speed - pointer.speed) * .35;
  pointer.lastX = event.clientX;
  pointer.lastAt = now;
  offset = pointer.start - deltaX / layout.spacing;
  scheduleFrame();
});

function endPointer(event,cancelled) {
  if (pointer?.id !== event.pointerId) return;
  const gesture = pointer;
  pointer = null;
  stage.classList.remove("is-dragging");
  if (stage.hasPointerCapture(gesture.id)) stage.releasePointerCapture(gesture.id);
  if (gesture.dragging) {
    const releasedFor = performance.now() - gesture.lastAt;
    const coast = motionPreference.matches ? 0 : gesture.speed * Math.exp(-Math.max(0,releasedFor - 40) / 45);
    const limit = Math.min(5200 / layout.spacing,3.36);
    velocity = cancelled ? 0 : clamp(coast,-limit,limit);
    select(cancelled ? Math.round(offset) : settleSlot(offset + velocity / 4.2,Math.round(gesture.start)));
    return;
  }
  if (cancelled) return;
  const slot = pickRoom(event.clientX,event.clientY);
  if (slot === null) return;
  if (slot === target && canOpenRoom()) openRoom.click();
  else select(slot);
}

stage.addEventListener("pointerup",event => endPointer(event,false));
stage.addEventListener("pointercancel",event => endPointer(event,true));
stage.addEventListener("pointerleave",event => {
  mouse = null;
  if (!pointer?.dragging) endPointer(event,true);
  scheduleFrame();
});

document.addEventListener("keydown",event => {
  if (opening || pointer?.dragging || event.altKey || event.metaKey || event.ctrlKey || event.shiftKey) return;
  if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
    event.preventDefault();
    select(target + (event.key === "ArrowRight" ? 1 : -1));
  } else if (event.key === "Enter" && event.target === stage) {
    event.preventDefault();
    openRoom.click();
  }
});

stage.addEventListener("wheel",event => {
  const delta = Math.abs(event.deltaY) >= Math.abs(event.deltaX) ? event.deltaY : event.deltaX;
  if (!layout || !delta || event.ctrlKey || opening || pointer?.dragging) return;
  event.preventDefault();
  if (!wheelTimer) wheelOrigin = Math.round(target);
  const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? layout.spacing : 1;
  target += 1.4 * delta * unit / layout.spacing;
  clearTimeout(wheelTimer);
  wheelTimer = setTimeout(() => select(settleSlot(target,wheelOrigin)),wheelIdle);
  if (!motionPreference.matches) scheduleFrame();
},{passive:false});

function setMonochrome(active) {
  screen.dataset.monochrome = String(active);
  monoButton.setAttribute("aria-pressed",String(active));
  monoState.textContent = active ? "[ON]" : "[OFF]";
  remember(monochromeKey,String(active));
}

monoButton.addEventListener("click",() => setMonochrome(monoButton.getAttribute("aria-pressed") !== "true"));
function canOpenRoom() {
  return !opening && !wheelTimer && !pointer?.dragging && Math.abs(target - offset) < .03 && wrapRoom(target) === current;
}

openRoom.addEventListener("click",event => {
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  if (!canOpenRoom()) {
    event.preventDefault();
    return;
  }
  if (motionPreference.matches) return;
  event.preventDefault();
  opening = true;
  const href = openRoom.href;
  screen.classList.add("is-opening");
  scheduleFrame();
  setTimeout(() => location.assign(href),220);
});

window.addEventListener("pageshow",() => {
  opening = false;
  screen.classList.remove("is-opening");
  updateReadouts();
  scheduleFrame();
});
document.addEventListener("visibilitychange",() => {
  if (document.hidden) {
    cancelAnimationFrame(frame);
    frame = 0;
    lastFrame = 0;
  } else scheduleFrame();
});
motionPreference.addEventListener("change",() => select(target));

const pad = value => String(value).padStart(2,"0");
function updateReadouts() {
  const seconds = Math.floor((performance.now() - startedAt) / 1000);
  clock.textContent = [Math.floor(seconds / 3600),Math.floor(seconds / 60) % 60,seconds % 60].map(pad).join(":");
  const now = new Date();
  const date = [now.getFullYear(),pad(now.getMonth() + 1),pad(now.getDate())];
  day.dateTime = date.join("-");
  day.textContent = date.join(".");
}

const platform = navigator.userAgentData?.platform ?? navigator.platform;
const device = matchMedia("(pointer: coarse)").matches ? "MOBILE" : /Mac/i.test(platform) ? "MAC" : /Win/i.test(platform) ? "PC" : "LOCAL";
source.textContent = device;
updateReadouts();
setInterval(updateReadouts,1000);

updateCaption(current);
setMonochrome(readSetting(monochromeKey) === "true");
try {
  scene = createRoomScene(document.getElementById("room-canvas"),() => {
    rendererReady = true;
    scheduleFrame();
  },() => {
    rendererReady = false;
    scheduleFrame();
  });
} catch {
  stage.dataset.renderer = "flat";
}
const resizeObserver = new ResizeObserver(resize);
resizeObserver.observe(stage);
resizeObserver.observe(header);
resizeObserver.observe(caption);
resize();
