/* LanderPi 시뮬레이터의 계산 부분을 부르는 함수 모음 (2026-12-30). 화면(3D)과 관계없음. window 를 건드리지 않음.
 *   import { startSim } from './landersim.js';
 *   const sim = startSim({ onProgress: (글, 비율) => {} });
 *   await sim.ready;
 *   await sim.command({ type: 'drive', robot: 1, vx: 0.1, vy: 0, w: 0 });
 *   const st = await sim.getState();
 *   sim.stop();
 * 자세한 것과 JSON 예시는 docs/landersim.md
 */
const here = f => new URL(f, import.meta.url).href;

export function startSim({
  workerUrl = here('simworker.js'), yoloWorkerUrl = here('yoloworker.js'),   // simworker.js 옆에 bundle.json 이 있어야 함
  saved = null,                                                             // 지난번 배치 {layout, real} (없으면 기본)
  onProgress = () => {}, onSpeed = () => {}, onError = () => {},
} = {}) {
  let n = 0, yolo = null, dead = null;
  const wait = new Map(), yoloIds = new Set(), subs = new Set();
  const w = new Worker(workerUrl);
  let ok, bad;
  const ready = new Promise((a, b) => { ok = a; bad = b; });
  ready.catch(() => {});

  const end = err => {                                      // 멈추거나 켜지 못했을 때: 기다리던 것을 모두 끝냄
    if (dead) return;
    dead = err;
    w.terminate(); yolo?.terminate(); yolo = null;
    for (const f of subs) clearTimeout(f.timer);
    subs.clear();
    for (const { rej } of wait.values()) rej(err);
    wait.clear(); bad(err);
  };
  const fail = text => { if (dead) return; const e = new Error(text); end(e); onError(e); };

  const askYolo = q => {                                    // YOLO 는 처음 물을 때 켬
    if (!yolo) {
      yolo = new Worker(yoloWorkerUrl);
      yolo.onmessage = ({ data }) => { yoloIds.delete(data.id); w.postMessage({ yolo: data }, data.data ? [data.data.buffer] : []); };
      yolo.onerror = e => {
        e.preventDefault?.();
        for (const id of yoloIds) w.postMessage({ yolo: { id, error: 'YOLO 일꾼을 켜지 못했습니다 ' + (e.message || '(인터넷 연결 확인)') } });
        yoloIds.clear(); yolo = null;
      };
    }
    yoloIds.add(q.id); yolo.postMessage(q, [q.data.buffer]);
  };

  w.onerror = e => fail(e.message || '일꾼 오류');
  w.onmessage = ({ data: m }) => {
    if (m.yolo) askYolo(m.yolo);
    else if (m.id) { const q = wait.get(m.id); wait.delete(m.id); if (q) m.err ? q.rej(new Error(m.err)) : q.res(m.r); }
    else if (m.fail) fail(m.fail);
    else if (m.load !== undefined) { onProgress(m.load, m.f); if (m.f >= 1) ok(); }
    else if (m.speed !== undefined) onSpeed({ percent: m.speed, target: m.rate });
  };
  w.postMessage({ start: 1, saved: saved && JSON.stringify(saved) });

  const ask = (path, body) => new Promise((res, rej) => {
    if (dead) return rej(dead);
    const id = ++n; wait.set(id, { res, rej }); w.postMessage({ id, path, body: body && JSON.stringify(body) });
  });
  const json = async (path, body) => JSON.parse(await ask(path, body));

  const getState = (mapVersion = -1) => json('/state?mv=' + mapVersion);
  return {
    ready,                                                  // 다 켜지면 끝나는 약속
    command: cmd => json('/cmd', cmd),                      // 명령 하나 → {ok, text, ...}
    getState,                                               // 지금 상태. 가진 맵 번호를 주면 맵이 그대로일 때 맵을 빼고 줌
    getScene: () => json('/scene'),                         // 안 바뀌는 것(작업장, 벽, 색 상자, 공용 구역)
    getCamera: async (robot = 1) => { const b = await ask('/cam.jpg?r=' + robot); return b ? new Blob([b], { type: 'image/jpeg' }) : null; },
    shell: msg => json('/shell', msg),                      // 터미널 흉내
    onState(fn, ms = 100) {                                 // ms 마다 상태를 받음. 돌려준 함수를 부르면 그만 받음
      const s = { timer: 0 }; let ver = -1;
      const tick = async () => {
        try { const st = await getState(ver); if (!subs.has(s)) return; if (st.map) ver = st.map_ver; fn(st); } catch (e) { if (dead) return; console.error(e); }
        if (subs.has(s)) s.timer = setTimeout(tick, ms);
      };
      subs.add(s); tick();
      return () => { clearTimeout(s.timer); subs.delete(s); };
    },
    stop: () => end(new Error('시뮬레이터를 멈췄습니다')),       // 완전히 끔. 다시 쓰려면 startSim 을 새로 부름
  };
}
