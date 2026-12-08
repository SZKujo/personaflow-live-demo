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
    }

    setMuted(muted) {
      this.muted = muted;
      const video = this.element.querySelector("video");
      if (video) video.muted = muted;
    }

    async show(snapshot) {
      const { asset, type, visit, elapsed, finished } = snapshot ?? {};
      const key = asset ? `${type}:${asset.id}:${visit}` : "idle";
      if (key === this.key) return;
      this.key = key;
      this.element.querySelector("video")?.pause();
      if (!asset) {
        const placeholder = document.createElement("span");
        placeholder.textContent = "节目源待机";
        placeholder.className = "stage-placeholder";
        this.element.replaceChildren(placeholder);
        return;
      }
      try {
        const src = await assetUrl(asset);
        if (key !== this.key) return;
        if (type === "live") {
          const photo = document.createElement("img");
          photo.alt = "虚拟主播示例画面";
          photo.src = src;
          this.element.replaceChildren(photo);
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
        this.element.replaceChildren(player);
      } catch {
        if (key === this.key) this.onError?.(visit);
      }
    }
  }

  Object.assign(globalThis.PersonaFlowMvp, { StageSurface });
})();
