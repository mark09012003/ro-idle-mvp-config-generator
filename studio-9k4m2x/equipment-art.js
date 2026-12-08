const OFFICIAL_ORIGIN = "https://ro-idle.app";
const ART_FIELDS = ["iconUrl", "imageUrl", "icon", "image"];
const SVG_NS = "http://www.w3.org/2000/svg";

// The official pack currently contains no image URLs; if it grows them, only
// same-origin HTTPS artwork is accepted and every failure keeps this fallback.
const SLOT_SHAPES = {
  headTop: ["M9 29 11 19 15 22 20 12 25 22 31 16 35 29Z", "M11 31h24"],
  headMid: ["M9 20h8l3 3h8l3-3h8v9h-8l-3-3h-8l-3 3H9Z", "M18 22v5m12-5v5"],
  headLow: ["M12 19h24l-3 12-9 5-9-5Z", "M17 25h14"],
  weapon: ["M13 34 31 13l4 4-21 18Z", "m11 36 4-4m14-17 3-3m-6 7 3 3"],
  shield: ["M24 10 36 15v9c0 8-5 13-12 17-7-4-12-9-12-17v-9Z", "m18 24 4 4 9-10"],
  armor: ["m17 12 7-3 7 3 8 6-5 7-3-2v15H17V23l-3 2-5-7Z", "M20 13v6h8v-6"],
  garment: ["M17 12 24 9l7 3 9 9-7 5-4-5v17H19V21l-4 5-7-5Z", "M24 13v26"],
  shoes: ["M12 12h10v13l7 5 8 2v5H12Z", "M20 29h11"],
  accessory1: ["M24 12a12 12 0 1 0 0 24 12 12 0 1 0 0-24Z", "M24 18v12m-6-6h12"],
  accessory2: ["M24 11 27 20 36 23 27 26 24 35 21 26 12 23 21 20Z", "M24 16v14"],
};

function isOfficialImageUrl(value) {
  if (typeof value !== "string" || !value.trim()) return null;
  const raw = value.trim();
  if (!raw.startsWith("/") && !raw.startsWith("https://")) return null;
  try {
    const url = new URL(raw, OFFICIAL_ORIGIN);
    return url.protocol === "https:" && url.origin === OFFICIAL_ORIGIN ? url.href : null;
  } catch {
    return null;
  }
}

export function resolveEquipmentArtwork(item) {
  for (const field of ART_FIELDS) {
    const url = isOfficialImageUrl(item?.[field]);
    if (url) return {kind: "official", url};
  }
  return {kind: "placeholder", url: null};
}

function makePlaceholder(slot) {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 48 48");
  svg.setAttribute("focusable", "false");
  svg.setAttribute("aria-hidden", "true");
  const [shape, detail] = SLOT_SHAPES[slot] ?? SLOT_SHAPES.armor;
  for (const d of [shape, detail]) {
    const path = document.createElementNS(SVG_NS, "path");
    path.setAttribute("d", d);
    svg.append(path);
  }
  return svg;
}

export function createEquipmentArtwork(slot, item = null, className = "gear-slot-art") {
  const artwork = document.createElement("span");
  artwork.className = className;
  const source = resolveEquipmentArtwork(item);
  artwork.dataset.artwork = source.kind;
  if (source.url) {
    const image = document.createElement("img");
    image.alt = "";
    image.loading = "lazy";
    image.decoding = "async";
    image.referrerPolicy = "no-referrer";
    image.addEventListener("error", () => {
      artwork.dataset.artwork = "placeholder";
      image.remove();
      artwork.append(makePlaceholder(slot));
    }, {once: true});
    image.src = source.url;
    artwork.append(image);
  } else {
    artwork.append(makePlaceholder(slot));
  }
  return artwork;
}
