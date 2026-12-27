/**
 * Payment rules shared by the payment cards.
 *
 * A bank-transfer payment is one record that moves through three steps:
 *   1. intent created      (status "pending")            – waiting for the customer's receipt
 *   2. receipt uploaded    ("pending_review" / "receipt_uploaded") – waiting for an administrator
 *   3. decided             ("approved" / "rejected" / "payment_not_received")
 * Approve, Reject and Payment-not-received are offered only at step 2, once a
 * receipt is on the card. The server enforces the same rule.
 */
import { safeUrl } from '../../lib/format';
import type { PaymentIntent } from '../../types';

export type PaymentStage = 'awaiting_receipt' | 'review' | 'processing' | 'approved' | 'rejected' | 'not_received' | 'expired';
export type PaymentFilter = 'review' | 'awaiting' | 'approved' | 'declined' | 'all';

/** Status values sent to the API for each filter chip. */
export const FILTER_STATUSES: Record<PaymentFilter, string> = {
  review: 'pending_review,receipt_uploaded',
  awaiting: 'pending,awaiting_payment',
  approved: 'approved,active,completed,successful',
  declined: 'rejected,payment_not_received,failed',
  all: '',
};

const norm = (status: unknown) => String(status ?? '').toLowerCase().replace(/[\s-]+/g, '_');

export const receiptUrl = (payment: PaymentIntent): string => safeUrl(payment.receipt_url);

export const stageOf = (payment: PaymentIntent, now = Date.now()): PaymentStage => {
  const status = norm(payment.status);
  if (['approved', 'active', 'completed', 'successful'].includes(status)) return 'approved';
  if (status === 'rejected' || status === 'failed') return 'rejected';
  if (status === 'payment_not_received') return 'not_received';
  if (status === 'processing') return 'processing';
  if (['pending_review', 'receipt_uploaded'].includes(status)) return 'review';
  if (receiptUrl(payment)) return 'review';
  const expires = payment.expires_at ? new Date(payment.expires_at).getTime() : NaN;
  if (Number.isFinite(expires) && expires <= now) return 'expired';
  return 'awaiting_receipt';
};

/** The action buttons appear only when a receipt has been uploaded and the payment is still undecided. */
export const canDecide = (payment: PaymentIntent): boolean => stageOf(payment) === 'review' && !!receiptUrl(payment);

export const STAGE_LABEL: Record<PaymentStage, string> = {
  awaiting_receipt: 'Awaiting receipt',
  review: 'Receipt uploaded — needs review',
  processing: 'Processing',
  approved: 'Approved',
  rejected: 'Rejected',
  not_received: 'Payment not received',
  expired: 'Expired — no receipt',
};
export const STAGE_TONE: Record<PaymentStage, 'green' | 'yellow' | 'red' | 'blue' | 'gray'> = {
  awaiting_receipt: 'gray', review: 'yellow', processing: 'blue', approved: 'green', rejected: 'red', not_received: 'red', expired: 'gray',
};

export const isSubscription = (payment: PaymentIntent): boolean => String(payment.payment_type || payment.paymentType || payment.type || '').toUpperCase().includes('SUBSCRIPTION');

/** Steps 1–3 of the tracker shown on each card: done, current or still to come. */
export const trackerOf = (stage: PaymentStage): ('done' | 'current' | 'todo' | 'failed')[] => {
  switch (stage) {
    case 'awaiting_receipt': return ['done', 'current', 'todo'];
    case 'expired': return ['done', 'failed', 'todo'];
    case 'review': case 'processing': return ['done', 'done', 'current'];
    case 'approved': return ['done', 'done', 'done'];
    default: return ['done', 'done', 'failed'];
  }
};
