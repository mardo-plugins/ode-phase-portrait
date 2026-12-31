import {escape, num} from "./figure.js";

export function stats(entries) {
  return '<section>' + entries.map(([name, value]) => '<div><small>' + escape(name) + '</small><b>' +
    escape(typeof value === "number" ? num(value, 6) : value) + '</b></div>').join("") + '</section>';
}

export function table(title, rows, headers = []) {
  const cell = v => '<td>' + escape(typeof v === "number" ? num(v, 6) : v) + '</td>';
  const limited = rows.length > 12 || rows[0].length > 8;
  const body = rows.slice(0, 12).map(row => '<tr>' + row.slice(0, 8).map(cell).join("") + '</tr>');
  return '<h3>' + escape(title) + (limited ? " · preview" : "") + '</h3><table>' +
    (headers.length ? '<thead><tr>' + headers.slice(0, 8).map(cell).join("") + '</tr></thead>' : "") +
    '<tbody>' + body.join("") + '</tbody></table>';
}

// Static report. Native scrolling needs no listeners, scripts or DOM updates.
function report(name, body) {
  return '<style>.report{font:14px var(--mardo-font,system-ui);color:var(--mardo-text);padding:20px;' +
    'max-height:76vh;overflow:auto;width:min(760px,85vw);box-sizing:border-box;line-height:1.45}' +
    '.report h2{font-size:22px;margin:0 0 12px}.report h3{font-size:14px;margin:22px 0 6px}' +
    '.report section{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:12px;margin:12px 0}' +
    '.report section div{border-top:2px solid #388f89;padding-top:6px}.report small{color:var(--mardo-muted);display:block}' +
    '.report b{font-size:17px;font-variant-numeric:tabular-nums}.report svg{width:100%;height:auto;margin-top:16px;border-radius:8px}' +
    '.report table{border-collapse:collapse;width:100%;font:12px var(--mardo-mono,monospace)}' +
    '.report td{padding:5px 8px;text-align:right;border-bottom:1px solid var(--mardo-border)}' +
    '.report thead{color:var(--mardo-muted)}.report p{overflow-wrap:anywhere}</style>' +
    '<article class="report"><h2>' + escape(name) + '</h2>' + body + '</article>';
}

function currentBlock(doc, languages) {
  const [caret] = doc.selection();
  const block = doc.codeBlocks().find(({lang, at}) =>
    languages.includes(lang?.toLowerCase()) && at[0] <= caret && caret <= at[1]);
  if (!block) throw Error("Place the cursor inside a " + languages.join(", ") + " block.");
  if (block.at[1] - block.at[0] > 65536) throw Error("This block exceeds 65,536 UTF-16 units.");
  const lines = doc.readText({range: block.at}).trim().split(/\r\n?|\n/);
  // Accept both the entire fence and a host-provided body range.
  if (/^(?:\x60{3,}|~{3,})/.test(lines[0])) lines.shift();
  if (/^(?:\x60{3,}|~{3,})$/.test(lines[lines.length - 1]?.trim())) lines.pop();
  return {lang: block.lang.toLowerCase(), source: lines.join("\n")};
}

export function studio({mardo, doc}, {name, prefix, actions, languages, analyze}) {
  let scene = [], generation = 0;
  function clear() { generation++; scene = []; }
  return {
    on: {
      async command({command, editor}) {
        if (editor !== doc.id || !actions.some(action => command === prefix + "." + action)) return;
        clear();
        const request = generation;
        const window = mardo.editorInfo({editor: doc.id})?.window;
        if (!window || mardo.editorInfo({editor: doc.id})?.capped) return;
        function show(html) {
          if (request !== generation || mardo.editorInfo({editor: doc.id})?.window !== window ||
              mardo.editorInfo({editor: doc.id})?.capped) return;
          scene = [{kind: "html", id: prefix + "-" + request,
            at: {window, place: "modal"}, html: report(name, html)}];
        }
        try {
          const block = currentBlock(doc, languages);
          const deadline = Date.now() + 32;
          const check = () => {
            if (Date.now() >= deadline) throw Error("Calculation reached the editor time limit. Reduce the problem size.");
          };
          const result = analyze(block, command.slice(prefix.length + 1), check);
          if (result.html) return show(result.html);
          check();
          const text = result.svg ?? JSON.stringify(result.data, (_, v) => v === Infinity ? "Infinity" : v);
          if (!text || text.length > 1000000) throw Error("Export too large. Reduce the problem size.");
          const ok = await mardo.clipboard({mode: "write", text});
          if (!ok) throw Error("Clipboard write failed.");
          show("<p>Copied " + (result.svg ? "SVG figure" : "JSON results") + " to the clipboard.</p>");
        } catch (error) {
          show("<p>" + escape(error?.message ?? error) + "</p>");
        }
      },
      dismiss({id}) { if (scene[0]?.id === id) clear(); },
      pause({edits}) { if (edits?.length) clear(); }
    },
    onRender() { return scene; },
    onUnload: clear
  };
}
