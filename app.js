const $ = (id) => document.getElementById(id),
  id = () => crypto.randomUUID(),
  types = ["知识", "任务", "实践", "问题", "决策", "复盘", "资料"],
  e = (x) =>
    String(x ?? "")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;"),
  B = (title, action, c = "") =>
    '<button type=button class="' +
    c +
    '" onclick="' +
    e(action) +
    '">' +
    e(title) +
    "</button>",
  P = (t, a) => B(t, a, "plain"),
  num = (i) => String(i + 1).padStart(2, "0");
let data = [],
  cur = data[0]?.id || "home",
  q = "",
  timer;
const current = () => data.find((x) => x.id === cur),
  show = (t) => {
    $("msg").textContent = t;
    clearTimeout(timer);
    timer = setTimeout(() => ($("msg").textContent = ""), 2900);
  };
let disk,
  last,
  writing = Promise.resolve(),
  dirty = false,
  version = 0,
  ref;
const permission = { mode: "readwrite" };
function pointer(value) {
  return new Promise((resolve, reject) => {
    let req = indexedDB.open("taili-share-v1-" + location.pathname + "", 1);
    req.onupgradeneeded = () => req.result.createObjectStore("ref");
    req.onerror = reject;
    req.onsuccess = () => {
      let db = req.result,
        store = db
          .transaction("ref", value ? "readwrite" : "readonly")
          .objectStore("ref"),
        op = value ? store.put(value, "file") : store.get("file");
      op.onsuccess = () => resolve(op.result);
      op.onerror = reject;
      db.close();
    };
  });
}
function statusText(t) {
  $("disk").textContent = t;
}
async function connect(h) {
  try {
    if (!h) [h] = await showOpenFilePicker({ multiple: false });
    if (h.name !== "学习记录.json")
      throw Error("请选择解压文件夹里的 学习记录.json");
    if (
      (await h.queryPermission(permission)) !== "granted" &&
      (await h.requestPermission(permission)) !== "granted"
    )
      throw Error("需要允许编辑所选文件");
    let raw = await (await h.getFile()).text(),
      x = JSON.parse(raw);
    if (x === null) {
      throw Error("请选择分享版中的学习记录文件");
    } else {
      validate(x);
      data = x;
      go(data[0]?.id || "home");
    }
    disk = h;
    last = raw;
    pointer(h).catch(() => {});
    $("welcome").hidden = true;
    $("nav").inert = $("workspace").inert = false;
    statusText("● 已连接 · 学习记录.json");
  } catch (err) {
    if (err.name !== "AbortError") alert(err.message);
  }
}
function save() {
  let y = scrollY,
    left = document.querySelector(".strip")?.scrollLeft;
  render();
  scrollTo(0, y);
  if (left && document.querySelector(".strip"))
    document.querySelector(".strip").scrollLeft = left;
  let v = ++version,
    raw = JSON.stringify(data, null, 2);
  dirty = true;
  statusText("正在保存…");
  writing = writing
    .then(async () => {
      if (v !== version) return;
      if ((await (await disk.getFile()).text()) !== last)
        throw Error(
          "文件已被其他窗口或助手修改。请导出当前副本，再刷新读取磁盘，避免覆盖。",
        );
      let w = await disk.createWritable();
      await w.write(raw);
      await w.close();
      last = raw;
      if (v === version) {
        dirty = false;
        statusText(
          "✓ 已写入 学习记录.json · " + new Date().toLocaleTimeString(),
        );
      }
    })
    .catch((err) => {
      statusText("未保存 · 请导出备份");
      alert("磁盘保存失败。" + err.message);
    });
}
window.addEventListener("beforeunload", (ev) => {
  if (dirty) {
    ev.preventDefault();
    ev.returnValue = "";
  }
});
async function init() {
  render();
  $("nav").inert = $("workspace").inert = true;

  try {
    ref = await pointer();
    if (ref) {
      $("resume").hidden = false;
      if ((await ref.queryPermission(permission)) === "granted")
        await connect(ref);
    }
  } catch {}
}
function fold(pid, nid) {
  let n = data.find((p) => p.id === pid).r.find((n) => n.id === nid);
  n.fold = !n.fold;
  save();
}
function clean(html) {
  let t = document.createElement("template");
  t.innerHTML = String(html);
  for (let el of [...t.content.querySelectorAll("*")]) {
    if (el.tagName === "IMG" && safeImage(el.getAttribute("src") || "")) {
      let pic = document.createElement("img");
      pic.src = el.getAttribute("src");
      pic.alt = "笔记插图";
      el.replaceWith(pic);
      continue;
    }
    if (
      ![
        "B",
        "I",
        "U",
        "EM",
        "STRONG",
        "SPAN",
        "S",
        "STRIKE",
        "FONT",
        "DIV",
        "P",
        "BR",
        "MARK",
      ].includes(el.tagName) ||
      el.namespaceURI !== "http://www.w3.org/1999/xhtml"
    ) {
      el.replaceWith(document.createTextNode(el.textContent));
      continue;
    }
    let style = el.style,
      size = el.getAttribute("size"),
      css = [
        "fontWeight",
        "fontStyle",
        "textDecorationLine",
        "backgroundColor",
        "fontSize",
      ].map((k) => [k, style[k]]);
    for (let a of [...el.attributes]) el.removeAttribute(a.name);
    if (el.tagName === "FONT" && /^[1-7]$/.test(size))
      el.setAttribute("size", size);
    for (let [k, v] of css) if (v && !/var|url/i.test(v)) el.style[k] = v;
  }
  return t.innerHTML;
}
function formatted(n) {
  return n?.rich && n.plain === n.body ? clean(n.rich) : e(n?.body);
}
function fmt(cmd, v) {
  $("body").focus();
  document.execCommand(cmd, false, v);
}
// 排序仅调整当前阶段的槽位，其他阶段的索引保持不变。
function reorder(source, target) {
  const p = current(),
    a = p.r.find((n) => n.id === source),
    b = p.r.find((n) => n.id === target);
  if (!a || !b || a === b || a.s !== b.s) return;
  const list = p.r.filter((n) => n.s === a.s),
    from = list.indexOf(a),
    to = list.indexOf(b);
  list.splice(from, 1);
  list.splice(to, 0, a);
  let i = 0;
  p.r = p.r.map((n) => (n.s === a.s ? list[i++] : n));
  save();
}
function sorting(p, n) {
  const list = p.r.filter((t) => t.s === n.s),
    pos = list.indexOf(n);
  const arrow = (d, label) => {
    let other = list[pos + d];
    return (
      '<button type="button" class="plain" title="' +
      label +
      '" aria-label="' +
      label +
      '" ' +
      (other
        ? "onclick=\"reorder('" + n.id + "','" + other.id + "')\""
        : "disabled") +
      ">" +
      (d < 0 ? "←" : "→") +
      "</button>"
    );
  };
  return (
    '<span class="sort"><span draggable="true" title="拖到同流程另一张卡片上" class="grip">⠿</span>' +
    arrow(-1, "前移") +
    arrow(1, "后移") +
    "</span>"
  );
}
let dragging;
document.addEventListener("dragstart", (ev) => {
  if (ev.target.matches(".grip")) {
    dragging = ev.target.closest("article").dataset.id;
    ev.dataTransfer.setData("text/plain", dragging);
    ev.dataTransfer.effectAllowed = "move";
  }
});
function clearDrag() {
  document.querySelectorAll(".over").forEach((x) => x.classList.remove("over"));
}
document.addEventListener("dragover", (ev) => {
  if (!dragging) return;
  clearDrag();
  const el = ev.target.closest("article");
  if (
    el &&
    el.dataset.stage === current().r.find((x) => x.id === dragging)?.s
  ) {
    ev.preventDefault();
    el.classList.add("over");
  }
});
document.addEventListener("dragend", () => {
  dragging = null;
  clearDrag();
});
document.addEventListener("drop", (ev) => {
  if (!dragging) return;
  ev.preventDefault();
  const el = ev.target.closest("article");
  clearDrag();
  if (el) reorder(dragging, el.dataset.id);
  dragging = null;
});

