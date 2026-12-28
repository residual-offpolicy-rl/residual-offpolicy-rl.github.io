(() => {
  // Click-to-play YouTube facades
  document.querySelectorAll('.yt-facade[data-yt-id]').forEach((btn) => {
    btn.addEventListener(
      'click',
      () => {
        const id = btn.dataset.ytId;
        const title =
          btn.dataset.ytTitle || btn.getAttribute('aria-label') || 'YouTube video';
        const iframe = document.createElement('iframe');
        iframe.src = `https://www.youtube-nocookie.com/embed/${encodeURIComponent(id)}?autoplay=1&rel=0`;
        iframe.title = title;
        iframe.allow =
          'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture';
        iframe.allowFullscreen = true;
        btn.replaceWith(iframe);
        iframe.focus();
      },
      { once: true }
    );
  });

  // Lazy-hydrated, viewport-gated playback for local videos
  const videos = Array.from(document.querySelectorAll('video[data-lazy-video]'));
  if (!videos.length) return;

  const state = new WeakMap();
  const visibleVideos = new Set();

  const hydrate = (video) => {
    const s = state.get(video);
    if (s.hydrated) return;
    s.hydrated = true;
    if (video.dataset.poster) {
      video.poster = video.dataset.poster;
      video.removeAttribute('data-poster');
    }
    let changed = false;
    if (video.dataset.src) {
      video.src = video.dataset.src;
      video.removeAttribute('data-src');
      changed = true;
    }
    video.querySelectorAll('source[data-src]').forEach((source) => {
      source.src = source.dataset.src;
      source.removeAttribute('data-src');
      changed = true;
    });
    if (changed) video.load();
  };

  const syncPlayback = (video) => {
    const s = state.get(video);
    const shouldPlay = s.intersecting && !document.hidden;

    if (shouldPlay) {
      hydrate(video);
      s.wantPlay = true;
      if (s.playingPromise || !video.paused) return;
      const p = video.play();
      if (p && typeof p.then === 'function') {
        s.playingPromise = p;
        p.then(
          () => {
            if (s.playingPromise === p) s.playingPromise = null;
            s.abortRetries = 0;
            if ((!s.wantPlay || !s.intersecting || document.hidden) && !video.paused) {
              video.pause();
            } else if (s.wantPlay && s.intersecting && !document.hidden && video.paused) {
              Promise.resolve().then(() => syncPlayback(video));
            }
          },
          (err) => {
            if (s.playingPromise === p) s.playingPromise = null;
            if (
              err &&
              err.name === 'AbortError' &&
              s.abortRetries < 2 &&
              s.wantPlay &&
              s.intersecting &&
              !document.hidden &&
              video.paused
            ) {
              s.abortRetries += 1;
              Promise.resolve().then(() => syncPlayback(video));
            }
          }
        );
      }
    } else {
      s.wantPlay = false;
      if (!video.paused) {
        video.pause();
      }
    }
  };

  videos.forEach((video) => {
    state.set(video, {
      hydrated: false,
      intersecting: false,
      wantPlay: false,
      playingPromise: null,
      abortRetries: 0,
    });
    video.addEventListener('play', () => {
      const s = state.get(video);
      if (!s.intersecting || document.hidden) {
        s.wantPlay = false;
        video.pause();
      }
    });
  });

  document.addEventListener('visibilitychange', () => {
    visibleVideos.forEach(syncPlayback);
  });

  if (!('IntersectionObserver' in window)) {
    videos.forEach((v) => {
      state.get(v).intersecting = true;
      visibleVideos.add(v);
      syncPlayback(v);
    });
    return;
  }

  const hydrateObserver = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        hydrate(entry.target);
        hydrateObserver.unobserve(entry.target);
      });
    },
    { rootMargin: '250px 0px' }
  );

  const playObserver = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        const video = entry.target;
        const s = state.get(video);
        s.intersecting = entry.isIntersecting;
        if (entry.isIntersecting) {
          s.abortRetries = 0;
          visibleVideos.add(video);
        } else {
          visibleVideos.delete(video);
        }
        syncPlayback(video);
      });
    },
    { threshold: 0.1 }
  );

  videos.forEach((video) => {
    hydrateObserver.observe(video);
    playObserver.observe(video);
  });
})();
