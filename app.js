"use strict";

const main = document.getElementById("app");
const nav = document.getElementById("nav");
const roomNav = document.getElementById("room-nav");
const toast = document.getElementById("toast");
let toastTimeout;
let renderedLocation;
PF.toast = message => {
  const notice = PF.dlg.open ? PF.dlg.querySelector(".form-notice") : null;
  if (notice) {
    notice.textContent = message;
    notice.hidden = false;
    return;
  }
  clearTimeout(toastTimeout);
  toast.textContent = message;
  toast.classList.add("visible");
  toastTimeout = setTimeout(() => toast.classList.remove("visible"), 3100);
};
PF.render = () => {
  const item = [...PF.nav.flatMap(group => group[1]),...PF.roomNav].find(entry => entry[0] === PF.route);
  const inRoom = PF.roomRoutes.includes(PF.route);
  const breadcrumb = document.getElementById("crumb");
  const locationKey = PF.href(PF.route);
  const sameLocation = renderedLocation === locationKey;
  document.body.classList.toggle("sample-tools-on",Boolean(PF.store.sampleTools));
  document.getElementById("sample-tools").setAttribute("aria-pressed",String(Boolean(PF.store.sampleTools)));
  if (!sameLocation) {
    clearTimeout(toastTimeout);
    toast.classList.remove("visible");
    nav.innerHTML = PF.renderNav();
    roomNav.hidden = !inRoom;
    roomNav.innerHTML = inRoom ? PF.renderRoomNav() : "";
    breadcrumb.innerHTML = inRoom
      ? '<a href="#programs">节目管理</a><span class="separator">/</span>' + PF.roomControl() + '<span class="separator room-separator">/</span><strong class="room-crumb">' + item[1] + '</strong>' 
      : '<span>工作区</span><span class="separator">/</span><strong>' + item[1] + '</strong>';
    renderedLocation = locationKey;
  }
  if (inRoom) {
    PF.syncSources();
    [...(breadcrumb.querySelector("#choose-room")?.options ?? [])].forEach(option => {
      option.textContent = PF.program(option.value).name + (PF.store.rooms[option.value].live === "live" ? " · 直播中" : "");
    });
  }
  const focused = sameLocation ? PF.focusSnapshot(main) : null;
  const scrollAreas = [".events",".table-wrap",".timeline-scroll"];
  const positions = sameLocation ? scrollAreas.map(selector => [...main.querySelectorAll(selector)].map(el => [el.scrollTop,el.scrollLeft])) : [];
  const previousVideo = main.querySelector("#preview .clip-video video");
  main.innerHTML = PF[PF.route]();
  PF.mountPreviewVideo(main,previousVideo);
  scrollAreas.forEach((selector,index) => main.querySelectorAll(selector).forEach((element,item) => {
    if (positions[index]?.[item]) [element.scrollTop,element.scrollLeft] = positions[index][item];
  }));
  if (!PF.dlg.open) PF.restoreFocus(main,focused);
  PF.save();
};
PF.go = (route, roomId = PF.store.roomId) => {
  PF.route = route;
  PF.store.roomId = roomId;
  const target = PF.href(route,roomId);
  if (location.hash !== target) location.hash = target;
};
PF.routeFromURL = () => {
  const parts = location.hash.slice(1).split("/");
  if (parts[0] === "room" && PF.store.programs.some(program => program.id === parts[1]) && PF.roomRoutes.includes(parts[2])) {
    PF.store.roomId = parts[1];
    PF.route = parts[2];
  } else {
    PF.route = [...PF.nav.flatMap(group => group[1]),...PF.roomNav].some(item => item[0] === parts[0]) ? parts[0] : "programs";
  }
  if (PF.roomRoutes.includes(PF.route)) PF.tickDistribution(PF.state,PF.program(),Date.now());
  PF.render();
};
window.addEventListener("hashchange", () => {
  if (PF.dlg.open) PF.dlg.close();
  PF.routeFromURL();
  window.scrollTo(0,0);
});
document.addEventListener("click", event => {
  const button = event.target.closest("[data-action]");
  const action = button && PF.actions[button.dataset.action];
  if (!action) return;
  const result = action(button.dataset.id);
  if (!PF.dlg.open && result !== false) PF.render();
  if (typeof result === "string") PF.toast(result);
});
document.addEventListener("change", event => {
  if (event.target.dataset.listFilter) {
    PF.setListFilter(event.target.dataset.listFilter,event.target.value);
    if (PF.dlg.open) PF.refreshListDialog?.();
    else PF.render();
    return;
  }
  if (event.target.id === "choose-room") {
    PF.go(PF.route,event.target.value);
    PF.render();
    document.getElementById("choose-room")?.focus();
    return;
  }
  if (event.target.id === "choose-platform") {
    PF.state.platformFilter = event.target.value;
    PF.listState(PF.roomListKey("events")).page = 1;
    PF.render();
    document.getElementById("choose-platform")?.focus();
    return;
  }
  if (event.target.id === "preview-platform") {
    PF.state.previewChannel = event.target.value;
    PF.render();
    document.getElementById("preview-platform")?.focus();
    return;
  }
  const sessions = {"analytics-session":"analytics","memory-session":"memory","choose-replay":"replay"};
  if (sessions[event.target.id]) {
    PF.pickHistory(sessions[event.target.id],event.target.value);
    PF.render();
  } else if (event.target.id === "analytics-platform") {
    PF.state.analyticsPlatform = event.target.value;
    PF.render();
  }
});
let searchTimer;
document.addEventListener("input", event => {
  const input = event.target;
  if (input.dataset.listSearch && !event.isComposing) {
    PF.setListQuery(input.dataset.listSearch,input.value);
    clearTimeout(searchTimer);
    const dialog = PF.dlg.open;
    searchTimer = setTimeout(() => {
      if (dialog && PF.dlg.open) PF.refreshListDialog?.();
      else if (!PF.dlg.open) PF.render();
    },100);
    return;
  }
  if (input.id !== "draft") return;
  const viewer = PF.activeViewer();
  if (viewer) viewer.draft = input.value;
  PF.save();
});
PF.initializeContent();
PF.routeFromURL();

