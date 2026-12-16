"use strict";
const exchangeOfferMath = Object.freeze({
  calculate(amount,rate,fee,feeMode,recipientFee,reference) {
    if (![amount,rate,fee,recipientFee,reference].every(Number.isFinite) || amount<=0 || rate<=0 || reference<=0 || fee<0 || recipientFee<0 || !["deducted","extra"].includes(feeMode)) return null;
    const principal=feeMode==="deducted"?amount-fee:amount;
    const spent=feeMode==="extra"?amount+fee:amount;
    const received=principal*rate-recipientFee;
    const benchmark=spent*reference;
    if(principal<0 || received<0 || ![principal,spent,received,benchmark].every(Number.isFinite) || benchmark<=0) return null;
    const gap=benchmark-received;
    return {principal,spent,received,benchmark,gap,percent:gap/benchmark*100,effective:received/spent,
      explicitFees:fee*reference+recipientFee,rateDifference:principal*(reference-rate)};
  }
});
