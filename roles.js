"use strict";

PF.avatarModels = {"vidu-s2-avatar-component":"Vidu S2 Avatar · 组件版"};
PF.dialogueModels = {"deepseek-flash":"DeepSeek V4.1 Flash","deepseek-v4-pro":"DeepSeek V4 Pro","MiniMax-M3":"MiniMax M3","MiniMax-M2.7":"MiniMax M2.7"};
const builtInVoices = ["自然女声","活力女声","柔和女声","自然男声","沉稳男声","活力男声"];
PF.extractRoleTags = persona => PF.topicTags.filter(([,pattern]) => pattern.test(persona.normalize("NFKC"))).map(([tag]) => tag);
PF.roleVoiceLabel = role => role.voiceSource === "upload" ? "上传音色" : role.voice;

PF.initializeRoles = () => {
  for (const role of PF.store.roles) {
    role.persona ??= role.description ?? "";
    role.avatarModel ??= Object.keys(PF.avatarModels)[0];
    role.dialogueModel ??= role.id === "ache" ? "MiniMax-M3" : "deepseek-flash";
    role.voiceSource ??= "builtin";
    role.tagMode ??= "auto";
  }
};

const roleSelect = (name,label,options,selected) => '<label>' + label + '<select name="' + name + '">'
  + Object.entries(options).map(([value,text]) => '<option value="' + PF.escape(value) + '"' + (value === selected ? ' selected' : '') + '>' + PF.escape(text) + '</option>').join("") + '</select></label>';