// 只保留本地生成的静态位图，不加载远程图片。
const safeImage = (src) =>
  /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+=*$/.test(src);
let imageBusy = false;
function rememberCursor() {
  const sel = getSelection(),
    box = $("body");
  return sel.rangeCount &&
    box.contains(sel.anchorNode) &&
    box.contains(sel.focusNode)
    ? sel.getRangeAt(0).cloneRange()
    : null;
}
function pickImage() {
  const range = rememberCursor(),
    f = document.createElement("input");
  f.type = "file";
  f.accept = "image/jpeg,image/png,image/webp";
  f.multiple = true;
  f.onchange = () => insertImages([...f.files], range);
  f.click();
}
async function insertImages(files, range = rememberCursor()) {
  if (imageBusy) return;
  const box = $("body"),
    msg = $("imageStatus");
  imageBusy = true;
  msg.textContent = "正在处理图片…";
  try {
    for (const file of files) {
      if (
        !["image/jpeg", "image/png", "image/webp"].includes(file.type) ||
        file.size > 20 * 1024 * 1024
      )
        throw Error("请选择 20 MB 以内的 PNG、JPEG 或 WebP 图片。");
      const img = await createImageBitmap(file);
      const scale = Math.min(1, 1920 / Math.max(img.width, img.height));
      const c = document.createElement("canvas");
      c.width = Math.max(1, Math.round(img.width * scale));
      c.height = Math.max(1, Math.round(img.height * scale));
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      img.close();
      const src = c.toDataURL("image/webp", 0.9);
      if (box !== $("body") || !$("modal").open) return;
      box.focus();
      const sel = getSelection();
      sel.removeAllRanges();
      if (!range || !box.contains(range.commonAncestorContainer)) {
        range = document.createRange();
        range.selectNodeContents(box);
        range.collapse(false);
      }
      sel.addRange(range);
      if (!document.execCommand("insertImage", false, src))
        throw Error("插图失败，请点击正文再试。");
      range = rememberCursor();
    }
  } catch (err) {
    alert(err.message);
  } finally {
    imageBusy = false;
    msg.textContent = "可粘贴截图 · 点击正文图片可移除";
  }
}
document.addEventListener("paste", (ev) => {
  if (!ev.target.closest("#body")) return;
  ev.preventDefault();
  const images = [...ev.clipboardData.files];
  if (images.length) insertImages(images);
  else fmt("insertText", ev.clipboardData.getData("text/plain"));
});
document.addEventListener("click", (ev) => {
  if (ev.target.matches("#body img") && confirm("移除这张图片？"))
    ev.target.remove();
  if (ev.target.matches(".body img")) {
    $("light").src = ev.target.src;
    $("zoom").showModal();
  }
});
const palette = [
  ["柠檬黄", "#fff19c"],
  ["薄荷绿", "#aaf0c8"],
  ["蜜桃橙", "#ffd4a3"],
  ["樱花粉", "#ffc4d9"],
  ["雾霾蓝", "#bddfff"],
  ["丁香紫", "#dacaff"],
  ["湖水青", "#9fe8ea"],
  ["燕麦色", "#eadcc7"],
];
function editor(n) {
  const colors = palette
    .map(
      ([name, color]) =>
        '<button type="button" class="swatch" aria-label="' +
        name +
        '" title="' +
        name +
        '" style="background:' +
        color +
        "\" onclick=\"fmt('hiliteColor','" +
        color +
        "')\"></button>",
    )
    .join("");
  const tools = [
    ["加粗", "bold"],
    ["斜体", "italic"],
    ["下划线", "underline"],
    ["删除线", "strikeThrough"],
    ["小", "fontSize", "2"],
    ["标准", "fontSize", "3"],
    ["大", "fontSize", "5"],
    ["特大", "fontSize", "6"],
    ["清除格式", "removeFormat"],
  ]
    .map(([t, c, v]) => B(t, "fmt('" + c + "','" + (v || "") + "')"))
    .join("");
  return (
    '<div onmousedown="event.preventDefault()"><div class="line tools">' +
    tools +
    '</div><div class="line inks"><small>荧光笔</small>' +
    colors +
    B("＋ 图片", "pickImage()") +
    "</div></div><div id=body role=textbox contenteditable=true>" +
    formatted(n) +
    "</div><small id=imageStatus>可粘贴截图 · 点击正文图片可移除</small><br>"
  );
}
document.addEventListener("drop", (ev) => {
  if (ev.target.closest("#body")) ev.preventDefault();
});

