import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { JSDOM, VirtualConsole } from "jsdom";

const html = await readFile(
  new URL("../dist/index.html", import.meta.url),
  "utf8",
);
function configureMapWindow(w) {
  Object.assign(w, {
    structuredClone,
    ResizeObserver: class {
      observe() {}
      disconnect() {}
    },
    scrollTo: () => {},
    TextEncoder,
    TextDecoder,
    Response,
    Request,
    Headers,
    fetch,
    WebSocket,
  });
  Object.defineProperty(w.HTMLElement.prototype, "clientWidth", { get: () => 600 });
  Object.defineProperty(w.HTMLElement.prototype, "clientHeight", { get: () => 360 });
}
for (const url of ["file:///itda.html", "http://localhost/"]) {
  const errors = [];
  const vc = new VirtualConsole();
  vc.on("jsdomError", (error) => errors.push(error.message));
  const dom = new JSDOM(html, {
    url,
    runScripts: "dangerously",
    pretendToBeVisual: true,
    virtualConsole: vc,
    beforeParse: configureMapWindow,
  });
  try {
    const doc = dom.window.document;
    for (let i = 0; i < 100 && !doc.querySelector(".leaflet-image-layer"); i++)
      await new Promise((r) => setTimeout(r, 30));
    const map = doc.querySelector(".itda-map");
    assert.match(
      map.querySelector(".leaflet-image-layer").src,
      /^data:image\/svg\+xml/,
    );
    assert.equal(map.querySelectorAll(".itda-map-pin").length, 6);
    const tile = map.querySelector(".leaflet-tile");
    if (url.startsWith("file:")) assert.equal(tile, null);
    else {
      assert.match(
        tile.src,
        /^https:\/\/tile\.openstreetmap\.org\/\d+\/\d+\/\d+\.png$/,
      );
      tile.dispatchEvent(new dom.window.Event("error"));
      assert.equal(map.querySelectorAll(".leaflet-tile").length, 0);
      assert.ok(map.querySelector(".leaflet-image-layer"));
    }
    assert.equal(
      map.querySelector(".itda-map-source a").href,
      "https://www.openstreetmap.org/copyright",
    );
    assert.deepEqual(errors, []);
  } finally {
    dom.window.close();
  }
}
console.log(
  "PASS: geographic snapshot and pins for local files; HTTPS tiles, attribution and tile failure fallback on HTTP.",
);

let naverAttempts = 0;
const naverFailureHtml = html.replace(/window\.ITDA_CONFIG=[^<]+/, 'window.ITDA_CONFIG={"naverKey":"fixture"}');
const naverFailure = new JSDOM(naverFailureHtml, {
  url: "http://localhost/",
  runScripts: "dangerously",
  pretendToBeVisual: true,
  beforeParse(w) {
    configureMapWindow(w);
    w.localStorage.setItem("itda.lang", "ko");
    const append = w.HTMLElement.prototype.append;
    w.HTMLElement.prototype.append = function (...nodes) {
      append.apply(this, nodes);
      for (const node of nodes) {
        if (node instanceof w.HTMLScriptElement && node.src.includes("oapi.map.naver.com")) {
          naverAttempts++;
          queueMicrotask(() => node.dispatchEvent(new w.Event("error")));
        }
      }
    };
  },
});
try {
  const doc = naverFailure.window.document;
  for (let i = 0; i < 100 && !doc.querySelector(".toast"); i++)
    await new Promise((r) => setTimeout(r, 30));
  const message = "지도 정보를 불러오는 데 실패했습니다.";
  assert.equal(naverAttempts, 3);
  assert.ok(doc.querySelector(".itda-map-status").textContent.includes(message));
  assert.ok(doc.querySelector(".toast").textContent.includes(message));
  doc.querySelector(".itda-map-status button").click();
  for (let i = 0; i < 100 && !doc.querySelector(".leaflet-image-layer"); i++)
    await new Promise((r) => setTimeout(r, 30));
  assert.ok(doc.querySelector(".leaflet-image-layer"));
} finally {
  naverFailure.window.close();
}
console.log("PASS: NAVER load retries, error notification and map fallback.");
