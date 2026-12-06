"use strict";

const financeHistory = (() => {
  const cache = new Map();
  const day = 86400000;
  const date = time => new Date(time).toISOString().slice(0,10);

  function load(url, parse, allowMissing = false) {
    const saved = cache.get(url);
    if (saved && Date.now() - saved.time < 300000) return saved.request;
    const request = fetch(url,{signal:AbortSignal.timeout(10000)}).then(async response => {
      if (allowMissing && response.status === 404) return [];
      if (!response.ok) throw new Error("History unavailable");
      const rows = parse(await response.json());
      return rows.filter(row => Number.isFinite(Date.parse(row.date)) && row.value > 0 && Number.isFinite(row.value))
        .sort((a,b) => Date.parse(a.date)-Date.parse(b.date));
    });
    cache.set(url,{time:Date.now(),request});
    request.catch(() => { if (cache.get(url)?.request === request) cache.delete(url); });
    return request;
  }

  function fx(from,to,days = 30,end = Date.now()) {
    if (from === to) return Promise.resolve([{date:date(end-days*day),value:1},{date:date(end),value:1}]);
    const params = new URLSearchParams({base:from,quotes:to,from:date(end-days*day),to:date(end)});
    if ([from,to].includes("EUR") && [from,to].includes("USD")) params.set("providers","ecb");
    return load("https://api.frankfurter.dev/v2/rates?" + params,
      rows => rows.map(row => ({date:row.date,value:row.rate})),true);
  }

  function metal(code,days = 30) {
    return load("https://standardbullion.com/api/v1/market/history?" + new URLSearchParams({metal:code,range:({7:"7d",30:"1m",365:"1y"})[days] ?? "1m"}),
      data => data.points.filter(row => Date.parse(row.t) >= Date.now()-days*day).map(row => ({date:row.t,value:row.price})))
      .then(rows => { if(rows.length < 2) throw Error("Insufficient history"); return rows; })
      .catch(async () => {
        const rows = await load("./chart-history-snapshot.json?asset=" + encodeURIComponent(code),data =>
          (data.series?.[code]?.points ?? []).map(row => ({date:row.date,value:row.price})));
        const selected = rows.filter(row => Date.parse(row.date) >= Date.now()-days*day);
        if(selected.length < 2) throw Error("Saved history does not cover this selection");
        selected.saved = true;
        return selected;
      });
  }

  function bitcoin(days = 30) {
    const params = new URLSearchParams({start:date(Date.now()-days*day),interval:"1d"});
    return load("https://api.coinpaprika.com/v1/tickers/btc-bitcoin/historical?" + params,
      rows => rows.map(row => ({date:row.timestamp,value:row.price})));
  }

  async function ratio(days) {
    const [gold,silver] = await Promise.all([metal("XAU",days),metal("XAG",days)]);
    const byTime = new Map(silver.map(point => [point.date,point.value]));
    const points = gold.filter(point => byTime.has(point.date))
      .map(point => ({date:point.date,value:point.value/byTime.get(point.date)}));
    points.saved = gold.saved || silver.saved;
    return points;
  }
  return {fx,metal,bitcoin,ratio};
})();

