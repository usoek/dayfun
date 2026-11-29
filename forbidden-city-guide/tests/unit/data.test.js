import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { buildSw } from "../../tools/build-sw.mjs";

const root = new URL("../../", import.meta.url);
const read = (p) => JSON.parse(readFileSync(new URL(p, root), "utf8"));
const { zones, spots } = read("data/spots.json");
const { routes } = read("data/routes.json");
const map = read("data/map.json");
const site = read("data/site.json");
const byId = new Map(spots.map((s) => [s.id, s]));
// 景点坐标必须落在站点范围（外扩约 300 米）之内
const BBOX = { s: site.bounds[0][0] - 0.003, w: site.bounds[0][1] - 0.003, n: site.bounds[1][0] + 0.003, e: site.bounds[1][1] + 0.003 };
const OK_LICENSE = /^(CC BY(-SA)? [0-9.]+|CC0|Public domain|PD)/i;

test("景点：id 唯一、字段齐全、位置在园区范围内", () => {
  assert.ok(spots.length >= 20);
  assert.equal(byId.size, spots.length);
  for (const s of spots) {
    assert.ok(zones[s.zone], `${s.id} 的分区无效`);
    assert.ok(s.name && s.emoji && s.summary, s.id);
    assert.ok(s.narration.length >= 80 && s.narration.length <= 700, `${s.id} 讲解词长度 ${s.narration.length}`);
    assert.ok(s.radius >= 25 && s.radius <= 150, `${s.id} 半径 ${s.radius}`);
    assert.ok(s.at.length >= 1);
    for (const [lat, lon] of s.at) {
      assert.ok(lat > BBOX.s && lat < BBOX.n && lon > BBOX.w && lon < BBOX.e, `${s.id} 坐标越界`);
    }
    for (const f of s.facts) assert.equal(f.length, 2, `${s.id} facts 格式`);
  }
  assert.ok(spots.filter((s) => s.zone === "gate").length >= 3);
});

test("讲解词不含乱码和占位符", () => {
  for (const s of spots) {
    assert.doesNotMatch(s.narration, /TODO|待补|\?\?|�/, s.id);
  }
});

test("照片：文件存在、有署名、许可证是允许的类型；经典景点大多有图", () => {
  let withImg = 0;
  for (const s of spots) {
    if (!s.img) continue;
    withImg++;
    assert.ok(existsSync(new URL(s.img, root)), `${s.id} 大图缺失`);
    assert.ok(existsSync(new URL(s.thumb, root)), `${s.id} 缩略图缺失`);
    assert.ok(s.credit?.page?.startsWith("https://commons.wikimedia.org/"), `${s.id} 缺少原图页面`);
    assert.match(s.credit.license, OK_LICENSE, `${s.id} 许可证 ${s.credit.license}`);
    assert.ok(s.credit.artist, `${s.id} 缺少作者`);
  }
  assert.ok(withImg >= 18, `只有 ${withImg} 个景点有照片`);
  const classic = spots.filter((s) => s.classic);
  const classicWith = classic.filter((s) => s.img).length;
  assert.ok(classicWith / classic.length >= 0.75, `经典景点有图 ${classicWith}/${classic.length}`);
  // img/spots 里没有多余文件
  const used = new Set(spots.flatMap((s) => (s.img ? [s.img.split("/").pop(), s.thumb.split("/").pop()] : [])));
  for (const f of readdirSync(new URL("img/spots/", root))) assert.ok(used.has(f), `多余图片 ${f}`);
});

test("线路：景点都存在，段数、路径、距离合理", () => {
  const entrances = new Set(routes.map((r) => r.entrance));
  for (const e of site.entrances) assert.ok(entrances.has(e.name), `缺少 ${e.name} 的线路`);
  for (const r of routes) {
    assert.ok(r.stops.length >= 3, r.id);
    for (const id of r.stops) assert.ok(byId.has(id), `${r.id} 引用了不存在的景点 ${id}`);
    assert.equal(r.stops[0], r.from, `${r.id} 应从入口出发`);
    assert.equal(byId.get(r.from).zone, "gate", `${r.id} 起点不是门`);
    assert.equal(new Set(r.stops).size, r.stops.length, `${r.id} 有重复景点`);
    assert.equal(r.legs.length, r.stops.length - 1);
    assert.equal(r.path.length, r.legs.length);
    r.legs.forEach((l, i) => {
      assert.equal(l.from, r.stops[i]);
      assert.equal(l.to, r.stops[i + 1]);
      assert.ok(l.m > 0 && l.m < 3000, `${r.id} 第 ${i + 1} 段 ${l.m} 米`);
    });
    for (const p of r.path) assert.ok(p.pts.length >= 2);
    assert.ok(r.walkKm > 0.3 && r.walkKm < 12, `${r.id} 步行 ${r.walkKm} 公里`);
  }
});

test("地图数据：边界闭合合理，图层都有内容", () => {
  assert.ok(map.boundary.length >= 10);
  for (const k of ["water", "green", "buildings", "paths", "roads", "bridges"]) assert.ok(map[k].length > 0, k);
  assert.ok(JSON.stringify(map).length < 500_000);
});

