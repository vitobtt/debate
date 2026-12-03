//genera models/charger_solo.glb: solo el coche, sin carretera, muro ni decorado instanciado
//el original no se toca. uso: node scripts/solo-coche.mjs [--medir]
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { prune, dedup, draco } from '@gltf-transform/functions';
import draco3d from 'draco3dgltf';

const ORIGEN = 'public/models/dodge_charger_1970_ultra (1).glb';
const DESTINO = 'public/models/charger_solo.glb';
const COCHE = ['carroceria', 'aluminio', 'cristales', 'faro', 'pilotos'];

const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({
    'draco3d.decoder': await draco3d.createDecoderModule(),
    'draco3d.encoder': await draco3d.createEncoderModule()
  });
const doc = await io.read(ORIGEN);
const escena = doc.getRoot().getDefaultScene() || doc.getRoot().listScenes()[0];

//puntos del coche en coordenadas de mundo
function puntos(nodo) {
  const m = nodo.getWorldMatrix();
  const lista = [];
  for (const prim of nodo.getMesh().listPrimitives()) {
    const pos = prim.getAttribute('POSITION');
    const v = [0, 0, 0];
    for (let i = 0; i < pos.getCount(); i++) {
      pos.getElement(i, v);
      lista.push([
        m[0] * v[0] + m[4] * v[1] + m[8] * v[2] + m[12],
        m[1] * v[0] + m[5] * v[1] + m[9] * v[2] + m[13],
        m[2] * v[0] + m[6] * v[1] + m[10] * v[2] + m[14]
      ]);
    }
  }
  return lista;
}

const nodos = doc.getRoot().listNodes();
const coche = nodos.filter((n) => COCHE.includes(n.getName()));
const todos = coche.flatMap(puntos);
//sin spread: son demasiados puntos para Math.min(...)
const minimo = (lista) => lista.reduce((a, b) => (b < a ? b : a), Infinity);
const maximo = (lista) => lista.reduce((a, b) => (b > a ? b : a), -Infinity);
const min = [0, 1, 2].map((k) => minimo(todos.map((p) => p[k])));
const max = [0, 1, 2].map((k) => maximo(todos.map((p) => p[k])));
console.log('caja del coche min', min.map((x) => x.toFixed(2)), 'max', max.map((x) => x.toFixed(2)));

//inclinacion de la carroceria: eje principal en el plano (eje largo horizontal, y)
const largo = (max[0] - min[0]) > (max[2] - min[2]) ? 0 : 2;
const carro = puntos(coche.find((n) => n.getName() === 'carroceria'));
const mx = carro.reduce((s, p) => s + p[largo], 0) / carro.length;
const my = carro.reduce((s, p) => s + p[1], 0) / carro.length;
let sxx = 0, sxy = 0, syy = 0;
for (const p of carro) { const a = p[largo] - mx, b = p[1] - my; sxx += a * a; sxy += a * b; syy += b * b; }
const pendiente = 0.5 * Math.atan2(2 * sxy, sxx - syy) * 180 / Math.PI;
console.log('eje largo', largo === 0 ? 'x' : 'z', 'inclinacion carroceria', pendiente.toFixed(1), 'grados');
//la parte mas baja de cada extremo: ruedas
const tercio = (max[largo] - min[largo]) / 4;
const bajo = (lado) => minimo(todos.filter((p) => lado ? p[largo] > max[largo] - tercio : p[largo] < min[largo] + tercio).map((p) => p[1]));
console.log('altura minima extremo bajo-eje', bajo(false).toFixed(2), 'extremo alto-eje', bajo(true).toFixed(2));

//punto de apoyo: el mas bajo del coche (rueda trasera)
const apoyo = todos.reduce((a, b) => (b[1] < a[1] ? b : a));
console.log('punto de apoyo', apoyo.map((x) => x.toFixed(2)));

if (process.argv.includes('--medir')) process.exit(0);

//fuera todo lo que no es coche; luego se limpian mallas, materiales y texturas huerfanas
for (const n of nodos) if (!COCHE.includes(n.getName())) n.dispose();
for (const ext of doc.getRoot().listExtensionsUsed()) {
  if (ext.extensionName === 'EXT_mesh_gpu_instancing') ext.dispose();
}
await doc.transform(prune(), dedup(), draco());
await io.write(DESTINO, doc);
console.log('escrito', DESTINO);
