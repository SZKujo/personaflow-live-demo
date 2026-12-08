(() => {
  "use strict";

  const { assetUrl } = globalThis.PersonaFlowMvp;

  class StageSurface {
    constructor(element, onEnd, onError) {
      this.element = element;
      this.onEnd = onEnd;
      this.onError = onError;
      this.key = "";
      this.muted = true;
      this.subtitle = document.createElement("div");
      this.subtitle.className = "subtitle";
      this.subtitle.hidden = true;
      this.menuOverlay = document.createElement("aside");
      this.menuOverlay.className = "gift-menu-overlay";
      this.menuOverlay.setAttribute("aria-label", "互动节目单");
      this.menuOverlay.hidden = true;
    }

    showMenu(items = []) {
      const key = JSON.stringify(items);
      if (key === this.menuKey) return;
      this.menuKey = key;
      this.menuOverlay.hidden = !items.length;
      this.menuOverlay.replaceChildren(...items.map(item => {
        const entry = document.createElement("p");
        entry.textContent = `${item.label} · ${item.title}`;
        return entry;
      }));
    }

    setMuted(muted) {
      this.muted = muted;
      const video = this.element.querySelector("video");
      if (video) video.muted = muted;
    }

    async show(snapshot) {
      const { asset, type, visit, text, elapsed, finished, menuItems } = snapshot ?? {};
      this.showMenu(menuItems);
      this.subtitle.hidden = !text || type !== "live";
      this.subtitle.textContent = text ?? "";
      const key = asset ? `${type}:${asset.id}:${visit}` : "idle";
      if (key === this.key) return;
      this.key = key;
      this.element.querySelector("video")?.pause();
      if (!asset) {
        const placeholder = document.createElement("span");
        placeholder.textContent = "节目源待机";
        placeholder.className = "stage-placeholder";
        this.element.replaceChildren(placeholder, this.subtitle, this.menuOverlay);
        return;
      }
      try {
        const src = await assetUrl(asset);
        if (key !== this.key) return;
        if (type === "live") {
          const photo = document.createElement("img");
          photo.alt = "虚拟主播示例画面";
          photo.src = src;
          this.element.replaceChildren(photo, this.subtitle, this.menuOverlay);
          return;
        }
        const player = document.createElement("video");
        player.playsInline = true;
        player.muted = this.muted;
        player.preload = "auto";
        player.onloadedmetadata = () => {
          if (key !== this.key) return;
          if (finished) player.currentTime = Math.max(0, player.duration - 0.08);
          else {
            if (elapsed > 0) player.currentTime = Math.min(elapsed, Math.max(0, player.duration - 0.08));
            player.play().catch(() => {
              if (key !== this.key) return;
              player.muted = true;
              player.play().catch(() => this.onError?.(visit));
            });
          }
        };
        player.onended = () => this.onEnd?.(visit);
        player.onerror = () => this.onError?.(visit);
        player.src = src;
        this.element.replaceChildren(player, this.subtitle, this.menuOverlay);
      } catch {
        if (key === this.key) this.onError?.(visit);
      }
    }
  }

  Object.assign(globalThis.PersonaFlowMvp, { StageSurface });
})();
