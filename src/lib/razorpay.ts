import { apiRequest } from './api.ts';
import type { Appointment, InvoiceRecord, MedicineOrder } from '../types.ts';

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => {
      open: () => void;
      on: (event: string, handler: (resp: Record<string, unknown>) => void) => void;
    };
  }
}

export interface PaymentConfig {
  mode: 'live' | 'test_preview';
  keyId: string | null;
  webhookConfigured: boolean;
}

interface RazorpayOrderResponse {
  alreadyPaid?: boolean;
  mode?: 'live' | 'test_preview';
  keyId?: string | null;
  razorpayOrderId?: string;
  amountPaise?: number;
  currency?: string;
  targetType?: 'order' | 'appointment';
  targetId?: string;
  customer?: { name: string; email: string; contact: string };
  invoice?: InvoiceRecord;
  order?: MedicineOrder;
  appointment?: Appointment;
}

interface VerifyResponse {
  ok: boolean;
  mode: 'live' | 'test_preview';
  invoice: InvoiceRecord;
  order?: MedicineOrder;
  appointment?: Appointment;
}

let scriptPromise: Promise<boolean> | null = null;

export function loadRazorpayScript(): Promise<boolean> {
  if (typeof window === 'undefined') return Promise.resolve(false);
  if (window.Razorpay) return Promise.resolve(true);
  if (scriptPromise) return scriptPromise;

  scriptPromise = new Promise((resolve) => {
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    script.onload = () => resolve(Boolean(window.Razorpay));
    script.onerror = () => {
      scriptPromise = null;
      resolve(false);
    };
    document.body.appendChild(script);
  });
  return scriptPromise;
}

export async function runRazorpayPaymentAndInvoice(params: {
  targetType: 'order' | 'appointment';
  targetId: string;
  description: string;
}): Promise<{
  mode: 'live' | 'test_preview';
  invoice: InvoiceRecord;
  order?: MedicineOrder;
  appointment?: Appointment;
}> {
  const orderResp = await apiRequest<RazorpayOrderResponse>('/api/payments/razorpay/order', {
    method: 'POST',
    body: JSON.stringify({
      targetType: params.targetType,
      targetId: params.targetId,
    }),
  });

  if (orderResp.alreadyPaid && orderResp.invoice) {
    return {
      mode: orderResp.invoice.paymentStatus === 'paid' ? 'live' : 'test_preview',
      invoice: orderResp.invoice,
      order: orderResp.order,
      appointment: orderResp.appointment,
    };
  }

  if (!orderResp.razorpayOrderId) {
    throw new Error('Could not initialize payment order.');
  }

  // Honest Sandbox Test Preview path when Razorpay API keys are not yet configured
  if (orderResp.mode !== 'live' || !orderResp.keyId) {
    const verified = await apiRequest<VerifyResponse>('/api/payments/razorpay/verify', {
      method: 'POST',
      body: JSON.stringify({
        targetType: params.targetType,
        targetId: params.targetId,
        razorpay_order_id: orderResp.razorpayOrderId,
      }),
    });
    return {
      mode: verified.mode,
      invoice: verified.invoice,
      order: verified.order,
      appointment: verified.appointment,
    };
  }

  // Live Razorpay Checkout path
  const loaded = await loadRazorpayScript();
  if (!loaded || !window.Razorpay) {
    throw new Error('Could not load Razorpay Checkout script. Please check your connection and try again.');
  }

  const rzpResult = await new Promise<{
    razorpay_order_id: string;
    razorpay_payment_id: string;
    razorpay_signature: string;
  }>((resolve, reject) => {
    const rzp = new window.Razorpay!({
      key: orderResp.keyId,
      amount: orderResp.amountPaise,
      currency: orderResp.currency || 'INR',
      name: 'MedSaathi',
      description: params.description,
      order_id: orderResp.razorpayOrderId,
      prefill: {
        name: orderResp.customer?.name || '',
        email: orderResp.customer?.email || '',
        contact: orderResp.customer?.contact || '',
      },
      theme: { color: '#0B57D0' },
      handler: (response: Record<string, unknown>) => {
        resolve({
          razorpay_order_id: String(response.razorpay_order_id || ''),
          razorpay_payment_id: String(response.razorpay_payment_id || ''),
          razorpay_signature: String(response.razorpay_signature || ''),
        });
      },
      modal: {
        ondismiss: () => {
          reject(new Error('Payment window closed before completion. You can retry payment from Orders & Invoices.'));
        },
      },
    });
    rzp.on('payment.failed', (resp: Record<string, unknown>) => {
      const errObj = resp?.error as { description?: string } | undefined;
      reject(new Error(errObj?.description || 'Razorpay payment failed. Please try again.'));
    });
    rzp.open();
  });

  const verified = await apiRequest<VerifyResponse>('/api/payments/razorpay/verify', {
    method: 'POST',
    body: JSON.stringify({
      targetType: params.targetType,
      targetId: params.targetId,
      ...rzpResult,
    }),
  });

  return {
    mode: verified.mode,
    invoice: verified.invoice,
    order: verified.order,
    appointment: verified.appointment,
  };
}
