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
      this.menuTrack = document.createElement("div");
      this.menuTrack.className = "gift-menu-track";
      this.menuOverlay.append(this.menuTrack);
    }

    showMenu(items = []) {
      const key = JSON.stringify(items);
      if (key === this.menuKey) return;
      this.menuKey = key;
      this.menuDistance = undefined;
      this.menuAnimation?.cancel();
      this.menuOverlay.hidden = !items.length;
      this.menuTrack.classList.toggle("two-columns", items.length > 8);
      this.menuTrack.replaceChildren(...items.map(item => {
        const entry = document.createElement("p");
        entry.textContent = `${item.label} · ${item.title}`;
        return entry;
      }));
      this.scrollMenu();
    }

    scrollMenu() {
      requestAnimationFrame(() => {
        const distance = this.menuTrack.offsetHeight - this.menuOverlay.clientHeight + 10;
        if (distance === this.menuDistance) return;
        this.menuDistance = distance;
        this.menuAnimation?.cancel();
        if (!this.menuOverlay.hidden && distance > 1) {
          this.menuAnimation = this.menuTrack.animate([
            { transform: "translateY(0)", offset: 0 },
            { transform: "translateY(0)", offset: 0.18 },
            { transform: `translateY(-${distance}px)`, offset: 0.85 },
            { transform: `translateY(-${distance}px)`, offset: 1 },
          ], { duration: Math.max(8500, distance * 100), iterations: Infinity, direction: "alternate" });
        }
      });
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
        this.scrollMenu();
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
          this.scrollMenu();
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
        this.scrollMenu();
      } catch {
        if (key === this.key) this.onError?.(visit);
      }
    }
  }

  Object.assign(globalThis.PersonaFlowMvp, { StageSurface });
})();
