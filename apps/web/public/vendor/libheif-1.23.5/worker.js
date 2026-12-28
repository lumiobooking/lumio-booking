/* rt730: one HEIC photo in, its pixels out. Runs beside the page, so the page never freezes. */
importScripts('libheif.js');
var ready = fetch('libheif.wasm').then(function (r) { if (!r.ok) throw new Error('wasm ' + r.status); return r.arrayBuffer(); }).then(function (bin) {
  return new Promise(function (resolve) { var m = libheif({ wasmBinary: bin, onRuntimeInitialized: function () { setTimeout(function () { resolve(m); }, 0); } }); });
});
onmessage = function (e) {
  var id = e.data.id;
  ready.then(function (h) {
    var all = new h.HeifDecoder().decode(new Uint8Array(e.data.bytes));
    if (!all || !all.length) throw new Error('no picture');
    var pic = all[0]; for (var i = 0; i < all.length; i++) if (all[i].is_primary && all[i].is_primary()) pic = all[i];
    var w = pic.get_width(), ht = pic.get_height();
    if (!(w > 0 && ht > 0) || w * ht > 120e6) throw new Error('size');
    var out = { data: new Uint8ClampedArray(w * ht * 4), width: w, height: ht };
    return new Promise(function (res, rej) { pic.display(out, function (d) { if (d) res(out); else rej(new Error('decode')); }); }).then(function () {
      all.forEach(function (p) { if (p.free) p.free(); });
      postMessage({ id: id, width: w, height: ht, pixels: out.data.buffer }, [out.data.buffer]);
    });
  }).catch(function (err) { postMessage({ id: id, error: String((err && err.message) || err) }); });
};
