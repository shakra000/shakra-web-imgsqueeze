/* Shakra image squeezer - the page around the canvas work. */
(function () {
  "use strict";

  var filesEl = document.getElementById("files");
  var dropEl = document.getElementById("drop");
  var targetEl = document.getElementById("target");
  var maxWidthEl = document.getElementById("maxwidth");
  var itemsEl = document.getElementById("items");
  var summaryEl = document.getElementById("summary");
  var statusEl = document.getElementById("status");

  var items = [];
  var runToken = 0;
  var MAX_PIXELS = 40000000; /* a phone picture is about 12 million, this is only a safety net */

  function say(text) {
    statusEl.textContent = text || "";
    statusEl.className = text ? "status warn" : "status";
  }

  function targetBytes() {
    return parseInt(targetEl.value, 10) || 0;
  }

  function maxWidth() {
    return parseInt(maxWidthEl.value, 10) || 0;
  }

  function isHeic(file) {
    var name = (file.name || "").toLowerCase();
    return /\.(heic|heif)$/.test(name) || /heic|heif/i.test(file.type || "");
  }

  /* One picture, decoded. createImageBitmap respects the phone's rotation. */
  function loadBitmap(file) {
    if (window.createImageBitmap) {
      return createImageBitmap(file, { imageOrientation: "from-image" }).catch(function () {
        return loadWithImageTag(file);
      });
    }
    return loadWithImageTag(file);
  }

  function loadWithImageTag(file) {
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(file);
      var img = new Image();
      img.onload = function () {
        URL.revokeObjectURL(url);
        resolve(img);
      };
      img.onerror = function () {
        URL.revokeObjectURL(url);
        reject(new Error("The browser could not open this file as a picture."));
      };
      img.src = url;
    });
  }

  function sizeOf(bitmap) {
    return {
      width: bitmap.width || bitmap.naturalWidth || 0,
      height: bitmap.height || bitmap.naturalHeight || 0
    };
  }

  function encode(bitmap, dims, quality) {
    var canvas = document.createElement("canvas");
    canvas.width = dims.width;
    canvas.height = dims.height;
    var ctx = canvas.getContext("2d");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, dims.width, dims.height);
    ctx.drawImage(bitmap, 0, 0, dims.width, dims.height);
    return new Promise(function (resolve) {
      canvas.toBlob(function (blob) {
        resolve(blob);
      }, "image/jpeg", quality);
    });
  }

  function planDims(bitmap) {
    var size = sizeOf(bitmap);
    var dims = Squeeze.scaleDims(size.width, size.height, maxWidth() || size.width, 1e6);
    if (dims.width * dims.height > MAX_PIXELS) {
      dims = Squeeze.scaleDims(dims.width, dims.height, Math.sqrt(MAX_PIXELS * (dims.width / dims.height)), 1e6);
    }
    return dims;
  }

  function processOne(file, token) {
    if (isHeic(file)) {
      return Promise.resolve({
        name: file.name,
        failed: true,
        message: "This is a HEIC file, the format some iPhones save in, and the browser cannot open it. On the iPhone: Settings, Camera, Formats, Most Compatible. Then take the photo again, or share it to Files as JPG."
      });
    }
    return loadBitmap(file).then(function (bitmap) {
      var dims = planDims(bitmap);
      var limit = targetBytes();
      var work;
      if (!limit) {
        work = encode(bitmap, dims, 0.85);
      } else {
        work = Squeeze.findQuality(function (q) {
          return encode(bitmap, dims, q).then(function (blob) {
            return blob ? blob.size : Infinity;
          });
        }, limit, 0.4, 0.92, 6).then(function (best) {
          return encode(bitmap, dims, best.quality);
        });
      }
      var original = sizeOf(bitmap);
      return work.then(function (blob) {
        if (!blob) throw new Error("The browser could not make a smaller copy of this picture.");
        if (bitmap.close) bitmap.close();
        return {
          name: file.name,
          beforeBytes: file.size,
          afterBytes: blob.size,
          blob: blob,
          width: dims.width,
          height: dims.height,
          originalWidth: original.width,
          token: token
        };
      });
    }).catch(function (err) {
      return { name: file.name, failed: true, message: err && err.message ? err.message : "This file could not be opened as a picture." };
    });
  }

  function itemNode(item) {
    var row = document.createElement("div");
    row.className = "item" + (item.failed ? " failed" : "");

    if (!item.failed) {
      var thumb = document.createElement("img");
      thumb.className = "thumb";
      thumb.alt = "";
      thumb.src = URL.createObjectURL(item.blob);
      row.appendChild(thumb);
    }

    var body = document.createElement("div");
    body.className = "item-body";

    var name = document.createElement("p");
    name.className = "item-name";
    name.textContent = item.name;
    body.appendChild(name);

    if (item.failed) {
      var msg = document.createElement("p");
      msg.className = "item-error";
      msg.textContent = item.message;
      body.appendChild(msg);
      row.appendChild(body);
      return row;
    }

    var line = document.createElement("p");
    line.className = "item-size";
    line.textContent = Squeeze.savedLine(item.beforeBytes, item.afterBytes) +
      " · " + item.width + "×" + item.height +
      (item.originalWidth && item.originalWidth !== item.width ? " (was " + item.originalWidth + " wide)" : "");
    body.appendChild(line);

    var save = document.createElement("a");
    save.className = "save";
    save.href = URL.createObjectURL(item.blob);
    save.download = Squeeze.outName(item.name, "image/jpeg");
    save.textContent = "Save " + Squeeze.formatBytes(item.afterBytes);
    body.appendChild(save);

    row.appendChild(body);
    return row;
  }

  function render() {
    itemsEl.textContent = "";
    for (var i = 0; i < items.length; i++) {
      itemsEl.appendChild(itemNode(items[i]));
    }
    var good = items.filter(function (it) { return !it.failed; });
    if (!good.length) {
      summaryEl.textContent = items.length
        ? "No photo could be made smaller. Read the note next to each one."
        : "Nothing yet. Choose a photo and it shows up here, ready to save.";
      return;
    }
    var totals = Squeeze.totalSaved(good);
    summaryEl.textContent = good.length + (good.length === 1 ? " photo" : " photos") + ": " +
      Squeeze.formatBytes(totals.before) + " -> " + Squeeze.formatBytes(totals.after) +
      ", " + Squeeze.formatBytes(totals.saved) + " saved.";
  }

  function handleFiles(list) {
    var files = [];
    for (var i = 0; i < list.length; i++) files.push(list[i]);
    if (!files.length) return;
    var token = ++runToken;
    items = [];
    itemsEl.textContent = "";
    summaryEl.textContent = "Working…";
    say("");
    var done = 0;
    files.forEach(function (file, index) {
      processOne(file, token).then(function (item) {
        if (token !== runToken) return;
        items[index] = item;
        done += 1;
        render();
        if (done === files.length) {
          var failed = items.filter(function (it) { return it.failed; }).length;
          if (failed) {
            say(failed + (failed === 1 ? " photo could not be opened. The note under it says why." : " photos could not be opened. The note under each one says why."));
          }
        }
      });
    });
  }

  /* A sample picture drawn in the page, so a visitor can try it with no photo at hand. */
  function makeSample() {
    var canvas = document.createElement("canvas");
    canvas.width = 2400;
    canvas.height = 1600;
    var ctx = canvas.getContext("2d");
    var sky = ctx.createLinearGradient(0, 0, 0, 1600);
    sky.addColorStop(0, "#1b3a5c");
    sky.addColorStop(0.55, "#f06a4a");
    sky.addColorStop(1, "#2a1a2e");
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, 2400, 1600);
    ctx.fillStyle = "rgba(255, 236, 200, 0.95)";
    ctx.beginPath();
    ctx.arc(1700, 520, 190, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#0b1420";
    ctx.beginPath();
    ctx.moveTo(0, 1600);
    ctx.lineTo(520, 900);
    ctx.lineTo(900, 1600);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(700, 1600);
    ctx.lineTo(1300, 760);
    ctx.lineTo(1900, 1600);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,0.92)";
    ctx.font = "bold 96px system-ui, sans-serif";
    ctx.fillText("Shakra sample photo", 120, 240);
    ctx.font = "52px system-ui, sans-serif";
    ctx.fillText("2400 × 1600 · made inside this page", 120, 320);
    return new Promise(function (resolve) {
      canvas.toBlob(function (blob) {
        resolve(new File([blob], "shakra-sample.jpg", { type: "image/jpeg" }));
      }, "image/jpeg", 0.96);
    });
  }

  filesEl.addEventListener("change", function () {
    handleFiles(filesEl.files);
    filesEl.value = "";
  });

  ["dragenter", "dragover"].forEach(function (name) {
    dropEl.addEventListener(name, function (e) {
      e.preventDefault();
      dropEl.classList.add("over");
    });
  });
  ["dragleave", "drop"].forEach(function (name) {
    dropEl.addEventListener(name, function (e) {
      e.preventDefault();
      dropEl.classList.remove("over");
    });
  });
  dropEl.addEventListener("drop", function (e) {
    if (e.dataTransfer && e.dataTransfer.files) handleFiles(e.dataTransfer.files);
  });

  targetEl.addEventListener("change", function () {
    if (items.length) {
      var names = items.length;
      say("Settings changed. Choose the photos again, or drop the same ones to apply the new size.");
    }
  });

  document.getElementById("sample").addEventListener("click", function () {
    makeSample().then(function (file) {
      handleFiles([file]);
    });
  });

  /* #try in the address runs the sample straight away, which is handy for a
     link someone sends to a friend and for checking the page. */
  if (location.hash === "#try" || location.hash === "#sample") {
    makeSample().then(function (file) { handleFiles([file]); });
  }

  document.getElementById("clear").addEventListener("click", function () {
    runToken++;
    items = [];
    itemsEl.textContent = "";
    say("");
    render();
  });
})();