function validate(x) {
  let ids = new Set(),
    str = (v) => typeof v === "string",
    valid = (o) =>
      str(o.id) &&
      /^[a-f0-9-]{36}$/.test(o.id) &&
      !ids.has(o.id) &&
      ids.add(o.id);
  if (
    !x.every(
      (p) =>
        valid(p) &&
        str(p.name) &&
        str(p.goal) &&
        p.s.every((s) => valid(s) && str(s.name)) &&
        p.r.every(
          (n) =>
            valid(n) &&
            p.s.some((s) => s.id === n.s) &&
            Number.isInteger(n.k) &&
            types[n.k] &&
            str(n.title) &&
            str(n.body),
        ),
    )
  )
    throw Error();
}

function go(v) {
  cur = v;
  q = $("search").value = "";
  render();
  scrollTo(0, 0);
}
function stat(r) {
  let t = r.filter((n) => n.k === 1),
    d = t.filter((n) => n.done).length;
  return (
    "<div class=line><b>" +
    d +
    " / " +
    t.length +
    " 项完成</b><small> · " +
    (r.length - t.length) +
    ' 条笔记</small></div><progress value="' +
    d +
    '" max="' +
    (t.length || 1) +
    '"></progress>'
  );
}

function card(p, n, context = false) {
  return (
    '<article data-id="' +
    n.id +
    '" data-stage="' +
    n.s +
    '"><header class="line between"><span class="tag t' +
    n.k +
    '">' +
    types[n.k] +
    "</span>" +
    (n.k === 1
      ? '<input type=checkbox aria-label="标记完成" ' +
        (n.done ? "checked" : "") +
        " onchange=\"toggle('" +
        p.id +
        "','" +
        n.id +
        "')\">"
      : "") +
    (context ? "" : sorting(p, n)) +
    P(n.fold ? "展开 ▾" : "折叠 ▴", "fold('" + p.id + "','" + n.id + "')") +
    '</header><h3 class="' +
    (n.done ? "done" : "") +
    '">' +
    e(n.title) +
    "</h3>" +
    (n.fold ? "" : "<div class=body>" + formatted(n) + "</div>") +
    '<footer class="line between"><small>' +
    e(n.date) +
    "</small>" +
    P("编辑", "note('" + p.id + "','" + n.s + "','" + n.id + "')") +
    "</footer>" +
    (context
      ? P(
          p.name + " / " + p.s.find((s) => s.id === n.s).name,
          "jump('" + p.id + "','" + n.s + "')",
        )
      : "") +
    "</article>"
  );
}
function phaseFold(i) {
  let s = current().s[i];
  s.closed = !s.closed;
  save();
}
function foldAll(v) {
  current().s.forEach((s) => (s.closed = v));
  save();
}
function reveal(s) {
  let t = current().s.find((x) => x.id === s);
  if (t.closed) {
    t.closed = false;
    save();
  }
  $(s).scrollIntoView({ behavior: "smooth" });
}
function jump(pid, s) {
  go(pid);
  if (current().s.find((x) => x.id === s).closed) {
    reveal(s);
    return;
  }
  $(s).scrollIntoView({ behavior: "smooth" });
}
function toggle(pid, nid) {
  let n = data.find((p) => p.id === pid).r.find((n) => n.id === nid);
  n.done = !n.done;if(n.done){party=pid;setTimeout(()=>{party="";repaintBuddy()},1600)}
  n.date = new Date().toLocaleString();
  save();
}
function render() {
  let p = current(),
    h = "",
    nav = (v, t) => B(t, "go('" + v + "')", cur === v && !q ? "active" : "");
  $("nav").innerHTML =
    "<div class=\"brand\"><svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 18 16\" width=\"18\" height=\"16\" aria-hidden=\"true\"><path fill=\"#E7C07C\" fill-rule=\"evenodd\" d=\"M0 0H18V16H0Z M15 1V15H3Z\"/></svg>苔厘<span class=\"version\">v1.0.0</span></div>" +
    nav("home", "⌂　项目总览") +
    nav("notes", "◇　全部笔记") +
    nav("tasks", "☐　待办任务") +
    "<small>我的项目</small>" +
    data.map((x) => nav(x.id, "·　" + x.name)).join("") +
    B("＋ 新建项目", "projectForm()") +
    "<small>数据管理</small>" +
    B("↓　导出备份", "backup()") +
    B("↑　恢复备份", "$('file').click()") +
    "<small>保存到本地文件。外部更新后请刷新读取。</small>";
  if (q || cur === "notes" || cur === "tasks") {
    let cards = data.flatMap((x) =>
      x.r
        .filter((n) =>
          q
            ? [
                x.name,
                x.s.find((s) => s.id === n.s).name,
                n.title,
                n.body,
                types[n.k],
              ]
                .join(" ")
                .toLowerCase()
                .includes(q)
            : cur === "notes"
              ? n.k !== 1
              : n.k === 1 && !n.done,
        )
        .map((n) => card(x, n, true)),
    );
    h =
      "<div class=hero><h2>" +
      (q ? "搜索结果" : cur === "notes" ? "全部笔记" : "待办任务") +
      " · " +
      cards.length +
      "</h2></div><div class=grid>" +
      cards.join("") +
      "</div>";
  } else if (!p) {
    h =
      "<div class=hero><h1>我的项目</h1>" +
      stat(data.flatMap((x) => x.r)) +
      "</div><div class=grid>" +
      data
        .map(
          (x) =>
            "<button class=panel onclick=\"go('" +
            x.id +
            "')\"><h3>" +
            e(x.name) +
            " ↗</h3><p>" +
            e(x.goal) +
            "</p>" +
            stat(x.r) +
            "</button>",
        )
        .join("") +
      B("＋ 新建项目", "projectForm()", "panel") +
      "</div>";
  } else {
    h =
      "<section class=hero>" +buddy(p)+
      "<div class=intro><div class=eyebrow>项目空间　/　" +
      p.s.length +
      " 个阶段</div><h1>" +
      e(p.name) +
      "</h1><p>" +
      e(p.goal) +
      "</p>" +
      stat(p.r) +
      '</div></section><div class="line between"><h2>项目流程</h2><div>' +
      P("全部折叠", "foldAll(true)") +
      P("全部展开", "foldAll(false)") +
      P("项目设置", "projectForm(true)") +
      B("＋ 添加流程", "stage()") +
      "</div></div><div class=strip>" +
      p.s
        .map((s, i) => B(num(i) + " " + s.name, "reveal('" + s.id + "')"))
        .join("") +
      "</div>";
    p.s.forEach((s, i) => {
      let a = p.r.filter((n) => n.s === s.id);
      h +=
        '<section id="' +
        s.id +
        '" class="phase ' +
        (s.closed ? "compact" : "") +
        '"><div class="line between"><h2><button class="line phaseTitle" aria-expanded="' +
        !s.closed +
        '" onclick="phaseFold(' +
        i +
        ')"><span>' +
        (s.closed ? "▸" : "▾") +
        "</span><span class=num>" +
        num(i) +
        "</span>" +
        e(s.name) +
        "<small>" +
        a.length +
        " 条</small></button></h2>";
      if (s.closed) {
        h += "</div></section>";
        return;
      }
      h +=
        "<div>" +
        (i ? P("↑", "move(" + i + ",-1)") : "") +
        (i < p.s.length - 1 ? P("↓", "move(" + i + ",1)") : "") +
        P("编辑", "stage(" + i + ")") +
        B("＋ 记录", "note('" + p.id + "','" + s.id + "')") +
        "</div></div></section><div class=grid>" +
        (a.map((n) => card(p, n)).join("") ||
          "<div class=panel>点击「＋ 记录」，把这一步的知识、任务和实践留在这里。</div>") +
        "</div>";
    });
  }
  $("view").innerHTML = h;
}
$("search").oninput = (ev) => {
  q = ev.target.value.trim().toLowerCase();
  render();
};
function move(i, d) {
  let a = current().s;
  a.splice(i + d, 0, a.splice(i, 1)[0]);
  save();
}
function dialog(title, fields, submit, del) {
  $("form").innerHTML =
    "<h2>" +
    title +
    "</h2>" +
    fields +
    '<div class="line between">' +
    (del ? B("删除", "removeItem()", "plain red") : "") +
    P("取消", "$('modal').close()") +
    "<button class=primary>保存</button></div>";
  window.removeItem = () => {
    if (confirm("确定删除这项内容？删除后无法撤销。")) {
      del();
      $("modal").close();
      save();
    }
  };
  $("form").onsubmit = (ev) => {
    ev.preventDefault();
    if (imageBusy) return alert("请等待图片处理完成");
    let f = new FormData(ev.target);
    if (!f.get("name").trim()) return;if(f.get("pet")==="6"&&!custom)return alert("请先上传一张图片");
    let y = scrollY;
    submit(f);
    $("modal").close();
    save();
    if (title === "添加流程") requestAnimationFrame(() => scrollTo(0, y));
  };
  $("modal").showModal();
}
const field = (t, v) =>
  "<label>" +
  t +
  '<input name=name required maxlength=120 value="' +
  e(v) +
  '"></label>';
