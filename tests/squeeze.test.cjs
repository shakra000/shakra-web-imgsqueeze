/* Checks for the image squeezer's decisions. Run: node tests/squeeze.test.cjs */
const S = require("../docs/squeeze.js");

let checks = 0;
let failures = 0;

function ok(name, condition, extra) {
  checks += 1;
  if (!condition) {
    failures += 1;
    console.log("FAIL " + name + (extra === undefined ? "" : "  -> " + extra));
  }
}

/* 1. Sizes read the way a person says them. */
ok("bytes stay bytes", S.formatBytes(820) === "820 B", S.formatBytes(820));
ok("1536 KB reads as 1.5 MB", S.formatBytes(1536 * 1024) === "1.5 MB", S.formatBytes(1536 * 1024));
ok("184 KB reads as 184 KB", S.formatBytes(184 * 1024) === "184 KB", S.formatBytes(184 * 1024));
ok("small kilobytes keep one decimal", S.formatBytes(1.5 * 1024) === "1.5 KB", S.formatBytes(1.5 * 1024));
ok("nonsense gives an empty string", S.formatBytes(-1) === "", S.formatBytes(-1));

/* 2. The shape is kept, and nothing is ever made bigger. */
const wide = S.scaleDims(4000, 3000, 1600, 1600);
ok("4000x3000 limited to 1600 wide becomes 1600x1200",
  wide.width === 1600 && wide.height === 1200, wide.width + "x" + wide.height);
ok("that counts as scaled", wide.scaled === true);
const tall = S.scaleDims(1200, 3000, 1600, 1600);
ok("a tall picture is limited by its height",
  tall.width === 640 && tall.height === 1600, tall.width + "x" + tall.height);
const small = S.scaleDims(800, 600, 1600, 1600);
ok("a small picture is left alone", small.width === 800 && small.height === 600 && !small.scaled);
ok("a broken size gives zero", S.scaleDims(0, 0, 100, 100).width === 0);

/* 3. Whether the picture needs work at all. */
ok("a big file needs work", S.needsWork(3 * 1024 * 1024, 800, 200 * 1024, 1600) === true);
ok("a wide picture needs work even when it is small",
  S.needsWork(90 * 1024, 4000, 200 * 1024, 1600) === true);
ok("a small picture that already fits needs nothing",
  S.needsWork(90 * 1024, 800, 200 * 1024, 1600) === false);

/* 4. Names and formats. */
ok("jpeg extension is jpg", S.extensionFor("image/jpeg") === "jpg");
ok("webp stays webp", S.extensionFor("image/webp") === "webp");
ok("an unknown format gets a neutral extension", S.extensionFor("image/gif") === "img");
ok("the output keeps the name and marks it",
  S.outName("IMG_2024.JPG", "image/jpeg") === "IMG_2024-small.jpg", S.outName("IMG_2024.JPG", "image/jpeg"));
ok("a name with no extension still works",
  S.outName("photo", "image/png") === "photo-small.png", S.outName("photo", "image/png"));

/* 5. Transparency: a see-through PNG turned into a JPEG needs a white background. */
ok("transparency needs flattening for jpeg", S.jpegNeedsFlatten(true) === true);
ok("an opaque picture does not", S.jpegNeedsFlatten(false) === false);

/* 6. The quality search: it takes the best quality whose file still fits. */
function fakeSizes(perQuality) {
  const tried = [];
  const fn = (q) => {
    tried.push(q);
    return Promise.resolve(perQuality(q));
  };
  fn.tried = tried;
  return fn;
}

const checks6 = [];

/* A picture that gets smaller as quality drops, like a real JPEG. */
function sizeForQuality(q) {
  return Math.round(400 * 1024 * Math.pow(q, 2.2));
}

const target = 100 * 1024;
const tryFn = fakeSizes(sizeForQuality);
checks6.push(S.findQuality(tryFn, target, 0.4, 0.95, 6).then((best) => {
  ok("the chosen file fits under the target", best.bytes <= target, best.bytes);
  ok("the chosen quality is inside the range", best.quality >= 0.4 && best.quality <= 0.95, best.quality);
  ok("it does not settle for the lowest quality when a higher one fits",
    sizeForQuality(Math.min(0.95, best.quality + 0.05)) > target, best.quality);
  ok("it actually tried several qualities", tryFn.tried.length >= 3, tryFn.tried.length);
}));

/* Already small enough at top quality: nothing to search. */
const easyFn = fakeSizes(() => 50 * 1024);
checks6.push(S.findQuality(easyFn, target, 0.4, 0.95, 6).then((best) => {
  ok("a file that already fits keeps the top quality", best.quality === 0.95, best.quality);
  ok("and it only had to try once", easyFn.tried.length === 1, easyFn.tried.length);
}));

/* Nothing fits, even at the lowest quality: give back the smallest file. */
const hardFn = fakeSizes(() => 900 * 1024);
checks6.push(S.findQuality(hardFn, target, 0.4, 0.95, 4).then((best) => {
  ok("when nothing fits it returns the smallest file it made", best.bytes === 900 * 1024, best.bytes);
}));

/* 7. The line under each picture, and the totals. */
ok("the saving is written as a percentage",
  S.savedLine(1500 * 1024, 184 * 1024) === "1.5 MB -> 184 KB, 88% smaller",
  S.savedLine(1500 * 1024, 184 * 1024));
ok("a file that did not get smaller says so plainly",
  S.savedLine(100 * 1024, 120 * 1024) === "100 KB -> 120 KB",
  S.savedLine(100 * 1024, 120 * 1024));

const totals = S.totalSaved([
  { beforeBytes: 3 * 1024 * 1024, afterBytes: 200 * 1024 },
  { beforeBytes: 2 * 1024 * 1024, afterBytes: 300 * 1024 }
]);
ok("the totals add up", totals.before === 5 * 1024 * 1024 && totals.after === 500 * 1024);
ok("the total saved is the difference", totals.saved === 5 * 1024 * 1024 - 500 * 1024, totals.saved);

Promise.all(checks6).then(() => {
  console.log((failures === 0 ? "ok" : "FAILED") + ": " + (checks - failures) + "/" + checks + " checks pass");
  process.exit(failures === 0 ? 0 : 1);
});