test("Service Worker：预缓存覆盖所有页面用到的文件，版本与内容同步", async () => {
  const { list, sw } = await buildSw({ write: false });
  const onDisk = readFileSync(new URL("sw.js", root), "utf8");
  assert.equal(onDisk, sw, "sw.js 已过期，请运行 npm run build");
  for (const f of list) if (f !== "./") assert.ok(existsSync(new URL(f, root)), `预缓存了不存在的文件 ${f}`);
  const set = new Set(list);
  for (const f of ["index.html", "manifest.webmanifest", "css/app.css", "vendor/leaflet/leaflet.js", "data/map.json", "data/spots.json", "data/routes.json", "data/site.json", "icons/icon-192.png", "icons/icon-512.png"]) {
    assert.ok(set.has(f), `预缓存缺少 ${f}`);
  }
  for (const f of readdirSync(new URL("js/", root))) assert.ok(set.has(`js/${f}`), `预缓存缺少 js/${f}`);
  for (const s of spots) if (s.img) assert.ok(set.has(s.img) && set.has(s.thumb));
  const size = list.reduce((n, f) => (f === "./" ? n : n + readFileSync(new URL(f, root)).length), 0);
  assert.ok(size < 8_000_000, `预缓存 ${(size / 1e6).toFixed(1)} MB 太大`);
});

test("站点配置：入口是存在的门，每个入口都有线路，地图参数合理", () => {
  assert.ok(site.id && site.name && site.title);
  assert.match(site.id, /^[a-z-]+$/, "id 会用在缓存名和存储键里");
  for (const k of ["enter", "inside", "outside"]) assert.ok(site.words[k], `words.${k}`);
  assert.ok(site.entrances.length >= 2);
  for (const e of site.entrances) {
    const s = byId.get(e.spot);
    assert.ok(s, `入口 ${e.name} 引用了不存在的景点 ${e.spot}`);
    assert.equal(s.zone, "gate");
    assert.ok(routes.some((r) => r.entrance === e.name), `入口 ${e.name} 没有线路`);
  }
  for (const r of routes) assert.ok(site.entrances.some((e) => e.name === r.entrance), `${r.id} 的入口不在站点配置里`);
  const [[s0, w0], [n0, e0]] = site.bounds;
  assert.ok(s0 < n0 && w0 < e0);
  assert.ok(site.labelZooms[0] < site.labelZooms[1]);
  for (const a of site.areaLabels) assert.ok(a.at[0] > s0 - 0.01 && a.at[0] < n0 + 0.01, a.t);
});

test("故宫规则：午门是唯一入口，其余门只出不进，线路自南向北并从对应出口离开", () => {
  const gates = spots.filter((s) => s.zone === "gate");
  assert.deepEqual(gates.filter((s) => !s.exitOnly).map((s) => s.id), ["wu-men"]);
  assert.deepEqual(gates.filter((s) => s.exitOnly).map((s) => s.id).sort(), ["donghua-men", "shenwu-men", "xihua-men"]);
  const exitOf = { "神武门出": "shenwu-men", "东华门出": "donghua-men" };
  for (const r of routes) {
    assert.equal(r.stops[0], "wu-men", `${r.id} 必须从午门入`);
    assert.equal(r.stops.at(-1), exitOf[r.entrance], `${r.id} 应从 ${r.entrance} 离开`);
    assert.ok(!r.stops.includes("xihua-men"), `${r.id} 不能经过游客不能通行的西华门`);
    assert.ok(r.stops.slice(1, -1).every((id) => !byId.get(id).exitOnly), `${r.id} 中途不应经过出口门`);
    assert.equal(r.source, "app", `${r.id} 不是官方线路，不要标成官方`);
  }
  // 单向参观：从午门往北，线路上景点的纬度总体上在上升（最后到东华门的线路除外）
  for (const r of routes.filter((x) => x.entrance === "神武门出")) {
    const lats = r.stops.slice(0, -1).map((id) => byId.get(id).at[0][0]);
    const down = lats.filter((v, i) => i && v < lats[i - 1] - 0.0004).length; // 西六宫、东六宫是两列三排的院落，逐宫参观要南北蛇形折返几次，其余景点仍应一路向北
    assert.ok(down <= 4, `${r.id} 往回走了 ${down} 次`);
  }
  // 开放时间等关键信息要写明“以官方公告为准”
  assert.match(byId.get("wu-men").tip, /以官方公告为准/);
  assert.match(byId.get("wu-men").tip, /周一闭馆/);
});

test("manifest：图标文件存在，类型正确，全屏显示", () => {
  const m = read("manifest.webmanifest");
  assert.equal(m.display, "fullscreen");
  assert.deepEqual(m.display_override, ["fullscreen", "standalone"]); // 不支持全屏的平台退回独立窗口
  const html = readFileSync(new URL("index.html", root), "utf8");
  assert.match(html, /apple-mobile-web-app-status-bar-style" content="black-translucent"/);
  assert.match(html, /viewport-fit=cover/);
  assert.match(html, new RegExp(`data-site="${site.id}"`));
  assert.ok(m.icons.some((i) => i.purpose === "maskable"));
  for (const i of m.icons) assert.ok(existsSync(new URL(i.src, root)), i.src);
});
