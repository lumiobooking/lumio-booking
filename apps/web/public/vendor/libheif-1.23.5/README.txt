libheif 1.23.5, the WebAssembly build published as libheif-js 1.23.5 on npm.
libheif.js and libheif.wasm are unmodified copies of package/libheif-wasm.
Licence: LGPL-3.0 (LICENSE.txt). Source: https://github.com/strukturag/libheif
and https://github.com/catdad-experiments/libheif-js
Used only by worker.js here (Lumio): opens iPhone HEIC photos in browsers that
cannot. Fetched the first time somebody picks such a photo, never before.
To update: replace the two files, rename the folder, change DIR in src/lib/heic.ts.
