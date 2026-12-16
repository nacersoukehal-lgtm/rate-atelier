"use strict";
const jewelryMath=Object.freeze({
  check(weight,excluded,karat,asking,perGram){
    if(![weight,excluded,karat,asking,perGram].every(Number.isFinite)||weight<=0||excluded<0||excluded>=weight||karat<=0||karat>24||asking<0||perGram<=0)return null;
    const metalWeight=weight-excluded,fineGrams=metalWeight*karat/24,metalValue=fineGrams*perGram,difference=asking-metalValue;
    if(![metalWeight,fineGrams,metalValue,difference,asking/fineGrams].every(Number.isFinite)||metalValue<=0)return null;
    return {metalWeight,fineGrams,metalValue,difference,premium:difference/metalValue*100,pricePerFineGram:asking/fineGrams};
  }
});