PF.roleDialog = (role = null) => {
  const f = PF.fields;
  const initialPersona = role?.persona ?? "";
  let tagMode = role?.tagMode ?? "auto";
  let lastExtracted = initialPersona;
  const live = role && PF.store.programs.some(program => program.roleId === role.id && PF.liveForDistribution(PF.store.rooms[program.id]));
  PF.dialog(role ? "编辑角色" : "新增角色",'<div class="role-form">'
    + '<section class="role-form-section"><h3>基础设定</h3>' + f.text("name","角色名",role?.name,"例如：周末电台","required maxlength=24")
    + '<label>角色人设<textarea name="persona" rows="5" required maxlength="6000" placeholder="写下角色背景、性格、说话方式、熟悉的话题和行为指令。">' + PF.escape(initialPersona) + '</textarea></label>'
    + '<div class="role-tags-editor">' + f.text("tags","角色标签",(role?.tags ?? []).join("、"),"用顿号或逗号分隔","maxlength=100")
    + '<button type="button" class="btn sub small" data-extract-role-tags>从人设提取</button></div><p class="muted" data-role-tag-state aria-live="polite"></p></section>'
    + '<section class="role-form-section"><h3>声音和形象</h3><div class="fields-grid role-columns">'
    + '<div class="role-form-section">' + roleSelect("voiceSource","音色来源",{builtin:"系统内置",upload:"上传音色"},role?.voiceSource)
    + f.select("voice","内置音色",builtInVoices,role?.voice ?? builtInVoices[0])
    + '<div data-voice-upload hidden><label>音色样本<input type="file" name="voiceFile" accept="audio/*,.wav,.mp3,.m4a,.ogg"></label><small data-voice-name></small><audio controls preload="metadata" hidden aria-label="试听上传的音色样本"></audio></div></div>'
    + '<div class="role-form-section"><label>形象设定图<input name="imageFile" type="file" accept="image/png,image/jpeg,image/webp"></label>'
    + '<img class="role-form-image" alt="形象设定图预览" hidden><small data-image-name>支持 JPG、PNG、WebP</small></div></div></section>'
    + '<section class="role-form-section"><h3>生成模型</h3><div class="fields-grid role-columns">'
    + roleSelect("avatarModel","实时画面生成模型",PF.avatarModels,role?.avatarModel) + roleSelect("dialogueModel","对话大语言模型",PF.dialogueModels,role?.dialogueModel)
    + '</div><p class="muted">对话模型按角色人设、本场主线和观众互动生成回复。画面模型用配音和动作指令驱动形象。</p></section>'
    + (live ? '<p class="callout">当前直播和彩排使用已选的角色版本。保存后，新开场次使用这份配置。</p>' : '') + '</div>',
    role ? "保存角色" : "创建角色",async data => {
      const needsVoice = data.get("voiceSource") === "upload";
      const sample = needsVoice ? voiceFile : null;
      const picture = imageFile;
      const persona = data.get("persona").trim();
      const tags = tagMode === "auto" && persona !== lastExtracted ? PF.extractRoleTags(persona) : PF.parseTags(data.get("tags"));
      const savedTagMode = tagMode;
      if (needsVoice && !sample && !role?.voiceAsset) { PF.toast("请选择一个音色样本，或改用系统内置音色"); return false; }
      if (picture) {
        try { (await createImageBitmap(picture)).close(); }
        catch { PF.toast("设定图无法读取，请换一张图片"); return false; }
      }
      const image = picture ? PF.roleMediaId() : role?.image ?? "";
      const voiceAsset = sample ? PF.roleMediaId() : role?.voiceAsset ?? "";
      const files = [];
      if (picture) files.push([image,picture]);
      if (sample) files.push([voiceAsset,sample]);
      if (files.length) {
        try { await PF.saveRoleFiles(files); }
        catch { PF.toast("文件保存失败，请检查浏览器的本地存储空间后重试"); return false; }
      }
      if (!PF.dlg.open || !form.isConnected) return false;
      if (role) {
        for (const program of PF.store.programs.filter(item => item.roleId === role.id)) {
          const room = PF.store.rooms[program.id];
          if (PF.liveForDistribution(room)) room.roleSnapshot ??= structuredClone(PF.role(program));
        }
      }
      const saved = role ?? {id:"role-" + PF.uid()};
      Object.assign(saved,{name:data.get("name").trim(),persona,voiceSource:data.get("voiceSource"),voice:data.get("voice"),
        avatarModel:data.get("avatarModel"),dialogueModel:data.get("dialogueModel"),tags,tagMode:savedTagMode,image,voiceAsset,
        imageName:picture?.name ?? role?.imageName,voiceName:sample?.name ?? role?.voiceName});
      if (!role) {
        PF.store.roles.unshift(saved);
        PF.setListQuery("asset-library","");
        PF.setListFilter("asset-library","all");
      }
      return role ? "角色设置已保存" : "角色已创建，可在节目配置中选用";
    });

  const form = PF.dlg.querySelector("form");
  const notice = form.querySelector(".form-notice");
  form.insertBefore(notice,form.querySelector(".modal-actions"));
  const audio = form.querySelector("audio");
  const imagePreview = form.querySelector(".role-form-image");
  let voiceFile, imageFile;
  const previews = new Map();
  const preview = (element,url) => {
    element.hidden = !url;
    if (url) element.src = url;
    else element.removeAttribute("src");
  };
  const setPreviewFile = (element,file) => {
    if (previews.has(element)) URL.revokeObjectURL(previews.get(element));
    if (file) previews.set(element,URL.createObjectURL(file));
    else previews.delete(element);
    return previews.get(element);
  };
  const toggleVoice = () => {
    notice.hidden = true;
    const upload = form.elements.voiceSource.value === "upload";
    form.elements.voice.closest("label").hidden = upload;
    form.querySelector("[data-voice-upload]").hidden = !upload;
    if (!upload) audio.pause();
  };
  form.elements.voiceSource.addEventListener("change",toggleVoice);
  toggleVoice();
  form.querySelector("[data-voice-name]").textContent = role?.voiceName ?? "支持 WAV、MP3、M4A、OGG，最多 20 MB";
  if (role?.voiceAsset) PF.roleMediaURL(role.voiceAsset).then(url => { if (!voiceFile) preview(audio,url); });
  if (role?.image) {
    form.querySelector("[data-image-name]").textContent = role.imageName ?? "当前设定图";
    if (role.image.startsWith("role-media:")) PF.roleMediaURL(role.image).then(url => { if (!imageFile) preview(imagePreview,url); });
    else preview(imagePreview,PF.roleImageURL(role.image));
  }
  form.elements.voiceFile.addEventListener("change",event => {
    const file = event.target.files[0];
    if (!file) return;
    if (file.size > 20 * 1024 * 1024 || !(file.type.startsWith("audio/") || /\.(wav|mp3|m4a|ogg)$/i.test(file.name))) {
      event.target.value = "";
      PF.toast("请选择 20 MB 以内的音频样本");
      return;
    }
    voiceFile = file;
    notice.hidden = true;
    form.querySelector("[data-voice-name]").textContent = file.name;
    preview(audio,setPreviewFile(audio,file));
  });
  form.elements.imageFile.addEventListener("change",event => {
    const file = event.target.files[0];
    if (!file) return;
    if (file.size > 10 * 1024 * 1024 || !["image/jpeg","image/png","image/webp"].includes(file.type)) {
      event.target.value = "";
      PF.toast("请选择 10 MB 以内的 JPG、PNG 或 WebP 图片");
      return;
    }
    imageFile = file;
    notice.hidden = true;
    form.querySelector("[data-image-name]").textContent = file.name;
    preview(imagePreview,setPreviewFile(imagePreview,file));
  });
  imagePreview.addEventListener("error",() => {
    if (imageFile) PF.toast("设定图无法读取，请换一张图片");
  });
  PF.dlg.addEventListener("close",() => previews.forEach(url => URL.revokeObjectURL(url)),{once:true});

  const tagState = form.querySelector("[data-role-tag-state]");
  const showTagMode = () => { tagState.textContent = tagMode === "auto" ? "按人设提取，用于热点匹配，可手动修改。" : "当前标签由你维护，可重新从人设提取。"; };
  const extract = () => {
    lastExtracted = form.elements.persona.value.trim();
    form.elements.tags.value = PF.extractRoleTags(lastExtracted).join("、");
    tagMode = "auto";
    showTagMode();
    if (!form.elements.tags.value) tagState.textContent = "暂未提取到话题标签，可继续补充人设或手动填写。";
  };
  showTagMode();
  const updateAutoTags = () => {
    if (tagMode === "auto" && form.elements.persona.value.trim() !== lastExtracted) extract();
  };
  form.elements.persona.addEventListener("input",event => {
    if (!event.isComposing) updateAutoTags();
  });
  form.elements.persona.addEventListener("compositionend",updateAutoTags);
  form.elements.tags.addEventListener("input",() => { tagMode = "manual"; showTagMode(); });
  form.querySelector("[data-extract-role-tags]").addEventListener("click",extract);
};
