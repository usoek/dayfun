// 为每个景点在维基共享资源（Wikimedia Commons，免 key）里找候选照片，只保留允许再利用的许可。
// 结果写到 tools/raw/image-candidates.json，并把 320px 缩略图下载到 tools/raw/thumbs/ 方便人工挑选。
import { existsSync } from "node:fs";
import { mkdir, writeFile, readFile } from "node:fs/promises";

const UA = { "User-Agent": "forbidden-city-guide/0.1 (personal PWA project; image research)" };
const API = "https://commons.wikimedia.org/w/api.php";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// id: { cats: 分类名（可多个）, q: 搜索词（可多个） }
export const SPOTS = {
  "wu-men": { cats: ["Meridian Gate (Forbidden City)"], q: ["Meridian Gate Forbidden City Beijing"] },
  "donghua-men": { cats: ["East Glorious Gate (Forbidden City)"], q: ["East Glorious Gate Forbidden City"] },
  "shenwu-men": { cats: ["Gate of Divine Might (Forbidden City)"], q: ["Gate of Divine Might Forbidden City Shenwumen"] },
  "xihua-men": { cats: ["West Glorious Gate (Forbidden City)"], q: ["West Glorious Gate Forbidden City"] },
  "neijinshui-he": { cats: ["Golden Water River (Forbidden City, Outer Court)"], q: ["Inner Golden Water River Forbidden City bridges"] },
  "taihe-men": { cats: ["Gate of Supreme Harmony"], q: ["Gate of Supreme Harmony Forbidden City Taihemen"] },
  "taihe-dian": { cats: ["Hall of Supreme Harmony (Forbidden City)"], q: ["Hall of Supreme Harmony Taihedian Forbidden City"] },
  "zhonghe-dian": { cats: ["Hall of Central Harmony (Forbidden City)"], q: ["Hall of Central Harmony Forbidden City"] },
  "baohe-dian": { cats: ["Hall of Preserving Harmony (Forbidden City)"], q: ["Hall of Preserving Harmony Forbidden City"] },
  "wenhua-dian": { cats: ["Hall of Literary Glory"], q: ["Hall of Literary Glory Wenhuadian Forbidden City"] },
  "wuying-dian": { cats: ["Hall of Military Prowess"], q: ["Hall of Military Prowess Wuyingdian Forbidden City"] },
  "qianqing-men": { cats: ["Gate of Heavenly Purity"], q: ["Gate of Heavenly Purity Qianqingmen Forbidden City"] },
  "qianqing-gong": { cats: ["Palace of Heavenly Purity (Forbidden City)"], q: ["Palace of Heavenly Purity Qianqinggong Forbidden City"] },
  "jiaotai-dian": { cats: ["Hall of Union and Peace (Forbidden City)"], q: ["Hall of Union Jiaotaidian Forbidden City"] },
  "kunning-gong": { cats: ["Palace of Earthly Tranquility"], q: ["Palace of Earthly Tranquility Kunninggong Forbidden City"] },
  "yu-huayuan": { cats: ["Imperial garden of the Forbidden City"], q: ["Imperial Garden Forbidden City Yuhuayuan"] },
  "yangxin-dian": { cats: ["Hall of Mental Cultivation"], q: ["Hall of Mental Cultivation Yangxindian Forbidden City"] },
  // 西六宫、东六宫：一宫一景点
  "taiji-dian": { cats: [], q: ["太极殿 故宫 启祥宫", "Taijidian Forbidden City Qixianggong", "Hall of Great Ultimate Forbidden City"] },
  "changchun-gong": { cats: [], q: ["长春宫 故宫", "Changchun Palace Forbidden City Palace of Eternal Spring", "长春宫 红楼梦 壁画"] },
  "xianfu-gong": { cats: [], q: ["咸福宫 故宫", "Xianfugong Forbidden City Palace of Universal Happiness"] },
  "yongshou-gong": { cats: ["Palace of Eternal Longevity (Forbidden City)", "Interior of the Palace of Eternal Longevity (Forbidden City)"], q: ["永寿宫 故宫", "Yongshougong Forbidden City"] },
  "yikun-gong": { cats: [], q: ["翊坤宫 故宫", "Yikungong Forbidden City", "翊坤宫 铜凤 铜鹤"] },
  "chuxiu-gong": { cats: [], q: ["储秀宫 故宫", "Chuxiugong Forbidden City Palace of Gathering Elegance", "储秀宫 铜鹿"] },
  "jingren-gong": { cats: ["Palace of Great Benevolence"], q: ["景仁宫 故宫", "Jingrengong Forbidden City"] },
  "chengqian-gong": { cats: [], q: ["承乾宫 故宫", "Chengqiangong Forbidden City Palace of Celestial Favor"] },
  "zhongcui-gong": { cats: [], q: ["钟粹宫 故宫", "Zhongcuigong Forbidden City", "Palace of Accumulated Purity Forbidden City"] },
  "jingyang-gong": { cats: [], q: ["景阳宫 故宫", "Jingyanggong Forbidden City"] },
  "yonghe-gong": { cats: [], q: ["永和宫 故宫", "Yonghegong Forbidden City Palace of Eternal Harmony"] },
  "yanxi-gong": { cats: ["Palace of Prolonging Happiness"], q: ["延禧宫 故宫 灵沼轩", "Yanxigong Forbidden City crystal palace"] },
  "fengxian-dian": { cats: ["Hall of Ancestral Worship (Forbidden City)"], q: ["Hall of Ancestral Worship Fengxiandian Forbidden City Clock Exhibition"] },
  "jiulong-bi": { cats: ["Nine Dragon Wall, Forbidden City"], q: ["Nine-Dragon Screen Forbidden City"] },
  "huangji-dian": { cats: ["Palace of Tranquil Longevity", "Antiquarium (Forbidden City)"], q: ["Hall of Imperial Supremacy Huangjidian Forbidden City"] },
  "changyin-ge": { cats: ["Pavilion of Pleasant Sounds (Forbidden City)"], q: ["Pavilion of Pleasant Sounds Changyinge Forbidden City", "Changyin Pavilion theater Forbidden City"] },
  "qianlong-huayuan": { cats: ["Garden of the Palace of Tranquil Longevity"], q: ["Qianlong Garden Forbidden City Ningshougong garden"] },
  "zhenfei-jing": { cats: ["Well of Consort Zhen"], q: ["Well of Consort Zhen Forbidden City"] },
};

