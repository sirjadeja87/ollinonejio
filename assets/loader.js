// loader.js — decodes the worker URL (obfuscated: reversed base64) and exposes
// it to app.js via window.MSDJIOTV_CONFIG. index.html stays URL-free.
//
// To regenerate after `wrangler deploy`:
//   python3 -c "import base64;print(base64.b64encode(b'https://YOUR.workers.dev').decode()[::-1])"
// and paste the output below as _W.

(function () {
  'use strict';
  var _W = '=YXZk5ycyV2ay92du4USB10TEJUVT1iUV9UWuYHdt8WaqR2ct9yL6MHc0RHa';

  function _decode(s) {
    try { return atob(s.split('').reverse().join('')); }
    catch (e) { return ''; }
  }

  window.MSDJIOTV_CONFIG = {
    playlistUrl: _decode(_W),
    // Optional: fire-and-forget playback tracking endpoint.
    // Leave '' to disable tracking entirely.
    trackUrl: ''
  };
})();
