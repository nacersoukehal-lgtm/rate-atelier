(() => {
  "use strict";
  const get=id=>document.getElementById(id),form=get("jewelry-form"),params=new URLSearchParams(location.search);
  const fields=["jewelry-weight","jewelry-excluded","jewelry-karat","jewelry-currency","jewelry-asking","jewelry-reference","jewelry-reference-date"];
  const positive=v=>Number.isFinite(v)&&v>0;
  const dateValid=s=>/^\d{4}-\d{2}-\d{2}$/.test(s||"")&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s;
  const cash=(v,c)=>new Intl.NumberFormat(undefined,{style:"currency",currency:c,currencyDisplay:"code"}).format(v);
  const grams=v=>new Intl.NumberFormat(undefined,{maximumFractionDigits:4}).format(v)+" g";
  const percent=v=>new Intl.NumberFormat(undefined,{minimumFractionDigits:2,maximumFractionDigits:2}).format(v)+"%";
  const time=s=>new Date(s).toISOString().slice(0,16).replace("T"," ")+" UTC";
  const names=new Intl.DisplayNames(undefined,{type:"currency"});
  let conventional;try{conventional=new Set(Intl.supportedValuesOf("currency"));}catch{conventional=new Set(["USD","EUR","GBP","AUD","CAD","DZD","INR","AED","SAR"]);}
  let feed=currencyFeed.seed(),quote=null,loading=true,report=null,example=false,sharedNote=params.get("reference-note")?.slice(0,700)||"";
  function acceptGold(row){if(positive(row?.value)&&Number.isFinite(Date.parse(row.date))&&(!quote||Date.parse(row.date)>Date.parse(quote.date)))quote={value:row.value,date:row.date};}
  try{acceptGold(JSON.parse(get("published-jewelry-gold")?.textContent||"null"));}catch{}
  function populate(){const select=get("jewelry-currency"),chosen=select.value||"USD";
    const codes=[...new Set(["USD","EUR","GBP","AUD","CAD","DZD","INR","AED","SAR",...(feed?.names.keys()??[])])].filter(c=>conventional.has(c)&&!["XAU","XAG","XPT","XPD"].includes(c));
    select.replaceChildren(...codes.map(c=>new Option(c+" — "+names.of(c),c)));select.value=codes.includes(chosen)?chosen:"USD";
  }
  populate();window.rateAtelierResults.restore(fields);
  if(dateValid(params.get("jewelry-reference-date")))get("jewelry-reference-date").value=params.get("jewelry-reference-date");
  function reference(){
    if(get("jewelry-reference").value!==""){
      const price=get("jewelry-reference").valueAsNumber,date=get("jewelry-reference-date").value;
      return positive(price)&&dateValid(date)?{price,date,note:sharedNote||"User-entered fine gold reference · "+date}:null;
    }
    const code=get("jewelry-currency").value,fx=code==="USD"?{rate:1}:feed?.rates.get(code);
    if(!quote||!positive(fx?.rate)||(code!=="USD"&&!dateValid(fx.date)))return null;
    const price=quote.value/31.1034768*fx.rate;
    if(!positive(price))return null;
    const stale=Date.now()-Date.parse(quote.date)>3600000;
    const dates=[quote.date.slice(0,10),...(code!=="USD"?[fx.date]:[])].sort();
    return {price,date:dates[0],note:"Gold: Standard Bullion · "+time(quote.date)+(stale?" · Last known quote":"")+(code!=="USD"?" | FX "+code+" per USD: "+(fx.source||feed.source)+" · "+fx.date+(feed.published?" · Published reference fallback":""):"")};
  }
  function render(){
    report=null;get("jewelry-result").hidden=true;
    const code=get("jewelry-currency").value;get("jewelry-asking-label").textContent="Total shop price in "+code;get("jewelry-reference-label").textContent="Fine gold reference per gram in "+code;
    const ref=reference();get("jewelry-source").textContent=ref?cash(ref.price,code)+" per gram of fine gold · "+ref.note:
      get("jewelry-reference").value!==""?"Enter a positive fine-gold reference per gram and its observation date.":loading?"Fetching the gold and currency references…":"Reference unavailable for this currency. Enter your own dated fine-gold price per gram to continue.";
    if(!form.checkValidity()){get("jewelry-status").textContent="Enter the total shop price, a positive weight, and nonnegative excluded weight.";return;}
    if(!ref){get("jewelry-status").textContent=loading?"Waiting for reference data. You can enter your own dated reference.":"A dated fine-gold reference is needed to calculate the comparison.";return;}
    const weight=get("jewelry-weight").valueAsNumber,excluded=get("jewelry-excluded").valueAsNumber,karat=Number(get("jewelry-karat").value),asking=get("jewelry-asking").valueAsNumber;
    const r=jewelryMath.check(weight,excluded,karat,asking,ref.price);
    if(!r){get("jewelry-status").textContent="Excluded weight must be smaller than total weight. Check that the weight, shop price, and reference are valid.";return;}
    get("jewelry-result").hidden=false;get("jewelry-status").textContent=example?"Illustrative ring example. These fixed inputs are not today’s quote.":"Gold-content estimate using your inputs and the dated reference below.";
    get("jewelry-metal-value").textContent=cash(r.metalValue,code);get("jewelry-paid").textContent="Shop’s total asking price: "+cash(asking,code);get("jewelry-fine").textContent=grams(r.fineGrams);
    const below=r.difference<0;get("jewelry-difference-label").textContent=below?"Amount below metal reference":"Amount above metal reference";
    get("jewelry-difference").textContent=cash(Math.abs(r.difference),code);get("jewelry-premium-label").textContent=below?"Below metal value":"Premium over metal value";get("jewelry-premium").textContent=percent(Math.abs(r.premium));
    get("jewelry-per-gram").textContent=cash(r.pricePerFineGram,code);
    get("jewelry-meaning").textContent=below?"The asking price is below the gold-content estimate. Recheck the reference, weight, and claimed purity; this alone does not establish a bargain.":"The asking price is "+percent(r.premium)+" above the gold-content estimate. This difference can include non-gold value and costs; it is not the seller’s profit.";
    get("jewelry-formula").textContent="Gold-alloy weight: "+weight+" − "+excluded+" = "+r.metalWeight+" g. Fine gold: "+r.metalWeight+" × "+karat+" / 24 = "+r.fineGrams+" g. Metal value: "+r.fineGrams+" × "+ref.price+" = "+cash(r.metalValue,code)+". Premium: ("+asking+" − "+r.metalValue+") / "+r.metalValue+" × 100. Calculations use unrounded values.";
    report={title:"Gold jewelry price check",params:{"jewelry-reference":String(ref.price),"jewelry-reference-date":ref.date,"reference-note":ref.note},lines:["Currency: "+code,"Total item weight: "+weight+" g","Excluded weight: "+excluded+" g","Karat: "+karat+"K (nominal purity "+karat+"/24)","Fine gold content: "+r.fineGrams+" g","Fine gold reference per gram: "+ref.price+" "+code,"Reference source/observations: "+ref.note,"Shop price: "+cash(asking,code),"Estimated gold-content value: "+cash(r.metalValue,code),"Amount above metal reference: "+cash(r.difference,code),"Premium over metal value: "+percent(r.premium),"Paid per gram of fine gold: "+cash(r.pricePerFineGram,code),"Gold content only; gemstones, workmanship, brand, taxes, and resale terms are not separately valued."]};
  }
  const read=async url=>{const r=await fetch(url,{signal:AbortSignal.timeout(9000)});if(!r.ok)throw Error("Reference unavailable");return r.json();};
  async function refresh(){loading=true;get("jewelry-refresh").disabled=true;render();
    await Promise.allSettled([
      read("./published-quote-snapshot.json").then(data=>{acceptGold(data.XAU);render();}),
      read("https://standardbullion.com/spot-prices.json").then(data=>{const gold=data.metals?.find(r=>r.symbol==="XAU");if(positive(gold?.bid)&&positive(gold?.ask))acceptGold({value:(gold.bid+gold.ask)/2,date:data.updated});render();}),
      currencyFeed.latest().then(data=>{feed=data;populate();render();})
    ]);loading=false;get("jewelry-refresh").disabled=false;render();
  }
  form.addEventListener("submit",e=>{e.preventDefault();render();});
  form.addEventListener("input",e=>{example=false;if(["jewelry-reference","jewelry-reference-date"].includes(e.target.id))sharedNote="";render();});
  get("jewelry-currency").addEventListener("change",()=>{get("jewelry-reference").value="";get("jewelry-reference-date").value="";sharedNote="";example=false;render();});
  get("jewelry-refresh").addEventListener("click",()=>{get("jewelry-reference").value="";get("jewelry-reference-date").value="";sharedNote="";example=false;refresh();});
  window.rateAtelierResults.bind(get("jewelry-result"),fields,()=>report);
  get("jewelry-example").addEventListener("click",()=>{for(const [id,value]of Object.entries({"jewelry-weight":"10","jewelry-excluded":"0","jewelry-karat":"18","jewelry-currency":"USD","jewelry-asking":"780","jewelry-reference":"80","jewelry-reference-date":"2026-12-15"}))get(id).value=value;sharedNote="Illustrative fine-gold reference 80 USD per gram; example dated 2026-12-15; not a market quote";example=true;render();form.scrollIntoView({behavior:"smooth",block:"start"});});
  render();refresh();
})();
