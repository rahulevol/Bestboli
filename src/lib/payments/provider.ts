export interface CreateOrderInput {
  amount: number;
  currency: string;
  receipt: string;
  notes: Record<string, string>;
}

export class PaymentProviderRequestError extends Error {
  constructor(message: string, public readonly ambiguous: boolean, public readonly status: number | null = null) {
    super(message);
    this.name = "PaymentProviderRequestError";
  }
}

export interface ProviderOrder {
  id: string;
  amount: number;
  currency: string;
  publicKey: string;
}

export type ProviderPaymentStatus = "authorized" | "captured" | "failed" | "refunded" | string;

export interface ProviderPayment {
  id: string;
  orderId: string;
  amount: number;
  currency: string;
  status: ProviderPaymentStatus;
  captured: boolean;
  amountRefunded: number;
  refundStatus: string | null;
  errorCode: string | null;
  errorDescription: string | null;
}

export interface ProviderOrderDetails {
  id: string;
  amount: number;
  amountPaid: number;
  amountDue: number;
  currency: string;
  receipt: string;
  status: string;
}

export interface VerifiedPayment {
  id: string;
  orderId: string;
  amount: number;
  currency: string;
  captured: boolean;
}

export interface VerifiedRefund {
  id: string;
  paymentId: string;
  amount: number;
  currency: string;
  status: string;
  receipt: string | null;
  payment: {
    id: string;
    orderId: string;
    amount: number;
    currency: string;
    amountRefunded: number;
    refundStatus: string | null;
  };
}

export interface RefundRequestInput {
  idempotencyKey: string;
  receipt: string;
  notes: Record<string, string>;
}

export interface PaymentProvider {
  name: "razorpay" | "test";
  createOrder(input: CreateOrderInput): Promise<ProviderOrder>;
  fetchOrder(orderId: string): Promise<ProviderOrderDetails>;
  fetchOrdersByReceipt(receipt: string): Promise<ProviderOrderDetails[]>;
  fetchOrderPayments(orderId: string): Promise<ProviderPayment[]>;
  fetchPayment(paymentId: string): Promise<ProviderPayment>;
  verifyCheckoutSignature(orderId: string, paymentId: string, signature: string): boolean;
  verifyWebhook(rawBody: string, signature: string | null): boolean;
  verifyCapturedPayment(paymentId: string): Promise<VerifiedPayment>;
  verifyProcessedRefund(refundId: string, expectedPaymentId?: string): Promise<VerifiedRefund>;
  requestRefund(paymentId: string, amount: number, input: RefundRequestInput): Promise<{ id: string; status: string }>;
}