function drawFinanceChart(host,points,format,label,gaps = false,{tall = false,axisFormat = format,showHistory = true} = {}) {
  const projected = typeof points[0].date === "number";
  const dates = points.map(point => projected ? point.date : Date.parse(point.date));
  const first = points[0];
  const last = points.at(-1);
  const min = points.reduce((value,point) => Math.min(value,point.value),Infinity);
  const max = points.reduce((value,point) => Math.max(value,point.value),-Infinity);
  const elapsed = dates.at(-1)-dates[0] || 1;
  const dateLabel = time => projected ? "Year " + Math.round(time) :
    new Date(time).toLocaleDateString(undefined,{month:"short",day:"numeric",year:"numeric",timeZone:"UTC"});
  const height = tall ? 252 : 180;
  const bottom = height - 32;
  const left = tall ? 76 : 96;
  const x = index => left+(580-left)*(dates[index]-dates[0])/elapsed;
  const y = value => max === min ? bottom/2 : bottom-(bottom-16)*(value-min)/(max-min);
  const svg = document.createElementNS("http://www.w3.org/2000/svg","svg");
  svg.setAttribute("viewBox","0 0 600 " + height);
  svg.setAttribute("role","img");
  svg.setAttribute("aria-label",label + ". Range " + format(min) + " to " + format(max));
  const add = (tag,attributes,content) => {
    const element = document.createElementNS(svg.namespaceURI,tag);
    for (const [key,value] of Object.entries(attributes)) element.setAttribute(key,value);
    if (content) element.textContent = content;
    svg.append(element);
    return element;
  };
  const ticks = max === min ? [min] : [min,min+(max-min)/3,min+2*(max-min)/3,max];
  for (const value of ticks) {
    const position = y(value);
    add("line",{x1:left,x2:580,y1:position,y2:position,stroke:"currentColor",opacity:".2"});
    add("text",{x:left-8,y:position+4,"text-anchor":"end","font-size":13,fill:"currentColor"},axisFormat(value));
  }
  for (const [index,position,anchor] of [[0,left,"start"],[Math.floor(dates.length/2),338,"middle"],[dates.length-1,580,"end"]]) {
    if (anchor === "middle" && dates.length < 4) continue;
    add("text",{x:anchor === "middle" ? x(index) : position,y:height-9,"text-anchor":anchor,"font-size":13,fill:"currentColor"},dateLabel(dates[index]));
  }
  const path = points.map((point,index) => {
    const start = index === 0 || (gaps && dates[index]-dates[index-1] > 1.5*86400000);
    return (start ? "M" : "L") + x(index) + "," + y(point.value);
  }).join(" ");
  add("path",{d:path,fill:"none",stroke:"currentColor","stroke-width":2,"vector-effect":"non-scaling-stroke"});
  const selection = add("circle",{r:4,fill:"currentColor",visibility:"hidden"});
  const caption = document.createElement("p");
  const change = first.value ? " · Change " + new Intl.NumberFormat(undefined,{style:"percent",signDisplay:"exceptZero",maximumFractionDigits:2}).format(last.value/first.value-1) : "";
  caption.textContent = label + " · " + dateLabel(dates[0]) + " " + format(first.value) + " → " +
    dateLabel(dates.at(-1)) + " " + format(last.value) + change +
    " · Low " + format(min) + " · High " + format(max);
  const inspection = document.createElement("small");
  inspection.textContent = "Point at the chart or use the arrow keys to inspect a value.";
  let selected = dates.length-1;
  function inspect(index) {
    selected = index;
    selection.setAttribute("cx",x(index));
    selection.setAttribute("cy",y(points[index].value));
    selection.setAttribute("visibility","visible");
    inspection.textContent = dateLabel(dates[index]) + " · " + format(points[index].value);
  }
  svg.setAttribute("tabindex","0");
  function inspectPointer(event) {
    const box = svg.getBoundingClientRect();
    const scale = Math.min(box.width/600,box.height/height);
    const position = (event.clientX-box.left-(box.width-600*scale)/2)/scale;
    let nearest = 0;
    for (let index=1; index<dates.length; index++) {
      if (Math.abs(x(index)-position) < Math.abs(x(nearest)-position)) nearest = index;
    }
    inspect(nearest);
  }
  svg.addEventListener("pointermove",inspectPointer);
  svg.addEventListener("pointerdown",inspectPointer);
  svg.addEventListener("focus",() => inspect(selected));
  svg.addEventListener("keydown",event => {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    inspect(Math.max(0,Math.min(dates.length-1,selected+(event.key === "ArrowLeft" ? -1 : 1))));
  });

  if (!showHistory) {
    host.replaceChildren(svg,inspection);
    return;
  }
  const details = document.createElement("details");
  const summary = document.createElement("summary");
  summary.textContent = "View history (" + points.length + " observations)";
  details.append(summary);
  details.addEventListener("toggle",() => {
    if (!details.open || details.querySelector("table")) return;
    const table = document.createElement("table");
    table.createCaption().textContent = label;
    for (const heading of [projected ? "Year" : "Date / time (UTC)", "Value"]) {
      const header = document.createElement("th");
      header.scope = "col";
      header.textContent = heading;
      (table.tHead?.rows[0] ?? table.createTHead().insertRow()).append(header);
    }
    const body = table.createTBody();
    for (let index=points.length-1; index>=0; index--) {
      const row = body.insertRow();
      row.insertCell().textContent = projected ? dateLabel(dates[index]) : new Date(dates[index]).toISOString().replace("T"," ").slice(0,16);
      row.insertCell().textContent = format(points[index].value);
    }
    const scroll = document.createElement("div");
    scroll.style.maxHeight = "20rem";
    scroll.style.overflow = "auto";
    scroll.append(table);
    details.append(scroll);
  });
  host.replaceChildren(svg,inspection,caption,details);
}

