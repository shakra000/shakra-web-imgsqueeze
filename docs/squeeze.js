/* Shakra image squeezer - the decisions, kept apart from the browser bits so
   they can be tested without a canvas. */
var Squeeze = (function () {
  "use strict";

  var KB = 1024;
  var MB = 1024 * 1024;

  /* "1.4 MB", "184 KB", "820 B" - the way a person reads a file size. */
  function formatBytes(bytes) {
    var n = Number(bytes);
    if (!isFinite(n) || n < 0) return "";
    if (n < KB) return Math.round(n) + " B";
    if (n < MB) {
      var kb = n / KB;
      return (kb >= 100 ? Math.round(kb) : Math.round(kb * 10) / 10) + " KB";
    }
    return (Math.round((n / MB) * 10) / 10) + " MB";
  }

  /* Keep the shape of the picture, never make it bigger than it already is. */
  function scaleDims(width, height, maxWidth, maxHeight) {
    var w = Number(width) || 0;
    var h = Number(height) || 0;
    if (w <= 0 || h <= 0) return { width: 0, height: 0, scaled: false };
    var limitW = Number(maxWidth) || w;
    var limitH = Number(maxHeight) || h;
    var factor = Math.min(1, limitW / w, limitH / h);
    if (factor >= 1) return { width: Math.round(w), height: Math.round(h), scaled: false };
    return {
      width: Math.max(1, Math.round(w * factor)),
      height: Math.max(1, Math.round(h * factor)),
      scaled: true
    };
  }

  /* Does this picture need work at all? */
  function needsWork(bytes, width, maxBytes, maxWidth) {
    if (maxBytes && bytes > maxBytes) return true;
    if (maxWidth && width > maxWidth) return true;
    return false;
  }

  /* The extension for the format the browser actually produced. */
  function extensionFor(mime) {
    if (mime === "image/jpeg") return "jpg";
    if (mime === "image/png") return "png";
    if (mime === "image/webp") return "webp";
    return "img";
  }

  /* "IMG_2024.JPG" -> "IMG_2024-small.jpg" */
  function outName(name, mime, suffix) {
    var base = String(name || "image").replace(/\.[^.]+$/, "");
    var tail = suffix === undefined ? "-small" : suffix;
    return base + tail + "." + extensionFor(mime);
  }

  /* A JPEG has no transparency, so a see-through PNG turned into a JPEG gets a
     white background. The page says so before it happens. */
  function jpegNeedsFlatten(hasTransparency) {
    return !!hasTransparency;
  }

  /* The quality that fits under the target, found by trying. tryQuality is a
     function that returns a promise for the number of bytes at that quality.
     It looks for the highest quality whose file still fits, and falls back to
     the smallest file it managed when nothing fits. */
  function findQuality(tryQuality, targetBytes, low, high, steps) {
    var lo = typeof low === "number" ? low : 0.4;
    var hi = typeof high === "number" ? high : 0.95;
    var rounds = typeof steps === "number" ? steps : 5;
    var bestFit = null;
    var smallest = null;

    function attempt(q) {
      return Promise.resolve(tryQuality(q)).then(function (bytes) {
        return { quality: q, bytes: bytes };
      });
    }

    function consider(result) {
      if (!smallest || result.bytes < smallest.bytes) smallest = result;
      if (result.bytes <= targetBytes && (!bestFit || result.quality > bestFit.quality)) {
        bestFit = result;
      }
    }

    function step(count, loQ, hiQ) {
      if (count >= rounds || hiQ - loQ < 0.02) {
        return Promise.resolve(bestFit || smallest);
      }
      var mid = Math.round(((loQ + hiQ) / 2) * 100) / 100;
      return attempt(mid).then(function (result) {
        consider(result);
        if (result.bytes <= targetBytes) return step(count + 1, mid, hiQ);
        return step(count + 1, loQ, mid);
      });
    }

    return attempt(hi).then(function (top) {
      consider(top);
      if (top.bytes <= targetBytes) return top;
      return step(0, lo, hi).then(function (found) {
        return found || bestFit || smallest;
      });
    });
  }

  /* The line shown under each picture: "1.4 MB -> 184 KB, 87% smaller". */
  function savedLine(beforeBytes, afterBytes) {
    var before = formatBytes(beforeBytes);
    var after = formatBytes(afterBytes);
    if (!(afterBytes < beforeBytes)) return before + " -> " + after;
    var percent = Math.round((1 - afterBytes / beforeBytes) * 100);
    return before + " -> " + after + ", " + percent + "% smaller";
  }

  function totalSaved(items) {
    var before = 0;
    var after = 0;
    for (var i = 0; i < items.length; i++) {
      before += items[i].beforeBytes || 0;
      after += items[i].afterBytes || 0;
    }
    return { before: before, after: after, saved: Math.max(0, before - after) };
  }

  return {
    formatBytes: formatBytes,
    scaleDims: scaleDims,
    needsWork: needsWork,
    extensionFor: extensionFor,
    outName: outName,
    jpegNeedsFlatten: jpegNeedsFlatten,
    findQuality: findQuality,
    savedLine: savedLine,
    totalSaved: totalSaved
  };
})();

if (typeof module === "object" && module.exports) module.exports = Squeeze;
if (typeof window !== "undefined") window.Squeeze = Squeeze;