async function get(params) {
  const url = API + "?" + new URLSearchParams({ format: "json", formatversion: "2", ...params });
  for (let i = 0; i < 8; i++) {
    const res = await fetch(url, { headers: UA });
    if (res.ok) {
      await sleep(1500);
      return res.json();
    }
    if (res.status !== 429) throw new Error(res.status + " " + url.slice(0, 100));
    await sleep(Math.max(Number(res.headers.get("retry-after")) * 1000 || 0, 8000 * (i + 1)));
  }
  throw new Error("429 重试多次仍失败");
}

const IMG = { prop: "imageinfo", iiprop: "url|size|mime|extmetadata", iiurlwidth: "1000", iiextmetadatafilter: "LicenseShortName|Artist|Credit|ImageDescription|AttributionRequired|UsageTerms|DateTimeOriginal" };
const strip = (s = "") => s.replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
const OK_LICENSE = /^(CC BY(-SA)? \d(\.\d)?|CC0|Public domain|PD[ -]|No known)/i;

function toCandidate(p) {
  const ii = p.imageinfo?.[0];
  if (!ii || ii.mime !== "image/jpeg") return null;
  const m = ii.extmetadata || {};
  const license = strip(m.LicenseShortName?.value);
  if (!OK_LICENSE.test(license)) return null;
  if (ii.width < 1400 || ii.height < 800) return null;
  const ratio = ii.width / ii.height;
  return {
    title: p.title,
    page: "https://commons.wikimedia.org/wiki/" + encodeURIComponent(p.title.replace(/ /g, "_")),
    url: ii.thumburl || ii.url,
    original: ii.url,
    width: ii.width,
    height: ii.height,
    ratio: +ratio.toFixed(2),
    license,
    artist: strip(m.Artist?.value).slice(0, 120),
    desc: strip(m.ImageDescription?.value).slice(0, 140),
  };
}

async function fromCategory(cat) {
  const out = [];
  const j = await get({ action: "query", generator: "categorymembers", gcmtitle: "Category:" + cat, gcmtype: "file", gcmlimit: "60", ...IMG });
  for (const p of j.query?.pages || []) out.push(p);
  return out;
}

async function fromSearch(q) {
  const j = await get({ action: "query", generator: "search", gsrsearch: q + " filetype:bitmap", gsrnamespace: "6", gsrlimit: "25", ...IMG });
  return j.query?.pages || [];
}

const KW = {};
let CURRENT_ID = "";
const score = (c) => {
  let s = Math.min(c.width, 4000) / 4000;
  if (KW[CURRENT_ID] && KW[CURRENT_ID].test(c.title + " " + c.desc)) s += 2;
  if (c.ratio >= 1.25 && c.ratio <= 1.8) s += 0.6;
  else if (c.ratio >= 1.0) s += 0.2;
  if (/CC0|Public|PD/i.test(c.license)) s += 0.1;
  return s;
};

if (import.meta.url === `file:///${process.argv[1].replace(/\\/g, "/")}`) {
  await mkdir(new URL("./raw/thumbs/", import.meta.url), { recursive: true });
  const outFile = new URL("./raw/image-candidates.json", import.meta.url);
  const all = existsSync(outFile) ? JSON.parse(await readFile(outFile, "utf8")) : {};
  const only = process.argv.slice(2);
  for (const [id, cfg] of Object.entries(SPOTS)) {
    if (only.length && !only.includes(id)) continue;
    if (all[id]?.length && !only.length) continue;
    const pages = [];
    for (const c of cfg.cats) pages.push(...(await fromCategory(c)));
    for (const q of cfg.q) pages.push(...(await fromSearch(q)));
    const seen = new Set();
    const cands = [];
    for (const p of pages) {
      if (seen.has(p.title)) continue;
      seen.add(p.title);
      const c = toCandidate(p);
      if (c) cands.push(c);
    }
    CURRENT_ID = id;
    cands.sort((a, b) => score(b) - score(a));
    all[id] = cands.slice(0, 9);
    console.log(id.padEnd(18), cands.length, "个候选");
    await writeFile(outFile, JSON.stringify(all, null, 1));
  }
}
