import { Printer, X, CheckCircle2, Clock } from 'lucide-react';
import { formatDateShort, formatINR } from '../lib/assets.ts';
import type { InvoiceRecord } from '../types.ts';

interface InvoiceModalProps {
  invoice: InvoiceRecord | null;
  onClose: () => void;
}

export function InvoiceModal({ invoice, onClose }: InvoiceModalProps) {
  if (!invoice) return null;

  const isPaid = invoice.paymentStatus === 'paid';
  const isTestPaid = invoice.paymentStatus === 'test_paid';

  const statusLabel = isPaid
    ? 'Paid via Razorpay'
    : isTestPaid
      ? 'Test Preview Paid'
      : 'Cash on Delivery (Pending)';

  const handlePrint = () => {
    window.print();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 backdrop-blur-xs p-4 print-only-area"
      role="dialog"
      aria-modal="true"
      aria-label={`Invoice ${invoice.invoiceNumber}`}
    >
      <div className="bg-white rounded-xl border border-slate-200 w-full max-w-2xl max-h-[92vh] overflow-y-auto shadow-xl">
        {/* Top Action Bar (hidden on print) */}
        <div className="sticky top-0 bg-white z-10 flex items-center justify-between px-6 py-4 border-b border-slate-200 no-print">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
            {isPaid || isTestPaid ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-700" />
            ) : (
              <Clock className="w-4 h-4 text-amber-700" />
            )}
            <span>Tax Invoice — {invoice.invoiceNumber}</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handlePrint}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              Print / Save PDF
            </button>
            <button
              type="button"
              onClick={onClose}
              className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-100 cursor-pointer"
              aria-label="Close invoice"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Printable Invoice Body */}
        <div className="p-6 sm:p-8 space-y-6 text-slate-900">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-5 border-b-2 border-blue-700">
            <div>
              <h2 className="font-display font-bold text-2xl text-slate-900 tracking-tight">MedSaathi</h2>
              <p className="text-xs text-slate-600 mt-1">
                India&apos;s Smart Healthcare &amp; Medicine Platform
              </p>
              <p className="text-xs text-slate-500 mt-0.5">
                {invoice.targetType === 'order' ? 'Pharmacy Tax Invoice' : 'Consultation Fee Receipt'}
              </p>
            </div>
            <div className="sm:text-right text-xs space-y-1 font-mono tabular-nums">
              <p className="font-semibold text-sm text-slate-900">{invoice.invoiceNumber}</p>
              <p className="text-slate-600">Date: {formatDateShort(invoice.issuedAt)}</p>
              <p className="text-slate-600">Ref: {invoice.targetId}</p>
              <p
                className={`font-sans font-semibold pt-0.5 ${
                  isPaid ? 'text-emerald-700' : isTestPaid ? 'text-blue-700' : 'text-amber-700'
                }`}
              >
                {statusLabel}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <div className="space-y-1">
              <p className="font-semibold text-slate-500 uppercase tracking-wide text-[10px]">Billed To</p>
              <p className="font-semibold text-sm text-slate-900">{invoice.customerName}</p>
              {invoice.customerMobile && <p className="text-slate-600 font-mono">{invoice.customerMobile}</p>}
              {invoice.customerEmail && <p className="text-slate-600">{invoice.customerEmail}</p>}
              {invoice.billingAddress && <p className="text-slate-600">{invoice.billingAddress}</p>}
            </div>
            <div className="space-y-1 sm:text-right">
              <p className="font-semibold text-slate-500 uppercase tracking-wide text-[10px]">Payment Details</p>
              <p className="text-slate-700">
                Method:{' '}
                <strong className="text-slate-900">
                  {invoice.paymentMethod === 'cod'
                    ? 'Cash on Delivery'
                    : invoice.paymentMethod === 'razorpay_test'
                      ? 'Razorpay (Test Preview)'
                      : 'Razorpay Online'}
                </strong>
              </p>
              {invoice.razorpayPaymentId && (
                <p className="text-slate-600 font-mono break-all">Payment ID: {invoice.razorpayPaymentId}</p>
              )}
              {invoice.razorpayOrderId && (
                <p className="text-slate-500 font-mono break-all">Order ID: {invoice.razorpayOrderId}</p>
              )}
              {invoice.paidAt && (
                <p className="text-slate-600">Paid on: {formatDateShort(invoice.paidAt)}</p>
              )}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="bg-slate-50 border-y border-slate-200 text-slate-600">
                  <th className="py-2.5 px-3 text-left font-semibold">Description</th>
                  <th className="py-2.5 px-3 text-right font-semibold">Qty</th>
                  <th className="py-2.5 px-3 text-right font-semibold">Rate</th>
                  <th className="py-2.5 px-3 text-right font-semibold">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {invoice.items.map((item, i) => (
                  <tr key={i}>
                    <td className="py-3 px-3 text-slate-900">{item.description}</td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700">{item.quantity}</td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700">
                      {formatINR(item.unitPrice)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums font-semibold text-slate-900">
                      {formatINR(item.amount)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex justify-end">
            <dl className="w-full sm:w-72 space-y-1.5 text-xs">
              <div className="flex justify-between text-slate-600">
                <dt>Subtotal</dt>
                <dd className="font-mono tabular-nums">{formatINR(invoice.subtotal)}</dd>
              </div>
              {invoice.deliveryFee > 0 && (
                <div className="flex justify-between text-slate-600">
                  <dt>Delivery Fee</dt>
                  <dd className="font-mono tabular-nums">{formatINR(invoice.deliveryFee)}</dd>
                </div>
              )}
              {invoice.targetType === 'order' ? (
                <>
                  <div className="flex justify-between text-slate-500 pt-1 border-t border-slate-100">
                    <dt>Taxable Value (excl. GST)</dt>
                    <dd className="font-mono tabular-nums">{formatINR(invoice.taxableAmount)}</dd>
                  </div>
                  <div className="flex justify-between text-slate-500">
                    <dt>CGST (6% incl.)</dt>
                    <dd className="font-mono tabular-nums">{formatINR(invoice.cgstAmount)}</dd>
                  </div>
                  <div className="flex justify-between text-slate-500">
                    <dt>SGST (6% incl.)</dt>
                    <dd className="font-mono tabular-nums">{formatINR(invoice.sgstAmount)}</dd>
                  </div>
                </>
              ) : (
                <div className="flex justify-between text-slate-500">
                  <dt>GST (Healthcare Exempt)</dt>
                  <dd className="font-mono tabular-nums">₹0</dd>
                </div>
              )}
              <div className="flex justify-between text-base font-bold text-slate-900 pt-2.5 border-t border-slate-300">
                <dt>Grand Total</dt>
                <dd className="font-mono tabular-nums">{formatINR(invoice.totalAmount)}</dd>
              </div>
            </dl>
          </div>

          {invoice.notes && (
            <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 text-[11px] text-slate-600 leading-relaxed">
              {invoice.notes}
            </div>
          )}

          <p className="text-[11px] text-slate-400 text-center pt-2 border-t border-slate-100">
            This is a computer-generated invoice from MedSaathi and does not require a physical signature.
          </p>
        </div>
      </div>
    </div>
  );
}
