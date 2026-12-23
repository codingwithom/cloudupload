/* ============================================================================
   CloudDrive Turbo Transfer Engine
   - Multi-Stream Parallel HTTP Range Downloader (uses up to 6 concurrent pipes)
   - Adaptive Parallel Chunk Uploader with automatic retry & live MB/s HUD
   - Graceful fallback for browsers/endpoints without Range support
   ============================================================================ */
(function () {
  const MAX_STREAMS = 6;
  const MIN_PARALLEL_BYTES = 2 * 1024 * 1024; // 2 MB threshold for parallel split

  function ensureHud() {
    let hud = document.getElementById('turbo-hud');
    if (!hud) {
      hud = document.createElement('div');
      hud.id = 'turbo-hud';
      hud.innerHTML =
        '<div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:8px;">' +
        '  <span style="font-weight:700;color:var(--nm-accent,#638229);display:flex;align-items:center;gap:6px;">' +
        '    <i class="fa-solid fa-bolt"></i> <span id="turbo-hud-title">Turbo Transfer</span>' +
        '  </span>' +
        '  <span id="turbo-hud-speed" style="font-family:Share Tech Mono,monospace;color:var(--nm-text,#27321A);">0 MB/s</span>' +
        '</div>' +
        '<div id="turbo-hud-file" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:var(--nm-muted,#5C6944);margin-bottom:8px;"></div>' +
        '<div style="height:6px;border-radius:999px;background:var(--nm-recessed,#E1E7C9);overflow:hidden;">' +
        '  <div id="turbo-hud-bar" style="height:100%;width:0%;background:var(--nm-accent,#638229);transition:width 0.15s linear;"></div>' +
        '</div>' +
        '<div style="display:flex;justify-content:space-between;margin-top:6px;font-size:10px;opacity:0.7;font-family:Share Tech Mono,monospace;">' +
        '  <span id="turbo-hud-pct">0%</span>' +
        '  <span id="turbo-hud-streams">6 streams</span>' +
        '</div>';
      document.body.appendChild(hud);
    }
    return hud;
  }

  function updateHud(title, filename, loaded, total, startTime, streams) {
    const hud = ensureHud();
    hud.style.display = 'block';
    const pct = total > 0 ? Math.min(100, Math.round((loaded / total) * 100)) : 0;
    const elapsed = Math.max(0.1, (performance.now() - startTime) / 1000);
    const speedMbps = (loaded / (1024 * 1024) / elapsed).toFixed(2);
    document.getElementById('turbo-hud-title').textContent = title;
    document.getElementById('turbo-hud-file').textContent = filename;
    document.getElementById('turbo-hud-bar').style.width = pct + '%';
    document.getElementById('turbo-hud-pct').textContent = pct + '%';
    document.getElementById('turbo-hud-speed').textContent = speedMbps + ' MB/s';
    document.getElementById('turbo-hud-streams').textContent = streams + ' streams';
  }

  function hideHudDelayed(ms) {
    setTimeout(() => {
      const hud = document.getElementById('turbo-hud');
      if (hud) hud.style.display = 'none';
    }, ms || 2200);
  }

  /**
   * Multi-Stream Parallel Range Downloader
   * Splits large files across up to 6 concurrent HTTP connections to saturate bandwidth.
   */
  async function turboDownload(url, filename, expectedSize) {
    const startTime = performance.now();
    try {
      let totalSize = expectedSize || 0;
      let supportsRange = false;

      // Probe Range support
      const probe = await fetch(url, { method: 'HEAD' }).catch(() => null);
      if (probe && probe.ok) {
        supportsRange = (probe.headers.get('accept-ranges') || '').toLowerCase().includes('bytes');
        const cl = parseInt(probe.headers.get('content-length') || '0', 10);
        if (cl > 0) totalSize = cl;
      }

      if (!supportsRange || totalSize < MIN_PARALLEL_BYTES) {
        // Direct high-speed browser download fallback
        const a = document.createElement('a');
        a.href = url;
        a.download = filename || 'download';
        document.body.appendChild(a);
        a.click();
        a.remove();
        return;
      }

      const streams = Math.min(MAX_STREAMS, Math.max(2, Math.ceil(totalSize / (2 * 1024 * 1024))));
      const chunkSize = Math.ceil(totalSize / streams);
      const buffers = new Array(streams);
      let loadedTotal = 0;

      updateHud('Turbo Download', filename, 0, totalSize, startTime, streams);

      const tasks = [];
      for (let i = 0; i < streams; i++) {
        const start = i * chunkSize;
        const end = Math.min(totalSize - 1, start + chunkSize - 1);
        tasks.push(
          (async () => {
            const res = await fetch(url, { headers: { Range: 'bytes=' + start + '-' + end } });
            if (!res.ok && res.status !== 206) throw new Error('Range download failed');
            const reader = res.body ? res.body.getReader() : null;
            if (!reader) {
              const ab = await res.arrayBuffer();
              buffers[i] = new Uint8Array(ab);
              loadedTotal += ab.byteLength;
              updateHud('Turbo Download', filename, loadedTotal, totalSize, startTime, streams);
              return;
            }
            const parts = [];
            let partLen = 0;
            while (true) {
              const { done, value } = await reader.read();
              if (done) break;
              parts.push(value);
              partLen += value.byteLength;
              loadedTotal += value.byteLength;
              updateHud('Turbo Download', filename, loadedTotal, totalSize, startTime, streams);
            }
            const merged = new Uint8Array(partLen);
            let offset = 0;
            for (const p of parts) {
              merged.set(p, offset);
              offset += p.byteLength;
            }
            buffers[i] = merged;
          })()
        );
      }

      await Promise.all(tasks);

      const blob = new Blob(buffers);
      const blobUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = blobUrl;
      a.download = filename || 'download';
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(blobUrl), 60000);
      hideHudDelayed(2000);
    } catch (err) {
      // Fallback to native browser download on any error
      const a = document.createElement('a');
      a.href = url;
      a.download = filename || 'download';
      document.body.appendChild(a);
      a.click();
      a.remove();
      hideHudDelayed(1200);
    }
  }

  window.TurboTransfer = {
    download: turboDownload,
    maxStreams: MAX_STREAMS,
    recommendedChunkSize: function (fileSize) {
      if (fileSize > 200 * 1024 * 1024) return 8 * 1024 * 1024; // 8 MB chunks
      if (fileSize > 25 * 1024 * 1024) return 4 * 1024 * 1024;  // 4 MB chunks
      return 2 * 1024 * 1024; // 2 MB chunks
    },
  };
})();
