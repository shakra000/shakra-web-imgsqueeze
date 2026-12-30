# imgsqueeze: make your photos smaller

صغّر صورك: افلت الصورة وبتاخد نسخة أصغر بتحقق الحجم اللي بدك ياه (١٠٠ كيلو، ٢٠٠ كيلو، ٥٠٠ كيلو)، وبتنزل على جهازك. صورتك ما بتنرفع على أي سيرفر.

A photo from a phone is often too big for a form, an email or a job application. Drop it on the page and you get a copy that still looks the same and fits the size you asked for, ready to save. Nothing is uploaded: the resizing and the compression happen inside the browser tab.

**[Open the page](https://shakra000.github.io/shakra-web-imgsqueeze/)** — drop a photo, or press "Try it with a sample" if you have none at hand.

## What it does

- Takes JPG, PNG and WebP, up to 10 photos at a time.
- Shrinks the width if you ask it to (2048, 1600, 1200 or 800 pixels), keeping the shape of the picture.
- Finds the best quality that still fits the size you picked: 100 KB, 200 KB, 500 KB, 1 MB, or no limit at all.
- Shows each photo with its before and after size, how much smaller it got, and the new width, then a Save button for the new copy.
- Works on a phone. Nothing leaves the tab, and there is no account and no key.

## What it does not do

- It **re-encodes** the picture, so a very small target does soften the details.
- Every photo comes back as **JPG**. A PNG with a see-through background gets a **white background**.
- The photo's **extra information is dropped**: where it was taken, which phone took it, the date. Good for privacy, but the date is gone too.
- It cannot open **HEIC** (some iPhones save photos in it) because the browser cannot read it. Set the iPhone camera to "Most Compatible", or share the photo to Files as JPG first.
- It does not crop, rotate by hand, or change the shape of the picture.

## How it works

`docs/squeeze.js` holds the decisions with no browser in them: how to scale the
width without changing the shape, how to read a file size out loud, and the
search for the best quality that fits under the target. `docs/app.js` does the
canvas work: decode, draw on a white background, encode as JPEG, and hand back a
download link. Every photo is drawn into a fresh canvas and dropped afterwards.

## Tests

```bash
node tests/squeeze.test.cjs      # 31 checks on the maths and the quality search
```

MIT licence.
