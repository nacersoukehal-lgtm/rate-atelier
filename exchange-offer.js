(() => {
  "use strict";
  const get=id=>document.getElementById(id), form=get("exchange-offer-form"), result=get("offer-result");
  const params=new URLSearchParams(location.search), fields=["offer-from","offer-to","offer-amount","offer-rate","offer-fee","offer-fee-mode","offer-recipient-fee","offer-reference","offer-reference-date"];
  const cash=(v,c)=>new Intl.NumberFormat(undefined,{style:"currency",currency:c,currencyDisplay:"code"}).format(v);
  const digits=v=>new Intl.NumberFormat(undefined,{minimumFractionDigits:4,maximumFractionDigits:8}).format(v);
  const pct=v=>new Intl.NumberFormat(undefined,{minimumFractionDigits:2,maximumFractionDigits:2}).format(v)+"%";
  const positive=v=>Number.isFinite(v)&&v>0;
  const validDate=s=>/^\d{4}-\d{2}-\d{2}$/.test(s||"")&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s;
  const names=new Intl.DisplayNames(undefined,{type:"currency"}), storageKey="rate-atelier-exchange-checks-v1";
  let feed=currencyFeed.seed(), loading=true, report=null, last=null, example=false;
  let sharedNote=params.get("reference-note")?.slice(0,600)||"";
  const common=["USD","EUR","GBP","CAD","AUD","DZD","JPY","CHF","INR","MXN","CNY","AED","SAR"];
  let conventional;
  try { conventional=new Set(Intl.supportedValuesOf("currency")); } catch { conventional=new Set(common); }
  function populate(){
    const codes=[...new Set([...common,...(feed?.names.keys()??[])])].filter(c=>conventional.has(c)&&!["XAU","XAG","XPT","XPD"].includes(c));
    for(const [id,initial] of [["offer-from","USD"],["offer-to","EUR"]]){
      const chosen=get(id).value||initial;
      get(id).replaceChildren(...codes.map(c=>new Option(c+" — "+names.of(c),c)));
      get(id).value=codes.includes(chosen)?chosen:initial;
    }
  }
  populate();
  window.rateAtelierResults.restore(fields);
  const shortParams={"offer-from":"from","offer-to":"to","offer-amount":"amount"};
  for(const [id,key] of Object.entries(shortParams)){
    if(params.has(id))continue;
    const value=params.get(key);
    if(get(id).tagName==="SELECT"&&[...get(id).options].some(o=>o.value===value))get(id).value=value;
    if(id==="offer-amount"&&positive(Number(value)))get(id).value=value;
  }
  if(validDate(params.get("offer-reference-date")))get("offer-reference-date").value=params.get("offer-reference-date");
  function reference(){
    if(get("offer-reference").value!==""){
      const date=get("offer-reference-date").value,rate=get("offer-reference").valueAsNumber;
      if(!positive(rate)||!validDate(date))return null;
      return {rate,date,note:sharedNote||"User-entered reference · "+date};
    }
    const from=get("offer-from").value,to=get("offer-to").value;
    const a=feed?.rates.get(from),b=feed?.rates.get(to);
    if(!positive(a?.rate)||!positive(b?.rate)||from===to)return null;
    const observations=[from,to].filter(c=>c!=="USD").map(c=>({code:c,...feed.rates.get(c)}));
    if(!observations.every(r=>validDate(r.date)))return null;
    return {rate:b.rate/a.rate,date:observations.map(r=>r.date).sort()[0],note:observations.map(r=>r.code+": "+r.date+" · "+(r.source||feed.source)).join("; ")+(feed.published?(loading?" · Published reference; checking for updates":" · Saved published reference; live feed unavailable"):"")};
  }
  function render(){
    report=null;last=null;result.hidden=true;
    const from=get("offer-from").value,to=get("offer-to").value;
    get("offer-amount-label").firstChild.textContent="Amount in "+from;
    get("offer-rate-label").textContent="Offered rate · "+to+" per "+from;
    get("offer-fee-label").textContent="Sending fee in "+from;
    get("offer-recipient-label").textContent="Additional receiving fee in "+to;
    get("offer-reference-label").textContent="Reference rate · "+to+" per "+from;
    const ref=reference();
    get("offer-reference-note").textContent=ref?"1 "+from+" = "+digits(ref.rate)+" "+to+" · "+ref.note+(Date.now()-Date.parse(ref.date)>7*86400000?" · Older than 7 days; check suitability for your offer":""):
      get("offer-reference").value!==""?"Enter a positive manual reference and its observation date.":loading?"Checking published reference rates…":"Reference unavailable for this pair. Enter a dated reference to continue.";
    if(from===to){get("offer-state").textContent="Choose two different currencies.";return;}
    if(!form.checkValidity()){get("offer-state").textContent="Enter a positive amount and offered rate, and a sending fee (0 if confirmed free). Fees cannot be negative.";return;}
    if(!ref){get("offer-state").textContent=loading?"Waiting for a reference rate. You can enter your own dated reference.":"Enter a dated reference or check the latest reference to calculate the cost.";return;}
    const amount=get("offer-amount").valueAsNumber,rate=get("offer-rate").valueAsNumber,fee=get("offer-fee").valueAsNumber,mode=get("offer-fee-mode").value,recipientFee=get("offer-recipient-fee").valueAsNumber;
    const answer=exchangeOfferMath.calculate(amount,rate,fee,mode,recipientFee,ref.rate);
    if(!answer){get("offer-state").textContent="The deducted sending fee cannot exceed your amount, and the receiving fee cannot exceed the converted amount.";return;}
    result.hidden=false;get("offer-state").textContent=example?"Illustrative example loaded. These are fixed example inputs, not today’s quote.":"Calculated from your offer and the reference below.";
    get("offer-received").textContent=cash(answer.received,to);
    get("offer-spent").textContent="Total you spend: "+cash(answer.spent,from);
    get("offer-benchmark").textContent=cash(answer.benchmark,to);
    const above=answer.gap < -1e-9;
    get("offer-gap-label").textContent=above?"Above reference by":"Below reference by";
    get("offer-gap").textContent=cash(Math.abs(answer.gap),to);
    get("offer-percent-label").textContent=above?"Above reference":"Estimated total cost";
    get("offer-percent").textContent=pct(Math.abs(answer.percent));
    get("offer-effective").textContent=digits(answer.effective)+" "+to+" per "+from;
    get("offer-verdict").textContent=above?"This offer is above the reference. Check timing, promotions, and unlisted charges before drawing a conclusion.":"Your net payout is "+pct(answer.percent)+" below the reference conversion for the same total spend.";
    get("offer-breakdown").textContent="Sending fees converted at the reference plus receiving fees: "+cash(answer.explicitFees,to)+". Rate difference on the converted principal: "+cash(answer.rateDifference,to)+". Combined difference: "+cash(answer.gap,to)+". Negative rate differences mean the offered rate exceeds the reference. Calculations use unrounded values.";
    const compare=new URL("./compare-transfer-quotes.html",location.href);compare.search=new URLSearchParams({budget:String(answer.spent),send:from,receive:to});get("offer-compare").href=compare.href;
    const lines=["Sending/receiving: "+from+" / "+to,"Entered amount: "+amount+" "+from,"Sending fee: "+fee+" "+from+" ("+mode+")","Receiving fee: "+recipientFee+" "+to,"Offered rate: "+rate+" "+to+" per "+from,"Reference rate: "+ref.rate+" "+to+" per "+from,"Reference source/observations: "+ref.note,"Total spent: "+cash(answer.spent,from),"Net payout: "+cash(answer.received,to),"Reference conversion: "+cash(answer.benchmark,to),"Difference below reference: "+cash(answer.gap,to)+" ("+pct(answer.percent)+")"];
    report={title:"Exchange offer check",params:{"offer-reference":String(ref.rate),"offer-reference-date":ref.date,"reference-note":ref.note},lines};
    last={at:new Date().toISOString(),from,to,spent:answer.spent,received:answer.received,gap:answer.gap,percent:answer.percent,reference:ref.note};
  }
  form.addEventListener("submit",e=>{e.preventDefault();render();});
  form.addEventListener("input",e=>{example=false;if(["offer-from","offer-to","offer-reference","offer-reference-date"].includes(e.target.id))sharedNote="";render();});
  form.addEventListener("change",e=>{if(["offer-from","offer-to"].includes(e.target.id)){get("offer-reference").value="";get("offer-reference-date").value="";sharedNote="";}render();});
  async function refresh(){
    loading=true;get("offer-refresh").disabled=true;render();
    try{feed=await currencyFeed.latest();populate();}catch{}
    loading=false;get("offer-refresh").disabled=false;render();
  }
  get("offer-refresh").addEventListener("click",()=>{get("offer-reference").value="";get("offer-reference-date").value="";sharedNote="";example=false;refresh();});
  window.rateAtelierResults.bind(get("offer-result"),fields,()=>report);
  function saved(){try{const list=JSON.parse(localStorage.getItem(storageKey)||"[]");return Array.isArray(list)?list.filter(r=>r&&/^[A-Z]{3}$/.test(r.from)&&/^[A-Z]{3}$/.test(r.to)&&[r.spent,r.received,r.gap,r.percent].every(Number.isFinite)&&validDate(String(r.at).slice(0,10))).slice(0,10):[];}catch{return [];}}
  function renderSaved(){
    const host=get("offer-saved"),rows=saved();host.replaceChildren();
    if(!rows.length){host.textContent="No saved checks yet.";return;}
    rows.forEach((row,index)=>{
      const card=document.createElement("article");card.className="offer-saved-card";
      for(const text of [cash(row.spent,row.from)+" spent; "+cash(row.received,row.to)+" received",(row.gap<0?"Above":"Below")+" reference: "+cash(Math.abs(row.gap),row.to)+" ("+pct(Math.abs(row.percent))+")","Saved: "+row.at+" · "+String(row.reference).slice(0,600)]){const p=document.createElement("p");p.textContent=text;card.append(p);}
      const remove=document.createElement("button");remove.type="button";remove.textContent="Remove saved check "+(index+1);remove.addEventListener("click",()=>{try{const list=saved();list.splice(index,1);localStorage.setItem(storageKey,JSON.stringify(list));renderSaved();}catch{get("offer-saved-status").textContent="Browser storage is unavailable.";}});card.append(remove);host.append(card);
    });
  }
  get("offer-save").addEventListener("click",()=>{if(!last)return;try{localStorage.setItem(storageKey,JSON.stringify([last,...saved()].slice(0,10)));renderSaved();get("offer-saved-status").textContent="Check saved on this device with its original reference dates.";}catch{get("offer-saved-status").textContent="Could not save: browser storage is unavailable. Download a summary instead.";}});
  get("offer-example").addEventListener("click",()=>{
    for(const [id,value] of Object.entries({"offer-from":"USD","offer-to":"EUR","offer-amount":"1000","offer-rate":"0.875","offer-fee":"0","offer-fee-mode":"deducted","offer-recipient-fee":"0","offer-reference":"0.9","offer-reference-date":"2026-12-15"}))get(id).value=value;
    sharedNote="Illustrative reference 0.9000; example dated 2026-12-15; not a market quote";example=true;render();form.scrollIntoView({behavior:"smooth",block:"start"});
  });
  renderSaved();render();refresh();
})();
