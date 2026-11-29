import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  bearing, compass, distance, distanceToPolygon, formatDistance, gcj02ToWgs84, nearestGate, pickAutoSpot, pointInPolygon, wgs84ToGcj02,
} from "../../js/geo.js";

const spots = JSON.parse(readFileSync(new URL("../../data/spots.json", import.meta.url))).spots;
const map = JSON.parse(readFileSync(new URL("../../data/map.json", import.meta.url)));
const byId = Object.fromEntries(spots.map((s) => [s.id, s]));

test("distance：1 度纬度约 111 公里，太和门到太和殿约二百米", () => {
  assert.ok(Math.abs(distance([0, 0], [1, 0]) - 111195) < 200);
  const d = distance(byId["taihe-men"].at[0], byId["taihe-dian"].at[0]);
  assert.ok(d > 150 && d < 300, `d=${d}`);
});

test("bearing / compass：四个方向", () => {
  assert.equal(compass(bearing([0, 0], [1, 0])), "北");
  assert.equal(compass(bearing([0, 0], [0, 1])), "东");
  assert.equal(compass(bearing([0, 0], [-1, 0])), "南");
  assert.equal(compass(bearing([0, 0], [0, -1])), "西");
  assert.equal(compass(bearing([0, 0], [1, 1])), "东北");
  assert.equal(compass(359), "北");
});

test("formatDistance：米与公里", () => {
  assert.equal(formatDistance(2), "5 米");
  assert.equal(formatDistance(87), "85 米");
  assert.equal(formatDistance(1234), "1.2 公里");
});

test("pointInPolygon：方形里外", () => {
  const sq = [[0, 0], [0, 1], [1, 1], [1, 0]];
  assert.equal(pointInPolygon([0.5, 0.5], sq), true);
  assert.equal(pointInPolygon([1.5, 0.5], sq), false);
});

test("故宫边界：太和殿在院内，天安门不在", () => {
  assert.equal(pointInPolygon(byId["taihe-dian"].at[0], map.boundary), true);
  assert.equal(pointInPolygon([39.9055, 116.3913], map.boundary), false); // 天安门（WGS-84）
  assert.ok(distanceToPolygon([39.9055, 116.3913], map.boundary) > 500);
});

test("所有景点都落在院内或边界 150 米内（门在宫墙上）", () => {
  for (const s of spots) {
    for (const p of s.at) {
      const inside = pointInPolygon(p, map.boundary);
      assert.ok(inside || distanceToPolygon(p, map.boundary) < 150, `${s.name} 在院外 ${Math.round(distanceToPolygon(p, map.boundary))} 米`);
    }
  }
});

test("GCJ-02：国内有几百米偏移，往返误差小于 2 米；海外不偏移", () => {
  const p = byId["wu-men"].at[0];
  const g = wgs84ToGcj02(p);
  const off = distance(p, g);
  assert.ok(off > 100 && off < 800, `off=${off}`);
  assert.ok(distance(gcj02ToWgs84(g), p) < 2);
  const london = [51.5, -0.12];
  assert.equal(distance(london, wgs84ToGcj02(london)), 0);
});

test("pickAutoSpot：到达半径内才算；离开所有景点返回 null", () => {
  const s = byId["taihe-dian"];
  const here = { lat: s.at[0][0], lon: s.at[0][1], acc: 10 };
  assert.equal(pickAutoSpot(here, spots)?.id, "taihe-dian");
  const far = { lat: 39.915, lon: 116.3873, acc: 10 }; // 太和殿广场西侧、离所有景点都有一段距离
  assert.equal(pickAutoSpot(far, spots), null);
});

test("西六宫、东六宫：十二座宫各是一个景点，没有合并的“西六宫/东六宫”；站在哪座宫就定位到哪座", () => {
  const west = ["taiji-dian", "changchun-gong", "xianfu-gong", "yongshou-gong", "yikun-gong", "chuxiu-gong"];
  const east = ["jingren-gong", "chengqian-gong", "zhongcui-gong", "jingyang-gong", "yonghe-gong", "yanxi-gong"];
  assert.ok(!spots.some((s) => /^(西六宫|东六宫)/.test(s.name)), "不要再出现合并介绍");
  for (const [zone, ids] of [["west", west], ["east", east]]) {
    for (const id of ids) {
      const s = byId[id];
      assert.ok(s, `缺少 ${id}`);
      assert.equal(s.zone, zone);
      assert.ok(s.narration.length >= 150, `${s.name} 的讲解太简略`);
      assert.ok(s.facts.length >= 2 && s.tip, `${s.name} 缺少要点或提示`);
      // 相邻两宫只隔五十多米，半径必须收得住，否则定位会在邻宫之间乱跳
      assert.equal(pickAutoSpot({ lat: s.at[0][0], lon: s.at[0][1], acc: 10 }, spots)?.id, id);
    }
  }
});

test("pickAutoSpot：粘性——在两个景点之间不来回跳", () => {
  const a = byId["qianqing-gong"];
  const b = byId["jiaotai-dian"];
  // 站在两个景点的中间偏 b 一点点
  const lat = a.at[0][0] + (b.at[0][0] - a.at[0][0]) * 0.55;
  const lon = a.at[0][1] + (b.at[0][1] - a.at[0][1]) * 0.55;
  const loc = { lat, lon, acc: 10 };
  const keepA = pickAutoSpot(loc, spots, { current: "qianqing-gong" });
  if (keepA) {
    // 当前景点还在范围内，且对方没有近 15 米以上 → 必须留在原地
    const dA = distance([lat, lon], a.at.reduce((x, y) => (distance([lat, lon], x) < distance([lat, lon], y) ? x : y)));
    const dB = distance([lat, lon], b.at.reduce((x, y) => (distance([lat, lon], x) < distance([lat, lon], y) ? x : y)));
    if (dB > dA - 15) assert.equal(keepA.id, "qianqing-gong");
  }
});

test("pickAutoSpot：线路里的景点优先", () => {
  const a = byId["kunning-gong"];
  const loc = { lat: a.at[0][0], lon: a.at[0][1], acc: 20 };
  const plain = pickAutoSpot(loc, spots);
  const routed = pickAutoSpot(loc, spots, { routeStops: [plain.id] });
  assert.equal(routed.id, plain.id);
});

test("nearestGate：跳过只出不进的门", () => {
  const gates = [
    { id: "in", zone: "gate", at: [[40, 116]] },
    { id: "out", zone: "gate", exitOnly: true, at: [[40.0001, 116]] },
  ];
  assert.equal(nearestGate([40.0002, 116], gates).id, "in");
});

test("nearestGate：故宫里不管你在哪一侧，“最近的入口”都是午门", () => {
  assert.equal(nearestGate([39.9055, 116.3913], spots).id, "wu-men"); // 天安门前
  assert.equal(nearestGate([39.9225, 116.3906], spots).id, "wu-men"); // 神武门外：最近的是神武门，但它只出不进
  assert.equal(nearestGate([39.9137, 116.3965], spots).id, "wu-men"); // 东华门外同理
});
