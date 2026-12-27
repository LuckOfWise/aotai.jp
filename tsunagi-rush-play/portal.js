// CrazyGames SDK (v3) と、効果音を包む。SDK が無い・失敗しても、load のほかは例外を出さない。
// 使うのは lib/services/portal_web.dart だけ。
(() => {
  let sdk = null;
  const quiet = (f, other) => {
    try {
      const v = f();
      return v === undefined ? other : v;
    } catch (e) {
      console.warn('[portal]', e);
      return other;
    }
  };

  // SDK は「遊び始めた・止めた」を1秒に1回しか受け取らず、残りを捨てる。
  // 間をあけて、いつも最新の状態を届ける
  let want = false, sent = false, sentAt = 0, timer = 0;
  const tell = () => {
    clearTimeout(timer);
    if (!sdk || want === sent) return;
    const rest = sentAt + 1100 - performance.now();
    if (sentAt && rest > 0) {
      timer = setTimeout(tell, rest);
      return;
    }
    sent = want;
    sentAt = performance.now();
    quiet(() => (sent ? sdk.game.gameplayStart() : sdk.game.gameplayStop()));
  };

  let audio = null;
  const sounds = {}, live = new Set();

  window.rushPortal = {
    muted: false,
    get ready() { return !!sdk; },

    // timeoutMs までに使えるようになったら true。間に合わなくても、使えるようになった時点で使い始める
    init(timeoutMs) {
      const boot = (async () => {
        await window.rushSdkLoaded;
        const s = window.CrazyGames.SDK;
        await s.init();
        if (s.environment === 'disabled') return false;
        sdk = s;
        quiet(() => {
          const apply = (v) => { this.muted = !!(v && v.muteAudio); };
          apply(s.game.settings);
          s.game.addSettingsChangeListener(apply);
        });
        tell();
        return true;
      })().catch((e) => {
        console.warn('[portal] no SDK', e);
        return false;
      });
      return Promise.race([boot, new Promise((r) => setTimeout(() => r(false), timeoutMs))]);
    },

    playing(on) {
      want = on;
      tell();
    },

    happytime() {
      if (sdk) quiet(() => sdk.game.happytime());
    },

    // 最後まで流れたら true
    requestAd(type, onStarted) {
      return new Promise((resolve) => {
        if (!sdk) return resolve(false);
        try {
          sdk.ad.requestAd(type, {
            adStarted: () => onStarted(),
            adFinished: () => resolve(true),
            adError: (e) => {
              console.info('[portal] ad', e && e.code);
              resolve(false);
            },
          });
        } catch (e) {
          console.warn('[portal]', e);
          resolve(false);
        }
      });
    },

    // 分からないときは true（押しても広告が出ないボタンを見せない）
    async hasAdblock() {
      if (!sdk) return true;
      try {
        return !!(await sdk.ad.hasAdblock());
      } catch (e) {
        return true;
      }
    },

    // ブラウザは、最初に触るまで音を出させない。触るたびに、止まっていれば動かす
    loadSounds(names) {
      quiet(() => {
        audio = new (window.AudioContext || window.webkitAudioContext)();
        const wake = () => {
          if (audio.state !== 'running') audio.resume().catch(() => {});
        };
        for (const e of ['pointerdown', 'pointerup', 'touchend', 'keydown']) {
          addEventListener(e, wake, { capture: true, passive: true });
        }
        for (const n of names) {
          fetch(`assets/assets/sfx/${n}.wav`)
            .then((r) => r.arrayBuffer())
            .then((b) => new Promise((ok, ng) => audio.decodeAudioData(b, ok, ng)))
            .then((b) => { sounds[n] = b; })
            .catch((e) => console.warn('[portal] sound', n, e));
        }
      });
    },

    playSound(name) {
      if (!audio || audio.state !== 'running' || !sounds[name]) return;
      quiet(() => {
        const s = audio.createBufferSource(), g = audio.createGain();
        s.buffer = sounds[name];
        g.gain.value = 0.8;
        s.connect(g).connect(audio.destination);
        live.add(s);
        s.onended = () => live.delete(s);
        s.start();
      });
    },

    stopSounds() {
      for (const s of live) quiet(() => s.stop());
      live.clear();
    },

    load() {
      return sdk.data.getItem('save') ?? null;
    },

    save(data) {
      return quiet(() => {
        sdk.data.setItem('save', data);
        return true;
      }, false);
    },
  };
})();
