// Fixed paper colors keep SVG exports legible independent of the editor theme.
export const colors = ["#117c77", "#b34928", "#495db5", "#a33f7a", "#95700a",
  "#497c36", "#7544a9", "#156590", "#935653", "#405e69"];
export const ink = "#172f43", muted = "#52697c", grid = "#dbe5eb";

export function escape(value) {
  // Unicode mode drops lone surrogates while retaining valid astral characters.
  return String(value).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\ud800-\udfff\ufffe\uffff]/gu, "")
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&apos;");
}

export function num(x, digits = 5) {
  if (!Number.isFinite(x)) return x === Infinity ? "∞" : "—";
  const rounded = x.toPrecision(digits);
  return Number.isFinite(Number(rounded)) ? String(Number(rounded)) : rounded;
}

export function px(x) {
  if (!Number.isFinite(x)) throw Error("Non-finite plot coordinate. Check the data range.");
  return Number(x.toFixed(2));
}

export function line(x, y, a, b, color = grid, width = 1, extra = "") {
  return '<path d="M' + px(x) + ' ' + px(y) + 'L' + px(a) + ' ' + px(b) +
    '" stroke="' + color + '" stroke-width="' + width + '" ' + extra + '/>';
}

export function text(x, y, label, anchor = "start", size = 13, color = muted, weight = 400) {
  return '<text x="' + px(x) + '" y="' + px(y) + '" fill="' + color + '" font-size="' +
    size + '" font-weight="' + weight + '" text-anchor="' + anchor + '">' + escape(label) + '</text>';
}

export function circle(x, y, r, color, title = "") {
  return '<circle cx="' + px(x) + '" cy="' + px(y) + '" r="' + r + '" fill="' + color +
    '" stroke="#fff" stroke-width="1.2">' + (title ? '<title>' + escape(title) + '</title>' : "") + '</circle>';
}

export function arrow(x, y, dx, dy, color, size = 8) {
  const length = Math.hypot(dx, dy);
  if (!length) return "";
  const u = size * (dx / length), v = size * (dy / length);
  return '<path d="M' + px(x) + ' ' + px(y) + 'l' + px(-u + v * .45) + ' ' + px(-v - u * .45) +
    'l' + px(-v * .9) + ' ' + px(u * .9) + 'Z" fill="' + color + '"/>';
}

export function figure(title, subtitle, tag, content) {
  return '<svg xmlns="http://www.w3.org/2000/svg" version="1.1" width="760" height="470" viewBox="0 0 760 470">' +
    '<title>' + escape(title) + '</title><desc>' + escape(subtitle) + '</desc>' +
    '<rect width="760" height="470" fill="#fff"/><g font-family="Helvetica Neue,Arial,sans-serif">' +
    line(28, 24, 28, 60, colors[0], 4) + text(42, 38, title, "start", 22, ink, 700) +
    text(42, 60, subtitle) + text(732, 36, tag, "end", 12, colors[0], 700) +
    line(28, 77, 732, 77) + content + '</g></svg>';
}