function mountFinanceHistory(host,read,selection = () => "") {
  let revision = 0;
  let shownKey;
  const recent = new Map();
  const status = document.createElement("p");
  status.setAttribute("role","status");
  const retry = document.createElement("button");
  retry.type = "button";
  retry.className = "secondary-action";
  retry.textContent = "Retry chart";
  retry.hidden = true;
  host.after(status,retry);
  async function update() {
    const request = ++revision;
    const key = selection();
    const saved = recent.get(key);
    if (key !== shownKey) {
      if (saved) drawFinanceChart(host,saved.points,saved.format,saved.label,saved.gaps);
      else host.replaceChildren();
      shownKey = key;
    }
    status.textContent = saved ? "Checking for newer history…" : "Loading history…";
    retry.hidden = true;
    try {
      const data = await read();
      if (request !== revision) return;
      if (data.points.length < 2) throw Error("Insufficient history");
      drawFinanceChart(host,data.points,data.format,data.label,data.gaps);
      recent.delete(key);
      recent.set(key,data);
      if (recent.size > 8) recent.delete(recent.keys().next().value);
      status.textContent = "";
    } catch {
      if (request !== revision) return;
      status.textContent = saved ? "Refresh failed. Showing saved history through " +
        new Date(saved.points.at(-1).date).toISOString().slice(0,10) + " (UTC)." :
        "History is temporarily unavailable for this selection.";
      retry.hidden = false;
    }
  }
  retry.addEventListener("click",update);
  return update;
}

const assetHistory = document.querySelector("[data-asset-history]");
if (assetHistory) {
  const asset = assetHistory.dataset.assetHistory;
  const usdFormat = new Intl.NumberFormat(undefined,{style:"currency",currency:"USD"});
  const currency = ["EUR","DZD"].includes(asset);
  const format = currency ? new Intl.NumberFormat(undefined,{style:"currency",currency:asset,maximumFractionDigits:5}).format : asset === "ratio" ? value => value.toFixed(2)+"×" : usdFormat.format;
  const label = currency ? asset + " per US dollar" : asset === "BTC" ? "Bitcoin price in USD" : asset === "ratio" ? "Silver ounces per ounce of gold" : "USD per troy ounce";
  const rangeLabel = document.createElement("label");
  rangeLabel.textContent = "History range ";
  const range = document.createElement("select");
  for (const [days,name] of [[7,"7 days"],[30,"30 days"],[365,"1 year"]]) range.add(new Option(name,days));
  range.value = "30";
  rangeLabel.append(range);
  assetHistory.before(rangeLabel);
  assetHistory.removeAttribute("role");
  const update = mountFinanceHistory(assetHistory,async () => {
    const days = Number(range.value);
    let points = await (asset === "BTC" ? financeHistory.bitcoin(days) :
      currency ? financeHistory.fx("USD",asset,days) : asset === "ratio" ? financeHistory.ratio(days) : financeHistory.metal(asset,days));
    const saved = points.saved;
    const gaps = ["XAU","XAG","XPT","XPD","ratio"].includes(asset);
    if (gaps) points = points.filter(point => ![0,6].includes(new Date(point.date).getUTCDay()));
    const historyLabel = label + (saved ? " · Saved published history; live refresh unavailable" : "");
    if (days === 365 && Date.parse(points.at(-1)?.date)-Date.parse(points[0]?.date) < 300*86400000) {
      return {points,format,label:historyLabel + " · Partial one-year coverage",gaps};
    }
    return {points,format,label:historyLabel,gaps};
  },() => range.value);
  range.addEventListener("change",update);
  update();
}