const duckArt="<svg viewBox=\"0 0 240 190\"><circle cx=\"133\" cy=\"94\" r=\"86\" fill=\"#fff9e9\" opacity=\".6\"/><ellipse cx=\"124\" cy=\"169\" rx=\"85\" ry=\"8\" fill=\"#31594e\" opacity=\".12\"/><g stroke=\"#24493e\" stroke-width=\"4\" stroke-linejoin=\"round\"><path d=\"M102 125v34H78q-9 0-9 9h46v-43M154 125v34h-16q-10 0-10 9h40v-43\" fill=\"#efaa42\"/><path d=\"M86 84Q67 143 139 141Q193 140 207 78l-38 19-46-17Z\" fill=\"#fffdf5\"/><path d=\"M130 106q22-13 43 2-21 33-43 10Z\" fill=\"#b6d9c5\"/><rect x=\"55\" y=\"28\" width=\"90\" height=\"69\" rx=\"26\" fill=\"#fdfdf5\"/><path d=\"M58 64L26 75q-2 15 37 10Z\" fill=\"#f5b445\"/><circle cx=\"86\" cy=\"57\" r=\"9\" fill=\"#214839\"/><circle cx=\"88\" cy=\"54\" r=\"3\" fill=\"white\" stroke=\"none\"/><circle cx=\"133\" cy=\"67\" r=\"14\" fill=\"#accfb9\"/><path d=\"M134 53V22\"/><circle cx=\"134\" cy=\"20\" r=\"6\" fill=\"#f3ae40\"/></g></svg>";
const pets=['机械鸭','小猫','垂耳兔','机器人','小青蛇','水獭'];
let custom='',resting=false,restTimer,party='';
function face(i,asleep){
 const fur=['','#ffc485','#fffcf0','#b9dbce','#addb99','#cc9874'][i];
 const ears=['','M65 85L64 28Q64 19 75 26L104 49H139L170 25Q179 21 178 31L177 85','M76 53Q43 36 41 91Q35 130 62 111L82 80M163 53Q196 36 199 91Q204 130 179 111L159 80','M120 54V24','M81 50Q68 12 96 20L119 49',''][i];
 const eyes=[94,146].map(x=>asleep?'<path d="M'+(x-8)+' 84q8 9 16 0" fill="none"/>':'<circle cx="'+x+'" cy="82" r="7" fill="#24493e"/><circle cx="'+(x+2)+'" cy="80" r="2.6" fill="white" stroke="none"/>').join('');
 return duckArt.split('<path')[0]+'<g fill="'+fur+'" stroke-linecap="round">'+
 (i===4?'<path d="M125 143Q217 166 201 109Q183 130 129 108Z"/>':i===3?'<rect x="88" y="139" width="22" height="28" rx="6"/><rect x="130" y="139" width="22" height="28" rx="6"/>':'<path d="M90 150Q63 108 45 130Q41 143 68 159L106 160"/>')+
 '<rect x="77" y="98" width="86" height="61" rx="29"/><ellipse cx="120" cy="135" rx="24" ry="20" fill="#fff5d9"/>'+
 (i===5?'<circle cx="72" cy="55" r="15"/><circle cx="168" cy="55" r="15"/>':'')+
 '<rect x="62" y="44" width="116" height="76" rx="'+(i===3?19:36)+'"/>'+
 (ears?'<path d="'+ears+'"/>':'')+
 (i===3?'<circle cx="120" cy="22" r="8" fill="#ffba50"/><rect x="74" y="60" width="92" height="45" rx="16" fill="#fcfff0"/>':i===5?'<ellipse cx="120" cy="99" rx="31" ry="19" fill="#fff3d8"/>':'')+
 eyes+'<path d="M114 94q6 8 12 0" fill="none"/><path stroke="#f39a85" stroke-width="6" d="M81 94h6m66 0h6"/>'+
 (i===4?'<path d="M120 99v9l-4 4m4-4 4 4" stroke="#c2635f"/>':'<ellipse cx="87" cy="148" rx="16" ry="13"/><ellipse cx="153" cy="148" rx="16" ry="13"/>')+
 '<path d="M104 127h32l-6 13h-20Z" fill="#ffc255"/></g></g></svg>'
}
function art(i,asleep=false,src=''){
 if(i===6)return typeof src==='string'&&safeImage(src)?'<img src="'+src+'" alt="自选伙伴">':'上传图片';
 if(i===7)return '不显示';
 if(i>0)return face(i,asleep);
 return asleep?duckArt.replace(/<circle cx="86".*?<circle cx="88"[^>]+>/,'<path d="M77 57q9 10 18 0" fill="none" stroke-linecap="round"/>'):duckArt
}
function petId(p){return Number.isInteger(p?.pet)&&p.pet>=0&&p.pet<=7?p.pet:0}
function picker(p){
 custom=p?.portrait||'';
 return '<div class=petLabel>项目伙伴 <small>每个项目可以单独选</small></div><div class=petChoices>'+[...pets,'自选图片','不显示'].map((name,i)=>'<label><input type=radio name=pet value="'+i+'" '+(petId(p)===i?'checked':'')+'><span '+(i===6?'id=userPic':'')+'>'+(i===7?'—':i===6&&!custom?'＋':art(i,false,custom))+'</span>'+name+'</label>').join('')+'</div><input hidden id=petFile type=file accept="image/jpeg,image/png,image/webp" onchange="portraitFile(this)">'+P('上传或更换图片',"$('petFile').click()")
}
async function portraitFile(input){
 const f=input.files[0];if(!f)return;
 imageBusy=true;
 try{
 if(!['image/png','image/jpeg','image/webp'].includes(f.type)||f.size>20*1024*1024)throw Error();
 const img=await createImageBitmap(f),c=document.createElement('canvas'),r=Math.min(1,480/Math.max(img.width,img.height));
 c.width=Math.max(1,Math.round(img.width*r));c.height=Math.max(1,Math.round(img.height*r));c.getContext('2d').drawImage(img,0,0,c.width,c.height);img.close();
 if(!input.isConnected)return;
 custom=c.toDataURL('image/webp',.92);$('userPic').innerHTML=art(6,false,custom);$('form').elements.pet.value='6'
 }catch{alert('请选择 20 MB 以内的 PNG、JPEG 或 WebP 图片。')}finally{imageBusy=false}
}
function buddy(p){
 const i=petId(p);if(i===7)return '';
 const tasks=p.r.filter(n=>n.k===1),count=tasks.filter(n=>n.done).length;
 const level=tasks.length?count/tasks.length:0;
 return '<button id=buddy type=button title="更换项目伙伴" onclick="projectForm(true)" class="'+(party===p.id?'cheer':'')+(resting?' asleep':'')+'">'+art(i,resting,p.portrait)+'<span>'+(resting?'Z z z':party===p.id?'完成一项！':level===1?'★ ★ ★':level>=.5?'★ ★':count?'★':'')+'</span></button>'
}
function repaintBuddy(){if($('buddy')&&current())$('buddy').outerHTML=buddy(current())}
function wake(){
 if(resting){resting=false;repaintBuddy()}
 clearTimeout(restTimer);restTimer=setTimeout(()=>{resting=true;repaintBuddy()},180000)
}
for(const type of ['pointerdown','keydown','wheel','pointermove'])document.addEventListener(type,wake,{passive:true});
wake();

