/* 시뮬레이터를 이 PC 에서 돌리는 일꾼 (2026-12-07). 파이썬(Pyodide)을 받아 서버와 같은 시뮬 코드를 돌림 */
const PY = 'https://cdn.jsdelivr.net/pyodide/v0.29.3/full/';
const say = (t, f) => postMessage({ load: t, f });
self.spawnLater = f => { setTimeout(() => f.callPromising().catch(e => console.error(e)), 0); };
self.speed = (pct, ms, rate) => postMessage({ speed: pct, ms, rate });
let yn = 0; const yp = new Map();      /* YOLO 일꾼은 화면(live.html)이 만들어 이어 줌 — 여기서 만들면 안 켜지는 브라우저가 있음 */
self.yoloAsk = (mode, data) => new Promise(res => { const id = ++yn; yp.set(id, res); postMessage({ yolo: { id, mode, data } }, [data.buffer]); });
let ready;
async function start(saved) {
  say('파이썬 받는 중', 0.05); importScripts(PY + 'pyodide.js');
  const py = await loadPyodide({ indexURL: PY });
  say('계산 도구(numpy·OpenCV) 받는 중', 0.25); await py.loadPackage(['numpy', 'opencv-python', 'pyyaml'], { messageCallback: () => {} });
  say('시뮬레이터 코드 받는 중', 0.7);
  const B = await (await fetch('bundle.json', { cache: 'no-store' })).json();
  for (const [p, b64] of Object.entries(B.files)) { const full = '/w/' + p; py.FS.mkdirTree(full.slice(0, full.lastIndexOf('/'))); py.FS.writeFile(full, Uint8Array.from(atob(b64), c => c.charCodeAt(0))); }
  py.runPython(`import os; os.environ.update(${JSON.stringify(B.env)})`);
  say('작업장 만드는 중', 0.85);
  py.runPython(py.FS.readFile('/w/sim/web/boot.py', { encoding: 'utf8' }), { filename: 'boot.py' });
  await py.globals.get('init').callPromising('/w/sim', saved || '');
  self.spawnLater(py.globals.get('loop'));
  const h = py.globals.get('handle');
  say('', 1);
  return (p, b) => h.callPromising(p, b);
}
onmessage = async e => { const m = e.data;
  if (m.yolo) { yp.get(m.yolo.id)?.(m.yolo); yp.delete(m.yolo.id); return; }
  if (m.start) { ready = start(m.saved); ready.catch(x => postMessage({ fail: String(x.message || x).slice(-600) })); return; }
  try { const r = await (await ready)(m.path, m.body ?? ''); postMessage({ id: m.id, r: r === undefined ? null : r }); } catch (x) { postMessage({ id: m.id, err: String(x) }); } };
