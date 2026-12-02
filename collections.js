"use strict";

PF.listStates = new Map();
PF.listState = key => {
  if (!PF.listStates.has(key)) PF.listStates.set(key,{query:"",filter:"all",page:1});
  return PF.listStates.get(key);
};
PF.roomListKey = (name,room = PF.state) => name + "-" + room.programId;
PF.matchesSearch = (query,...values) => {
  if (!query.trim()) return true;
  const text = values.flat(Infinity).filter(Boolean).join(" ").normalize("NFKC").toLocaleLowerCase();
  return query.normalize("NFKC").trim().toLocaleLowerCase().split(/\s+/).every(term => text.includes(term));
};
PF.searchField = (key,label,placeholder = label) => '<input type="search" class="list-search" id="search-' + PF.escape(key)
  + '" data-list-search="' + PF.escape(key) + '" aria-label="' + PF.escape(label) + '" placeholder="' + PF.escape(placeholder)
  + '" value="' + PF.escape(PF.listState(key).query) + '">';
PF.listFilter = (key,label,options) => {
  const {filter} = PF.listState(key);
  return '<select class="list-filter" id="filter-' + PF.escape(key) + '" data-list-filter="' + PF.escape(key) + '" aria-label="' + PF.escape(label) + '">'
    + options.map(([value,name]) => '<option value="' + PF.escape(value) + '"' + (value === filter ? " selected" : "") + '>' + PF.escape(name) + '</option>').join("") + '</select>';
};
PF.paginate = (key,items,size = 12) => {
  const list = PF.listState(key);
  const total = items.length;
  const pages = Math.max(1,Math.ceil(total / size));
  const page = list.page = Math.min(pages,Math.max(1,list.page));
  const start = (page - 1) * size;
  return {key,items:items.slice(start,start + size),total,pages,page,start};
};
PF.pager = page => {
  if (page.total === 0) return "";
  const start = page.start + 1;
  const end = page.start + page.items.length;
  const control = (label,target,enabled) => PF.button(label,"list-page","sub small",'data-id="' + PF.escape(page.key + ":" + target) + '"' + PF.no(enabled));
  return '<div class="list-footer"><span aria-live="polite">' + start + '–' + end + ' / ' + page.total + ' 条</span>'
    + (page.pages > 1 ? '<div class="inline">' + control("上一页",page.page-1,page.page>1)
      + '<span>第 ' + page.page + ' / ' + page.pages + ' 页</span>' + control("下一页",page.page+1,page.page<page.pages) + '</div>' : "") + '</div>';
};
PF.listEmpty = (label,empty) => PF.empty(label ? "没有符合条件的结果，试试清除筛选。" : empty);
PF.setListQuery = (key,value) => {
  Object.assign(PF.listState(key),{query:value,page:1});
};
PF.setListFilter = (key,value) => {
  Object.assign(PF.listState(key),{filter:value,page:1});
};

