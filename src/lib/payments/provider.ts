export interface CreateOrderInput {
  amount: number;
  currency: string;
  receipt: string;
  notes: Record<string, string>;
}

export interface ProviderOrder {
  id: string;
  amount: number;
  currency: string;
  publicKey: string;
}

export interface VerifiedPayment {
  id: string;
  orderId: string;
  amount: number;
  currency: string;
  captured: boolean;
}

export interface PaymentProvider {
  name: "razorpay" | "test";
  createOrder(input: CreateOrderInput): Promise<ProviderOrder>;
  verifyCapturedPayment(paymentId: string): Promise<VerifiedPayment>;
  requestRefund(paymentId: string, amount: number, notes: Record<string, string>): Promise<{ id: string; status: string }>;
}
