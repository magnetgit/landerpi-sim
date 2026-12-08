/* 카메라 화면 YOLO 를 이 PC 에서 (2026-12-07). 그래픽카드(WebGPU)를 쓸 수 있으면 쓰고, 아니면 CPU */
const ORT = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.20.1/dist/';
importScripts(ORT + 'ort.all.min.js');
ort.env.wasm.wasmPaths = ORT; ort.env.wasm.numThreads = self.crossOriginIsolated ? 4 : 1;
const S = {};
const load = m => S[m] ??= (async () => { const b = await (await fetch(`yolo_${m}.onnx`)).arrayBuffer();
  if (navigator.gpu) try { if (await navigator.gpu.requestAdapter()) return await ort.InferenceSession.create(b, { executionProviders: ['webgpu'] }); } catch (e) { console.warn('WebGPU 못 씀', e); }
  return ort.InferenceSession.create(b, { executionProviders: ['wasm'] }); })();
let chain = Promise.resolve();
onmessage = e => { const { id, mode, data } = e.data; chain = chain.then(async () => { try { const s = await load(mode);
  const o = await s.run({ [s.inputNames[0]]: new ort.Tensor('float32', data, [1, 3, 416, 640]) }); const r = o[s.outputNames[0]].data.slice(); postMessage({ id, data: r }, [r.buffer]);
} catch (x) { delete S[mode]; postMessage({ id, error: 'YOLO: ' + (x.message || x) }); } }); };