const sessionStamp = new Intl.DateTimeFormat("zh-CN",{timeZone:"Asia/Shanghai",year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",hourCycle:"h23"});
PF.sessionLabel = (replay,room = PF.state) => {
  if (replay.startedAt || replay.endedAt) return sessionStamp.format(replay.startedAt || replay.endedAt) + " · " + replay.duration;
  const number = room.replays.length - room.replays.findIndex(item => item.id === replay.id);
  return "历史场次 " + number + " · " + replay.duration;
};
PF.historyChoice = (kind,label,picked) => '<div class="session-choice"><span><small>' + label + '</small><b>' + PF.escape(picked)
  + '</b></span>' + PF.button("切换场次","choose-history","sub small",'data-id="' + kind + '"') + '</div>';

PF.focusSnapshot = root => {
  const element = document.activeElement;
  if (!root.contains(element)) return null;
  const area = element.matches("textarea,input[type=search],input[type=text]");
  return {id:element.id,action:element.dataset.action,key:element.dataset.id,
    selection:area ? [element.selectionStart,element.selectionEnd] : null};
};
PF.restoreFocus = (root,snapshot) => {
  if (!snapshot) return;
  const target = (snapshot.id && document.getElementById(snapshot.id)) ||
    (snapshot.action && [...root.querySelectorAll("[data-action]")].find(el => el.dataset.action === snapshot.action && el.dataset.id === snapshot.key));
  if (!target || !root.contains(target) || target.disabled) return;
  target.focus({preventScroll:true});
  if (snapshot.selection?.every(Number.isInteger) && target.setSelectionRange) target.setSelectionRange(...snapshot.selection);
};
PF.openListDialog = (title,renderItems) => {
  PF.dialog(title,'<div class="list-dialog" data-dialog-list></div>');
  PF.refreshListDialog = () => {
    const pane = PF.dlg.querySelector("[data-dialog-list]");
    if (!pane) return;
    const focused = PF.focusSnapshot(pane);
    pane.innerHTML = renderItems();
    PF.restoreFocus(pane,focused);
  };
  PF.refreshListDialog();
  PF.dlg.querySelector("input[type=search]")?.focus();
};
PF.picker = (key,label,items,fields,render,size = 9) => {
  const {query} = PF.listState(key);
  const page = PF.paginate(key,items.filter(item => PF.matchesSearch(query,...fields(item))),size);
  return '<div class="list-tools">' + PF.searchField(key,label) + '</div>'
    + (page.total ? '<div class="ops-list">' + page.items.map(render).join("") + '</div>' + PF.pager(page) : PF.listEmpty(query,"暂无记录。"));
};

PF.viewerDirectory = (kind,room,viewers) => {
  const key = PF.roomListKey(kind,room);
  const {query,filter} = PF.listState(key);
  const memory = kind === "viewer-memory";
  const idKey = memory ? "memoryViewer" : "viewerId";
  const matches = viewers.filter(viewer => PF.matchesSearch(query,viewer.name,PF.viewerPlatform(viewer),viewer.label)
    && (filter === "all" || (memory ? PF.viewerStatus(viewer) : viewer.mode) === filter));
  if (room.revealViewer?.key === key) {
    const index = matches.findIndex(item => item.id === room.revealViewer.id);
    if (index >= 0) PF.listState(key).page = Math.floor(index / 10) + 1;
    room.revealViewer = null;
  }
  const result = PF.paginate(key,matches,10);
  const selected = result.items.find(item => item.id === room[idKey]) ?? result.items[0];
  room[idKey] = selected?.id ?? null;
  const filters = memory ? ["重点维护","维护候选"] : ["待审核","人工接管","已回复","未授权"];
  const controls = '<div class="list-tools viewer-controls">' + PF.searchField(key,"搜索观众或平台")
    + PF.listFilter(key,"筛选观众状态",[["all","全部状态"],...filters.map(item => [item,item])]) + '</div>';
  const rows = result.items.map(item => '<button type="button" data-action="' + (memory ? "memory-viewer" : "select-viewer") + '" data-id="' + item.id
    + '" class="viewer ' + (item.id === selected.id ? "chosen" : "") + '" aria-pressed="' + (item.id === selected.id) + '"><span class="avatar">'
    + PF.escape(item.initial) + '</span><span><b>' + PF.escape(item.name) + '</b><small>' + PF.escape(PF.viewerPlatform(item) + " · "
      + (memory ? PF.viewerStatus(item) : item.mode)) + '</small></span></button>').join("");
  const html = '<section class="panel">' + PF.panelTitle(memory ? "观众列表" : "观众会话") + controls
    + (result.total ? '<div class="viewer-list">' + rows + '</div>' + PF.pager(result) : PF.listEmpty(query || filter !== "all","此直播间暂无记录。")) + '</section>';
  return {selected,html};
};
PF.revealViewer = (room,kind,id) => {
  const key = PF.roomListKey(kind,room);
  PF.setListQuery(key,"");
  PF.setListFilter(key,"all");
  room.revealViewer = {key,id};
};
PF.roomControl = () => PF.store.programs.length > 20
  ? PF.button(PF.program().name + " ▾","switch-room","sub small",'id="room-picker" aria-label="切换直播间"')
  : '<select id="choose-room" aria-label="切换直播间">' + PF.store.programs.map(program => '<option value="' + program.id + '"'
    + (program.id === PF.store.roomId ? " selected" : "") + '>' + PF.escape(program.name + (PF.store.rooms[program.id].live === "live" ? " · 直播中" : "")) + '</option>').join("") + '</select>';

PF.historySelection = {analytics:"analyticsSelection",replay:"replayId",memory:"memorySession"};
PF.sessionControl = (kind,id,selected,currentLabel) => {
  const room = PF.state;
  const active = room.replays.find(replay => replay.id === selected);
  if (room.replays.length > 12) return PF.historyChoice(kind,"场次",active ? PF.sessionLabel(active,room) : currentLabel);
  return '<label class="select-label">场次<select id="' + id + '">'
    + (currentLabel ? '<option value="current">' + currentLabel + '</option>' : "")
    + room.replays.map(replay => '<option value="' + replay.id + '"' + (replay.id === selected ? " selected" : "") + '>'
      + PF.escape(PF.sessionLabel(replay,room)) + '</option>').join("") + '</select></label>';
};
PF.pickHistory = (kind,id) => {
  if (!PF.historySelection[kind]) return;
  const room = PF.state;
  room[PF.historySelection[kind]] = id;
  if (kind === "replay") room.highlightId = room.replays.find(replay => replay.id === id)?.moments?.[0]?.id;
};