const updateText = (id, value) => {
  const element = document.getElementById(id);
  if (element) element.textContent = value;
};

PF.tickRoom = (room,program,now) => {
  let changed = PF.tickReplies(room,now);
  changed = PF.tickExports(room,now) || changed;
  changed = PF.tickDistribution(room,program,now) || changed;
  changed = PF.tickGift(room,program,now) || changed;
  const active = room === PF.state && PF.route === "director";
  if (active) updateText("live-clock",PF.time(PF.elapsed(room)));
  if (active) {
    const gift = PF.activeGift(room);
    const progress = document.getElementById("gift-progress");
    if (progress && gift?.phase === "playing") progress.value = (now - gift.onAirAt) / (gift.item.length * 10);
  }
  if (active && room.split) {
    const deadline = room.split.phase === "preparing" ? room.split.cutAt : room.split.endAt;
    updateText("split-clock",PF.time(Math.ceil((deadline - now) / 1000)));
  }
  if (room.source === "prerecorded") {
    const seconds = Math.max(0,(now - room.clipAt) / 1000);
    const clip = PF.clip(room.clip);
    const tail = room.clipBridge ? 0.35 : 0;
    if (seconds < clip.length + tail) changed = PF.refreshClipBridge(room,clip,now) || changed;
    if (active) {
      updateText("clip-clock",PF.time(seconds));
      const indicator = document.getElementById("clip-progress");
      if (indicator) indicator.style.width = Math.min(100,seconds / clip.length * 100) + "%";
    }
    if (seconds >= clip.length + tail) {
      const inserted = room.clipInserted;
      PF.returnLive("片段播放结束",room);
      if (!inserted && room.auto && PF.currentSegment(room,program)?.type === "预制") PF.advance(room,program);
      else room.segmentAt = now;
      changed = true;
    }
  }
  if (room.pk.on) {
    const remaining = (room.pk.ends - now) / 1000;
    if (active) {
      updateText("pk-clock",PF.time(Math.ceil(remaining)));
      updateText("pk-dialog-clock",PF.time(Math.ceil(remaining)));
    }
    if (remaining <= 0) {
      PF.finishPK(room);
      changed = true;
      if (active && !PF.dlg.open) PF.toast("PK 时间到，已回到节目画面");
    }
  }
  if (room.auto && PF.liveForDistribution(room) && room.segmentAt && room.source === "realtime" && !room.pk.on && !room.split && !PF.activeGift(room)) {
    const segment = PF.currentSegment(room,program);
    if (segment && now - room.segmentAt >= segment.length * 1000) {
      if (PF.advance(room,program)) {
        room.auto = false;
        PF.log("时间线已到片尾","等待导播收播",room);
      }
      changed = true;
    }
  }
  if (!changed && PF.tickHotspots(room,program)) changed = true;
  return changed;
};

setInterval(() => {
  const now = Date.now();
  const changedPrograms = PF.store.programs.filter(program => PF.tickRoom(PF.store.rooms[program.id],program,now));
  if (!changedPrograms.length) return;
  if (PF.dlg.open && PF.dlg.querySelector('[data-list-search="' + PF.roomListKey("gift-history") + '"]')) PF.refreshListDialog();
  if (["director","viewers","replay"].includes(PF.route) && changedPrograms.some(program => program.id === PF.store.roomId)) PF.render();
  else PF.save();
},350);
