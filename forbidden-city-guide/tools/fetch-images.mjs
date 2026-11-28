// 把挑选好的照片下载到 img/spots/，并写出 tools/images.json（署名信息）。
// 挑选依据：tools/raw/image-candidates.json 里的序号，人工看过缩略图、核对过维基共享资源的分类。
// 没有合适照片的景点不放图，界面里用 emoji 占位（宁缺毋滥）。
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const UA = "forbidden-city-guide/0.1 (personal PWA project; contact: local)";

// 景点 id → 候选序号
export const PICKS = {
  "wu-men": 2,
  "donghua-men": 1,
  "shenwu-men": 1,
  "xihua-men": 3,
  "neijinshui-he": 4,
  "taihe-men": 1,
  "taihe-dian": 4,
  "zhonghe-dian": 5,
  "baohe-dian": 4,
  "wenhua-dian": 3,
  "wuying-dian": 3,
  "qianqing-men": 0,
  "qianqing-gong": 5,
  "jiaotai-dian": 2,
  "kunning-gong": 5,
  "yu-huayuan": 4,
  "yangxin-dian": 2,
  "xiliu-gong": 2,
  "dongliu-gong": 0,
  "fengxian-dian": 1,
  "jiulong-bi": 1,
  "huangji-dian": 3,
  "changyin-ge": 0,
  "qianlong-huayuan": 0,
  "zhenfei-jing": 0,
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const cands = JSON.parse(await readFile(`${ROOT}tools/raw/image-candidates.json`, "utf8"));
await mkdir(`${ROOT}img/spots`, { recursive: true });
await mkdir(`${ROOT}tools/raw/full`, { recursive: true });

const credits = {};
for (const [id, i] of Object.entries(PICKS)) {
  const c = cands[id][i];
  credits[id] = {
    title: decodeURIComponent(c.title.replace(/^File:/, "")),
    page: c.page,
    artist: (c.artist || "").replace(/<[^>]*>/g, "").trim(),
    license: c.license,
  };
  const out = `${ROOT}tools/raw/full/${id}.jpg`;
  if (existsSync(out)) continue;
  const url = c.url.replace(/\/\d+px-/, "/960px-").replace(/\?.*$/, "");
  for (let k = 0; k < 6; k++) {
    const res = await fetch(url, { headers: { "User-Agent": UA } });
    if (res.ok) {
      await writeFile(out, Buffer.from(await res.arrayBuffer()));
      console.log("ok", id);
      break;
    }
    console.log("重试", id, res.status);
    await sleep(3000 * (k + 1));
  }
  await sleep(1200);
}
await writeFile(`${ROOT}tools/images.json`, JSON.stringify(credits, null, 2) + "\n");
console.log("done", Object.keys(credits).length);
