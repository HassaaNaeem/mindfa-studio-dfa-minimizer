// "Upload a photo" flow: pick an image, rotate / crop it, send it to /api/recognize,
// then hand the draft DFA (plus the photo and what to review) back to the app.
import { api } from "../api.js";
import { closeModal, esc, openModal, toast } from "../ui.js";

const MAX_BYTES = 8 * 1024 * 1024;
const MAX_SIDE = 1600; // downscale before upload (faster, same accuracy)
const TYPES = ["image/png", "image/jpeg", "image/webp"];

const TIPS = `
  <ul class="up-tips">
    <li>Dark pen on plain white paper, good light, no shadows.</li>
    <li>Draw states as closed circles and finals as <b>double circles</b>.</li>
    <li>Mark the start state with an arrow coming from empty space.</li>
    <li>Write each label close to the middle of its arrow, e.g. <code>a,b</code>.</li>
    <li>Take the photo straight on and crop to just the diagram.</li>
  </ul>`;

/** Opens the upload modal. onDone({dfa, uncertain, photo, width, height, radius, ocr}) */
export function openUpload(onDone) {
  const body = document.createElement("div");
  body.className = "upload";
  body.innerHTML = `
    <div class="up-pick">
      <label class="up-drop" tabindex="0">
        <input type="file" accept="image/png,image/jpeg,image/webp" hidden>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="12" cy="12" r="3.2"/><path d="M8 5l1.5-2h5L16 5"/></svg>
        <b>Choose a photo or screenshot</b>
        <span>or drop it here · PNG, JPG or WebP · up to 8 MB</span>
      </label>
      <div class="up-status" data-status></div>
      <details class="up-help" open><summary>Tips for best results</summary>${TIPS}</details>
    </div>
    <div class="up-edit" hidden>
      <div class="up-tools">
        <button class="btn btn-ghost btn-sm" data-rot="-1" title="Rotate left">⟲ Rotate</button>
        <button class="btn btn-ghost btn-sm" data-rot="1" title="Rotate right">⟳ Rotate</button>
        <button class="btn btn-ghost btn-sm" data-reset-crop disabled>Reset crop</button>
        <span class="up-hint">Drag on the image to crop to the diagram</span>
      </div>
      <div class="up-stage"><canvas></canvas><div class="up-crop" hidden></div></div>
      <div class="up-foot">
        <button class="btn btn-ghost btn-sm" data-other>Choose another image</button>
        <button class="btn btn-primary" data-read>Read the diagram →</button>
      </div>
    </div>
    <div class="up-busy" hidden><div class="spinner"></div><p>Reading your diagram…</p><span>Finding circles, arrows and labels. This takes a few seconds.</span></div>`;
  openModal("Upload a photo of a DFA", body);

  const $ = (s) => body.querySelector(s);
  const input = $("input[type=file]");
  const drop = $(".up-drop");
  const canvas = $(".up-stage canvas");
  const cropEl = $(".up-crop");
  let img = null; // the decoded image
  let rot = 0; // quarter turns clockwise
  let crop = null; // {x0,y0,x1,y1} in 0..1 of the rotated image

  // server capabilities (OpenCV / OCR)
  api
    .health()
    .then((h) => {
      const r = h.recognition;
      const el = $("[data-status]");
      if (!r) return;
      if (!r.available) {
        el.className = "up-status error";
        el.innerHTML = `Image upload isn't available on this server: ${esc(r.hint)}`;
        drop.classList.add("off");
      } else if (!r.ocr) {
        el.className = "up-status warn";
        el.innerHTML = `Text reading is off (Tesseract isn't installed), so state names and symbols will be placeholders for you to fill in. Shapes and arrows are still found.`;
      }
    })
    .catch(() => {});

  // ---------- picking
  const pick = (file) => {
    if (!file) return;
    if (!TYPES.includes(file.type))
      return toast("Please choose a PNG, JPG or WebP image.", {
        kind: "error",
      });
    if (file.size > MAX_BYTES)
      return toast(
        "That image is larger than 8 MB. Please choose a smaller one.",
        { kind: "error" },
      );
    const url = URL.createObjectURL(file);
    const im = new Image();
    im.onload = () => {
      img = im;
      rot = 0;
      crop = null;
      showEditor();
    };
    im.onerror = () =>
      toast("That file couldn't be opened as an image.", { kind: "error" });
    im.src = url;
  };
  input.addEventListener("change", () => pick(input.files[0]));
  drop.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      input.click();
    }
  });
  ["dragenter", "dragover"].forEach((ev) =>
    drop.addEventListener(ev, (e) => {
      e.preventDefault();
      drop.classList.add("over");
    }),
  );
  ["dragleave", "drop"].forEach((ev) =>
    drop.addEventListener(ev, (e) => {
      e.preventDefault();
      drop.classList.remove("over");
    }),
  );
  drop.addEventListener("drop", (e) => pick(e.dataTransfer.files[0]));

  // ---------- rotate / crop
  const rotated = () => {
    const w = img.naturalWidth,
      h = img.naturalHeight;
    const c = document.createElement("canvas");
    const turn = ((rot % 4) + 4) % 4;
    c.width = turn % 2 ? h : w;
    c.height = turn % 2 ? w : h;
    const g = c.getContext("2d");
    g.translate(c.width / 2, c.height / 2);
    g.rotate((turn * Math.PI) / 2);
    g.drawImage(img, -w / 2, -h / 2);
    return c;
  };

  function showEditor() {
    $(".up-pick").hidden = true;
    $(".up-edit").hidden = false;
    drawPreview();
  }

  function drawPreview() {
    const src = rotated();
    const maxW = Math.min(560, body.clientWidth || 560),
      maxH = 380;
    const k = Math.min(maxW / src.width, maxH / src.height, 1);
    canvas.width = Math.round(src.width * k);
    canvas.height = Math.round(src.height * k);
    canvas.getContext("2d").drawImage(src, 0, 0, canvas.width, canvas.height);
    showCrop();
  }

  function showCrop() {
    $("[data-reset-crop]").disabled = !crop;
    if (!crop) {
      cropEl.hidden = true;
      return;
    }
    cropEl.hidden = false;
    Object.assign(cropEl.style, {
      left: `${crop.x0 * canvas.width}px`,
      top: `${crop.y0 * canvas.height}px`,
      width: `${(crop.x1 - crop.x0) * canvas.width}px`,
      height: `${(crop.y1 - crop.y0) * canvas.height}px`,
    });
  }

  body.querySelectorAll("[data-rot]").forEach((b) =>
    b.addEventListener("click", () => {
      rot += Number(b.dataset.rot);
      crop = null;
      drawPreview();
    }),
  );
  $("[data-reset-crop]").addEventListener("click", () => {
    crop = null;
    showCrop();
  });
  $("[data-other]").addEventListener("click", () => {
    input.value = "";
    input.click();
  });

  let dragFrom = null;
  const rel = (e) => {
    const r = canvas.getBoundingClientRect();
    return {
      x: Math.min(Math.max((e.clientX - r.left) / r.width, 0), 1),
      y: Math.min(Math.max((e.clientY - r.top) / r.height, 0), 1),
    };
  };
  canvas.addEventListener("pointerdown", (e) => {
    dragFrom = rel(e);
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener("pointermove", (e) => {
    if (!dragFrom) return;
    const p = rel(e);
    crop = {
      x0: Math.min(dragFrom.x, p.x),
      y0: Math.min(dragFrom.y, p.y),
      x1: Math.max(dragFrom.x, p.x),
      y1: Math.max(dragFrom.y, p.y),
    };
    showCrop();
  });
  canvas.addEventListener("pointerup", () => {
    dragFrom = null;
    if (crop && (crop.x1 - crop.x0 < 0.05 || crop.y1 - crop.y0 < 0.05)) {
      crop = null;
      showCrop();
    }
  });

  // ---------- send
  $("[data-read]").addEventListener("click", async () => {
    const src = rotated();
    const c0 = crop || { x0: 0, y0: 0, x1: 1, y1: 1 };
    const sx = Math.round(c0.x0 * src.width),
      sy = Math.round(c0.y0 * src.height);
    const sw = Math.max(1, Math.round((c0.x1 - c0.x0) * src.width)),
      sh = Math.max(1, Math.round((c0.y1 - c0.y0) * src.height));
    const k = Math.min(1, MAX_SIDE / Math.max(sw, sh));
    const out = document.createElement("canvas");
    out.width = Math.round(sw * k);
    out.height = Math.round(sh * k);
    const g = out.getContext("2d");
    g.fillStyle = "#fff";
    g.fillRect(0, 0, out.width, out.height);
    g.drawImage(src, sx, sy, sw, sh, 0, 0, out.width, out.height);
    const blob = await new Promise((res) =>
      out.toBlob(res, "image/jpeg", 0.92),
    );
    const photo = out.toDataURL("image/jpeg", 0.85);

    $(".up-edit").hidden = true;
    $(".up-busy").hidden = false;
    try {
      const r = await api.recognize(blob);
      closeModal();
      onDone({ ...r, photo, width: out.width, height: out.height });
    } catch (err) {
      $(".up-busy").hidden = true;
      $(".up-edit").hidden = false;
      toast(err.message, { kind: "error", ms: 8000 });
    }
  });
}

/** Turn a recognition result into an editor DFA and its review state.
 *  The photo is scaled so its circles match the editor's state size. */
export function draftFromRecognition(r, editorRadius = 27) {
  const k = r.summary?.radius ? editorRadius / r.summary.radius : 1;
  const dfa = JSON.parse(JSON.stringify(r.dfa));
  for (const s of dfa.states) {
    s.x = Math.round(s.x * k);
    s.y = Math.round(s.y * k);
  }
  const review = {
    photo: r.photo,
    photoW: r.width * k,
    photoH: r.height * k,
    showPhoto: true,
    confirmed: false,
    ocr: r.ocr,
    doubtStates: [...r.uncertain.states],
    doubtEdges: Object.values(
      r.uncertain.edges.reduce((acc, e) => {
        const key = `e:${e.from}->${e.to}`;
        const why = [
          ...new Set([
            ...(acc[key]?.why || []),
            ...e.why.split("; ").filter(Boolean),
          ]),
        ];
        acc[key] = { from: e.from, to: e.to, key, why };
        return acc;
      }, {}),
    ),
    notes: [...r.uncertain.notes],
  };
  return { dfa, review };
}
