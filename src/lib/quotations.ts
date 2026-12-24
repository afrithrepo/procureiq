import type { EvaluationWeights, RfqComparison, VendorQuotationEntry } from '../types/procurement.ts';
import { addMoney, roundMoney, subMoney, toDecimal } from './money.ts';

export interface EvaluatedQuotation {
  quotation: VendorQuotationEntry;
  tco: number;
  scores: {
    cost: number;
    delivery: number | null;
    paymentTerms: number | null;
    warranty: number | null;
    technical: number | null;
  };
  weightedScore: number;
  availableWeightPercent: number;
  rank: number;
  deltaVsLowestTco: number;
  missingCriteria: string[];
}

export function calculateQuotationTco(q: VendorQuotationEntry): number {
  const net = subMoney(q.subtotal, q.discountAmount);
  return addMoney(net, q.taxAmount, q.deliveryCharges);
}

export function normalizeWeights(weights: EvaluationWeights): EvaluationWeights {
  const total =
    weights.totalCost +
    weights.deliveryTime +
    weights.paymentTerms +
    weights.warranty +
    weights.technicalCompliance;
  if (total <= 0) {
    return { totalCost: 40, deliveryTime: 20, paymentTerms: 15, warranty: 10, technicalCompliance: 15 };
  }
  return {
    totalCost: roundMoney((weights.totalCost / total) * 100, 1),
    deliveryTime: roundMoney((weights.deliveryTime / total) * 100, 1),
    paymentTerms: roundMoney((weights.paymentTerms / total) * 100, 1),
    warranty: roundMoney((weights.warranty / total) * 100, 1),
    technicalCompliance: roundMoney((weights.technicalCompliance / total) * 100, 1),
  };
}

export function evaluateRfqQuotations(rfq: RfqComparison): EvaluatedQuotation[] {
  if (rfq.quotations.length === 0) return [];

  const weights = normalizeWeights(rfq.weights);
  const tcos = rfq.quotations.map((q) => calculateQuotationTco(q));
  const minTco = Math.min(...tcos);

  const deliveryVals = rfq.quotations
    .map((q) => q.deliveryTimelineDays)
    .filter((v): v is number => v !== null && v > 0);
  const minDelivery = deliveryVals.length > 0 ? Math.min(...deliveryVals) : null;

  const warrantyVals = rfq.quotations
    .map((q) => q.warrantyMonths)
    .filter((v): v is number => v !== null && v >= 0);
  const maxWarranty = warrantyVals.length > 0 ? Math.max(...warrantyVals) : null;

  const payVals = rfq.quotations
    .map((q) => q.paymentTermsNetDays)
    .filter((v): v is number => v !== null && v >= 0);
  const maxPay = payVals.length > 0 ? Math.max(...payVals) : null;

  const results: EvaluatedQuotation[] = rfq.quotations.map((q, idx) => {
    const tco = tcos[idx];
    const missingCriteria: string[] = [];

    // Cost score: lowest TCO = 100
    const costScore = tco > 0 ? roundMoney(Math.min(100, (minTco / tco) * 100), 1) : 0;

    // Delivery score: fastest delivery = 100
    let deliveryScore: number | null = null;
    if (q.deliveryTimelineDays !== null && q.deliveryTimelineDays > 0 && minDelivery !== null) {
      deliveryScore = roundMoney(Math.min(100, (minDelivery / q.deliveryTimelineDays) * 100), 1);
    } else {
      missingCriteria.push('Delivery Timeline');
    }

    // Payment terms score: longer net credit days favorable to buyer
    let paymentScore: number | null = null;
    if (q.paymentTermsNetDays !== null && maxPay !== null && maxPay > 0) {
      paymentScore = roundMoney(Math.min(100, (q.paymentTermsNetDays / maxPay) * 100), 1);
    } else if (q.paymentTermsNetDays === 0 && maxPay === 0) {
      paymentScore = 100;
    } else {
      missingCriteria.push('Payment Terms');
    }

    // Warranty score: longest warranty = 100
    let warrantyScore: number | null = null;
    if (q.warrantyMonths !== null && maxWarranty !== null && maxWarranty > 0) {
      warrantyScore = roundMoney(Math.min(100, (q.warrantyMonths / maxWarranty) * 100), 1);
    } else {
      missingCriteria.push('Warranty');
    }

    // Technical score
    let technicalScore: number | null = null;
    if (q.technicalScore !== null) {
      technicalScore = roundMoney(Math.max(0, Math.min(100, q.technicalScore)), 1);
    } else if (q.technicalCompliance === 'Compliant') {
      technicalScore = 90;
    } else if (q.technicalCompliance === 'Partial') {
      technicalScore = 60;
    } else if (q.technicalCompliance === 'Non-Compliant') {
      technicalScore = 20;
    } else {
      missingCriteria.push('Technical Compliance');
    }

    let numerator = toDecimal(costScore).times(weights.totalCost);
    let availableWeight = weights.totalCost;

    if (deliveryScore !== null) {
      numerator = numerator.plus(toDecimal(deliveryScore).times(weights.deliveryTime));
      availableWeight += weights.deliveryTime;
    }
    if (paymentScore !== null) {
      numerator = numerator.plus(toDecimal(paymentScore).times(weights.paymentTerms));
      availableWeight += weights.paymentTerms;
    }
    if (warrantyScore !== null) {
      numerator = numerator.plus(toDecimal(warrantyScore).times(weights.warranty));
      availableWeight += weights.warranty;
    }
    if (technicalScore !== null) {
      numerator = numerator.plus(toDecimal(technicalScore).times(weights.technicalCompliance));
      availableWeight += weights.technicalCompliance;
    }

    const weightedScore =
      availableWeight > 0
        ? roundMoney(numerator.dividedBy(availableWeight), 1)
        : 0;

    return {
      quotation: q,
      tco,
      scores: {
        cost: costScore,
        delivery: deliveryScore,
        paymentTerms: paymentScore,
        warranty: warrantyScore,
        technical: technicalScore,
      },
      weightedScore,
      availableWeightPercent: roundMoney(availableWeight, 1),
      rank: 1,
      deltaVsLowestTco: subMoney(tco, minTco),
      missingCriteria,
    };
  });

  // Sort descending by weighted score, tie-break by lowest TCO
  results.sort((a, b) => {
    if (b.weightedScore !== a.weightedScore) return b.weightedScore - a.weightedScore;
    return a.tco - b.tco;
  });

  results.forEach((item, index) => {
    item.rank = index + 1;
  });

  return results;
}
