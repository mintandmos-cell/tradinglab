/* Worker of the system chart (web/port.js `SysRun`): runs web/sysrun.py with Pyodide, so any of the tested systems can be drawn with
   its own indicators and backtest trades without preparing 100,000 files. Private strategy code arrives from the page (read
   with the user's own token) and lives only in this worker's memory. */
const CDN = "https://cdn.jsdelivr.net/pyodide/v314.0.8/full/";
let py = null, run = null;
const put = (path, text) => {
  let d = "";
  for (const p of path.split("/").slice(1, -1)) { d += "/" + p; if (!py.FS.analyzePath(d).exists) py.FS.mkdir(d); }
  py.FS.writeFile(path, text);
};
async function boot(src) {
  const { loadPyodide } = await import(CDN + "pyodide.mjs");
  py = await loadPyodide({ indexURL: CDN });
  await py.loadPackage(["numpy", "pandas", "tzdata"], { messageCallback: () => {} });
  put("/w/sysrun.py", src);
  py.runPython("import sys; sys.path.insert(0, '/w'); import warnings; warnings.simplefilter('ignore'); import sysrun");
  run = py.runPython("sysrun.run");
}
let ready = null;
self.onmessage = async ({ data: m }) => {
  try {
    if (m.boot) { ready = boot(m.boot); await ready; }
    else {
      await ready;
      if (m.files) for (const [p, t] of Object.entries(m.files)) put(p, t);
      if (m.q) { self.postMessage({ id: m.id, out: run(m.q) }); return; }
    }
    self.postMessage({ id: m.id, out: true });
  } catch (e) { self.postMessage({ id: m.id, err: String((e && e.message) || e).trim().split("\n").slice(-1)[0] }); }
};
