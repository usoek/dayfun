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
  // 西六宫、东六宫：值是候选序号，或直接给出维基共享资源上的文件名（找不到合适照片的宫不放图，如承乾宫、咸福宫、景阳宫）
  "taiji-dian": "太极殿画.JPG", // 室内石膏堆塑五福捧寿纹天花
  "changchun-gong": "Wenxiu by Changchun Palace in the Forbidden City.png", // 1920s 老照片，公有领域
  "yongshou-gong": "Flickr - archer10 (Dennis) - China-6257.jpg",
  "yikun-gong": "Città proibita, padiglione della condotta armoniosa (tihe dian), 01.jpg", // 体和殿，翊坤宫的后殿
  "chuxiu-gong": "Zijincheng (Forbidden City), Beijing (149182582).jpg", // 殿前铜鹿、铜龙
  "jingren-gong": "Palace of Great Benevolence, Forbidden City (Jeremy Thompson) - Flickr.jpg",
  "zhongcui-gong": "Città proibita, padiglione zhongcuigong.jpg",
  "yonghe-gong": "Città proibita, padiglione yonghe, porta 01.jpg",
  "yanxi-gong": "Lingzhao Pavilion in the Forbidden City 故宮靈沼軒 - panoramio.jpg", // 没盖完的水晶宫灵沼轩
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

// 直接按文件名取元数据和 960px 缩略图；只接受允许再利用的许可
const OK_LICENSE = /^(CC BY(-SA)? \d(\.\d)?|CC0|Public domain|PD[ -])/i;
async function fromTitle(name) {
  const api = "https://commons.wikimedia.org/w/api.php?" + new URLSearchParams({
    action: "query", format: "json", formatversion: "2", titles: "File:" + name, prop: "imageinfo",
    iiprop: "url|extmetadata", iiurlwidth: "960", iiextmetadatafilter: "LicenseShortName|Artist",
  });
  for (let k = 0; k < 6; k++) {
    const res = await fetch(api, { headers: { "User-Agent": UA } });
    if (res.ok) {
      const p = (await res.json()).query.pages[0];
      const ii = p.imageinfo?.[0];
      if (!ii) throw new Error("找不到文件 " + name);
      const license = (ii.extmetadata?.LicenseShortName?.value || "").replace(/<[^>]*>/g, "").trim();
      if (!OK_LICENSE.test(license)) throw new Error(`${name} 的许可 ${license} 不允许再利用`);
      return {
        title: p.title,
        page: "https://commons.wikimedia.org/wiki/" + encodeURIComponent(p.title.replace(/ /g, "_")),
        url: ii.thumburl || ii.url,
        artist: ii.extmetadata?.Artist?.value || "",
        license,
      };
    }
    await sleep(4000 * (k + 1));
  }
  throw new Error("取元数据失败 " + name);
}

const credits = {};
for (const [id, i] of Object.entries(PICKS)) {
  const c = typeof i === "string" ? await fromTitle(i) : cands[id][i];
  credits[id] = {
    title: decodeURIComponent(c.title.replace(/^File:/, "")),
    page: c.page,
    artist: (c.artist || "").replace(/<[^>]*>/g, "").trim().replace(/^(.{3,}?)\1$/, "$1").replace(/^Unknown author$/, "佚名"),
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