function projectForm(edit = false) {
  let p = edit ? current() : null;
  dialog(
    edit ? "项目设置" : "新建项目",
    field("项目名称", p?.name) +picker(p)+
      '<label>项目目标<textarea name=goal style="height:80px">' +
      e(p?.goal) +
      "</textarea></label>" +
      (edit
        ? ""
        : "<label>项目流程 · 每行一个大标题<textarea name=steps>前期准备\n学习与实践\n验证与复盘</textarea></label>"),
    (f) => {
      let x = p || {
        id: id(),
        s: f
          .get("steps")
          .split("\n")
          .map((t) => t.trim())
          .filter(Boolean)
          .map((name) => ({ id: id(), name })),
        r: [],
      };
      x.name = f.get("name");
      x.goal = f.get("goal");x.pet=Number(f.get("pet"));if(x.pet===6)x.portrait=custom;else delete x.portrait;
      if (!x.s.length) x.s.push({ id: id(), name: "随手记" });
      if (!p) data.push(x);
      go(x.id);
    },
    p
      ? () => {
          if (
            p.r.length &&
            !confirm(
              "该项目中的 " + p.r.length + " 条记录也会一起删除。确认继续？",
            )
          )
            return;
          data = data.filter((x) => x !== p);
          go("home");
        }
      : null,
  );
}
function stage(i) {
  let p = current(),
    s = p.s[i];
  dialog(
    s ? "编辑流程" : "添加流程",
    s
      ? field("流程标题", s.name)
      : '<label>流程标题 · 每行一个，可批量添加<textarea name=name required placeholder="资料收集&#10;方案设计&#10;动手验证"></textarea></label>',
    (f) => {
      if (s) s.name = f.get("name");
      else
        for (let name of f
          .get("name")
          .split(/\n/)
          .map((v) => v.trim())
          .filter(Boolean))
          p.s.push({ name, id: id() });
    },
    s && p.s.length > 1 && !p.r.some((n) => n.s === s.id)
      ? () => p.s.splice(i, 1)
      : null,
  );
}
const prompts = [
  "我的理解：\n举个例子：\n尚未弄懂：",
  "前置知识：\n完成标准：",
  "环境及版本：\n实际步骤：\n验证结果：",
  "现象：\n原因：\n解决方法：\n验证：",
  "备选方案：\n选择的理由：\n结果：",
  "学到了什么：\n下次怎么改：",
  "来源或路径：\n用途：",
];
function note(pid = current()?.id, sid, nid) {
  if (!data.length) return projectForm();
  let p = data.find((x) => x.id === pid) || data[0],
    n = p.r.find((n) => n.id === nid);
  dialog(
    n ? "编辑记录" : "添加记录",
    "<label>归入项目 / 流程<select name=s required>" +
      data
        .map((x) =>
          x.s
            .map(
              (s) =>
                '<option value="' +
                s.id +
                '" ' +
                (s.id === (sid || p.s[0]?.id) ? "selected" : "") +
                ">" +
                e(x.name + " / " + s.name) +
                "</option>",
            )
            .join(""),
        )
        .join("") +
      "</select></label><label>类型<select id=kind name=k>" +
      types
        .map(
          (t, i) =>
            '<option value="' +
            i +
            '" ' +
            (i === n?.k ? "selected" : "") +
            ">" +
            t +
            "</option>",
        )
        .join("") +
      "</select></label>" +
      field("标题", n?.title) +
      P("＋ 插入对应模板", "fmt('insertText',prompts[$('kind').value])") +
      editor(n),
    (f) => {
      let s = f.get("s"),
        x = data.find((x) => x.s.some((y) => y.id === s)),
        k = +f.get("k"),
        v = {
          id: nid || id(),
          k,
          s,
          title: f.get("name"),
          body: $("body").innerText,
          plain: $("body").innerText,
          rich: clean($("body").innerHTML),
          fold: !!n?.fold,
          date: new Date().toLocaleString(),
          done: k === 1 && !!n?.done,
        };
      if (!n || s !== sid) x.s.find((t) => t.id === s).closed = false;
      if (n && x === p) p.r[p.r.indexOf(n)] = v;
      else {
        if (n) p.r.splice(p.r.indexOf(n), 1);
        x.r.unshift(v);
      }
      if (x.id !== cur && current()) go(x.id);
    },
    n ? () => p.r.splice(p.r.indexOf(n), 1) : null,
  );
}
function backup() {
  let a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob([JSON.stringify(data)], { type: "application/json" }),
  );
  a.download = "苔厘-" + Date.now() + ".json";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
$("file").onchange = async (ev) => {
  try {
    let x = JSON.parse(await ev.target.files[0].text()),
      ids = new Set(),
      str = (v) => typeof v === "string",
      valid = (o) =>
        str(o.id) &&
        /^[a-f0-9-]{36}$/.test(o.id) &&
        !ids.has(o.id) &&
        ids.add(o.id);
    if (
      !x.every(
        (p) =>
          valid(p) &&
          str(p.name) &&
          str(p.goal) &&
          p.s.every((s) => valid(s) && str(s.name)) &&
          p.r.every(
            (n) =>
              valid(n) &&
              p.s.some((s) => s.id === n.s) &&
              Number.isInteger(n.k) &&
              types[n.k] &&
              str(n.title) &&
              str(n.body),
          ),
      )
    )
      throw Error();
    if (confirm("恢复会替换全部现有项目。已备份当前内容并确认继续？")) {
      data = x;
      go("home");
      save();
    }
  } catch {
    alert("恢复失败，请检查备份文件与浏览器存储空间。");
  }
  ev.target.value = "";
};
init();
