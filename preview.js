const out = document.getElementById("out");

// Clipboard HTML can come from any page the user visited, and it lands on an
// extension page. MV3's CSP already blocks inline scripts and on* handlers;
// this also strips javascript: URLs, which CSP does not cover. DOMParser does
// not execute scripts or fetch subresources, so nothing runs before the strip.
function sanitize(html) {
  const doc = new DOMParser().parseFromString(html, "text/html");
  doc.querySelectorAll("script,style,iframe,object,embed,link,meta,form").forEach(n => n.remove());
  for (const el of doc.querySelectorAll("*")) {
    for (const { name, value } of [...el.attributes]) {
      if (name.startsWith("on") || /^\s*javascript:/i.test(value)) el.removeAttribute(name);
    }
  }
  return doc.body.innerHTML;
}

// Richest flavor wins: a web-page copy usually carries all three at once.
function pick(types) {
  return types.find(t => t === "text/html")
    || types.find(t => t.startsWith("image/"))
    || types.find(t => t === "text/plain");
}

// Printing before images decode gives blank or clipped output. Remote images in
// pasted HTML can also never arrive, so cap the wait.
// ponytail: fixed 3s cap, make it adaptive only if slow images actually bite.
function imagesReady(root) {
  const pending = [...root.querySelectorAll("img")]
    .filter(img => !img.complete)
    .map(img => new Promise(done => { img.onload = img.onerror = done; }));
  if (!pending.length) return Promise.resolve();
  return Promise.race([
    Promise.all(pending),
    new Promise(done => setTimeout(done, 3000)),
  ]);
}

async function render() {
  let items;
  try {
    items = await navigator.clipboard.read();
  } catch (e) {
    out.textContent = `Could not read the clipboard (${e.name}). Click Paste to try again.`;
    return;
  }

  for (const item of items) {
    const type = pick(item.types);
    if (!type) continue;
    const blob = await item.getType(type);

    if (type === "text/html") {
      const div = document.createElement("div");
      div.innerHTML = sanitize(await blob.text());
      out.replaceChildren(div);
    } else if (type.startsWith("image/")) {
      const img = document.createElement("img");
      img.src = URL.createObjectURL(blob);
      out.replaceChildren(img);
    } else {
      const pre = document.createElement("pre");
      pre.textContent = await blob.text();
      out.replaceChildren(pre);
    }

    await imagesReady(out);
    window.print();
    return;
  }

  out.textContent = "Clipboard is empty, or holds nothing printable.";
}

document.getElementById("paste").addEventListener("click", render);
document.getElementById("print").addEventListener("click", () => window.print());

function demo() {
  const log = [];
  const check = (name, cond) => {
    console.assert(cond, name);
    log.push(`${cond ? "PASS" : "FAIL"}  ${name}`);
  };

  check("strips <script>", !/script|alert/i.test(sanitize('<p>hi</p><script>alert(1)<\/script>')));
  check("strips on* handlers", !/onerror/i.test(sanitize('<img src="x" onerror="alert(1)">')));
  check("strips javascript: hrefs", !/javascript:/i.test(sanitize('<a href="javascript:alert(1)">x</a>')));
  check("strips <iframe>", !/iframe/i.test(sanitize('<iframe src="//evil"></iframe>')));
  check("keeps bold", /<b>hi<\/b>/.test(sanitize("<b>hi</b>")));
  check("keeps tables", /<td>/.test(sanitize("<table><tr><td>1</td></tr></table>")));
  check("keeps real links", /https:\/\/example\.com/.test(sanitize('<a href="https://example.com">x</a>')));
  check("keeps image src", /src="pic\.png"/.test(sanitize('<img src="pic.png">')));

  check("html beats image and text", pick(["text/plain", "image/png", "text/html"]) === "text/html");
  check("image beats text", pick(["text/plain", "image/png"]) === "image/png");
  check("text is the fallback", pick(["text/plain"]) === "text/plain");
  check("unknown types give nothing", pick(["application/octet-stream"]) === undefined);

  const pre = document.createElement("pre");
  pre.textContent = log.join("\n") + `\n\n${log.filter(l => l.startsWith("FAIL")).length} failed of ${log.length}`;
  out.replaceChildren(pre);
}

if (location.search.includes("test=1")) demo();
else render();
