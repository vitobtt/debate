//copia model-viewer y el decodificador draco de node_modules a public/vendor (sin depender de un cdn)
const fs = require('fs');

const destinos = {
  'public/vendor/model-viewer': {
    'model-viewer.min.js': 'node_modules/@google/model-viewer/dist/model-viewer.min.js',
    'LICENSE': 'node_modules/@google/model-viewer/LICENSE'
  },
  'public/vendor/draco': {
    'draco_decoder.js': 'node_modules/three/examples/jsm/libs/draco/gltf/draco_decoder.js',
    'draco_decoder.wasm': 'node_modules/three/examples/jsm/libs/draco/gltf/draco_decoder.wasm',
    'draco_wasm_wrapper.js': 'node_modules/three/examples/jsm/libs/draco/gltf/draco_wasm_wrapper.js',
    'LICENSE-three': 'node_modules/three/LICENSE'
  }
};

for (const [carpeta, archivos] of Object.entries(destinos)) {
  fs.rmSync(carpeta, { recursive: true, force: true });
  fs.mkdirSync(carpeta, { recursive: true });
  for (const [nombre, origen] of Object.entries(archivos)) fs.copyFileSync(origen, carpeta + '/' + nombre);
}
console.log('model-viewer y draco copiados en public/vendor');
