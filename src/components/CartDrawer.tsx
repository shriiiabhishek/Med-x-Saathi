import { useEffect, useState, type FormEvent } from 'react';
import { Minus, Plus, Trash2, X, ShieldAlert, CheckCircle2, FileText, CreditCard } from 'lucide-react';
import { apiRequest } from '../lib/api.ts';
import { formatINR } from '../lib/assets.ts';
import { runRazorpayPaymentAndInvoice, type PaymentConfig } from '../lib/razorpay.ts';
import type {
  DeliveryAddress,
  InvoiceRecord,
  MedicineOrder,
  MedicineProduct,
  PrescriptionRecord,
  SafeUser,
} from '../types.ts';
import { InvoiceModal } from './InvoiceModal.tsx';

export interface CartLine {
  medicine: MedicineProduct;
  quantity: number;
}

interface CartDrawerProps {
  open: boolean;
  items: CartLine[];
  user: SafeUser | null;
  onClose: () => void;
  onUpdateQty: (medicineId: string, qty: number) => void;
  onRemove: (medicineId: string) => void;
  onClearCart: () => void;
  onRequireAuth: () => void;
  onOrderPlaced: (order: MedicineOrder) => void;
  onGoUploadRx: () => void;
}

export function CartDrawer({
  open,
  items,
  user,
  onClose,
  onUpdateQty,
  onRemove,
  onClearCart,
  onRequireAuth,
  onOrderPlaced,
  onGoUploadRx,
}: CartDrawerProps) {
  const [addresses, setAddresses] = useState<DeliveryAddress[]>([]);
  const [prescriptions, setPrescriptions] = useState<PrescriptionRecord[]>([]);
  const [selectedAddressId, setSelectedAddressId] = useState('');
  const [selectedRxId, setSelectedRxId] = useState('');
  const [paymentMode, setPaymentMode] = useState<'razorpay' | 'cod'>('razorpay');
  const [paymentConfig, setPaymentConfig] = useState<PaymentConfig | null>(null);
  const [showNewAddress, setShowNewAddress] = useState(false);

  // Address form
  const [label, setLabel] = useState('Home');
  const [recipientName, setRecipientName] = useState('');
  const [mobile, setMobile] = useState('');
  const [line1, setLine1] = useState('');
  const [city, setCity] = useState('');
  const [stateName, setStateName] = useState('');
  const [pinCode, setPinCode] = useState('');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [confirmedOrder, setConfirmedOrder] = useState<MedicineOrder | null>(null);
  const [generatedInvoice, setGeneratedInvoice] = useState<InvoiceRecord | null>(null);
  const [invoiceModalOpen, setInvoiceModalOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    apiRequest<PaymentConfig>('/api/payments/config')
      .then((cfg) => setPaymentConfig(cfg))
      .catch(() => setPaymentConfig({ mode: 'test_preview', keyId: null, webhookConfigured: false }));
    if (!user) return;
    apiRequest<{ addresses: DeliveryAddress[] }>('/api/addresses')
      .then((res) => {
        setAddresses(res.addresses);
        if (res.addresses.length > 0 && !selectedAddressId) {
          setSelectedAddressId(res.addresses[0].id);
        }
      })
      .catch(() => {});
    apiRequest<{ prescriptions: PrescriptionRecord[] }>('/api/prescriptions')
      .then((res) => {
        setPrescriptions(res.prescriptions);
        if (res.prescriptions.length > 0 && !selectedRxId) {
          setSelectedRxId(res.prescriptions[0].id);
        }
      })
      .catch(() => {});
  }, [open, user]);

  if (!open) return null;

  const subtotal = items.reduce((sum, i) => sum + i.medicine.sellingPrice * i.quantity, 0);
  const deliveryFee = subtotal === 0 || subtotal >= 499 ? 0 : 40;
  const total = subtotal + deliveryFee;
  const requiresRx = items.some((i) => i.medicine.prescriptionRequired);

  const handleSaveAddress = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      const res = await apiRequest<{ address: DeliveryAddress }>('/api/addresses', {
        method: 'POST',
        body: JSON.stringify({
          label,
          recipientName,
          mobile,
          line1,
          city,
          state: stateName || 'India',
          pinCode,
        }),
      });
      setAddresses((prev) => [...prev, res.address]);
      setSelectedAddressId(res.address.id);
      setShowNewAddress(false);
      setLine1('');
      setCity('');
      setPinCode('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save address.');
    }
  };

  const handleCheckout = async () => {
    if (!user) {
      onRequireAuth();
      return;
    }
    setError('');
    if (!selectedAddressId) {
      setError('Please add or select a delivery address.');
      return;
    }
    if (requiresRx && !selectedRxId) {
      setError('Attach a valid prescription for prescription-only medicines before checkout.');
      return;
    }
    setLoading(true);
    try {
      const res = await apiRequest<{ order: MedicineOrder; invoice?: InvoiceRecord }>('/api/orders', {
        method: 'POST',
        body: JSON.stringify({
          items: items.map((i) => ({ medicineId: i.medicine.id, quantity: i.quantity })),
          addressId: selectedAddressId,
          prescriptionId: requiresRx ? selectedRxId : undefined,
          paymentMode,
        }),
      });

      let finalOrder = res.order;
      let finalInvoice: InvoiceRecord | null = res.invoice || null;

      if (paymentMode === 'razorpay') {
        const paid = await runRazorpayPaymentAndInvoice({
          targetType: 'order',
          targetId: res.order.id,
          description: `MedSaathi Medicine Order ${res.order.id}`,
        });
        if (paid.order) finalOrder = paid.order;
        finalInvoice = paid.invoice;
      }

      setConfirmedOrder(finalOrder);
      setGeneratedInvoice(finalInvoice);
      onClearCart();
      onOrderPlaced(finalOrder);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Checkout failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-900/45 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Medicine Cart"
    >
      <div className="bg-white w-full max-w-md h-full flex flex-col border-l border-slate-200">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <h2 className="font-display font-bold text-lg text-slate-900">
            Medicine Cart
          </h2>
          <button
            type="button"
            onClick={() => {
              setConfirmedOrder(null);
              onClose();
            }}
            className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-100 cursor-pointer"
            aria-label="Close cart"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {confirmedOrder ? (
            <div className="space-y-4">
              <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200">
                <div className="flex items-center gap-2 text-emerald-900 font-semibold text-sm">
                  <CheckCircle2 className="w-5 h-5" />
                  <span>
                    {confirmedOrder.paymentStatus === 'paid'
                      ? `Payment Verified & Order Placed (${confirmedOrder.id})`
                      : confirmedOrder.paymentStatus === 'test_paid'
                        ? `Test Payment Complete (${confirmedOrder.id})`
                        : `Order Placed — Cash on Delivery (${confirmedOrder.id})`}
                  </span>
                </div>
                <p className="text-xs text-emerald-800 mt-2 leading-relaxed">
                  Invoice: <span className="font-mono font-semibold">{generatedInvoice?.invoiceNumber || confirmedOrder.invoiceNumber}</span><br />
                  Amount: <span className="font-mono font-semibold">{formatINR(confirmedOrder.totalAmount)}</span><br />
                  {confirmedOrder.razorpayPaymentId && (
                    <>
                      Payment ID: <span className="font-mono">{confirmedOrder.razorpayPaymentId}</span><br />
                    </>
                  )}
                  Status: {confirmedOrder.orderStatus.replace(/_/g, ' ')}
                </p>
              </div>
              {generatedInvoice && (
                <button
                  type="button"
                  onClick={() => setInvoiceModalOpen(true)}
                  className="w-full inline-flex items-center justify-center gap-2 py-2.5 rounded-lg border border-blue-200 bg-blue-50 hover:bg-blue-100 text-blue-800 text-sm font-semibold cursor-pointer"
                >
                  <FileText className="w-4 h-4" />
                  View / Print Invoice
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setConfirmedOrder(null);
                  setGeneratedInvoice(null);
                  setInvoiceModalOpen(false);
                  onClose();
                }}
                className="w-full py-2.5 rounded-lg bg-blue-700 text-white text-sm font-semibold cursor-pointer"
              >
                Continue Browsing
              </button>
            </div>
          ) : items.length === 0 ? (
            <p className="text-sm text-slate-500 text-center py-12">
              Your cart is empty. Browse the medicine catalogue to add items.
            </p>
          ) : (
            <>
              <div className="divide-y divide-slate-200">
                {items.map(({ medicine, quantity }) => (
                  <div key={medicine.id} className="py-3.5 first:pt-0 flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900">{medicine.name}</p>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {medicine.packSize} ·{' '}
                        <span className={medicine.prescriptionRequired ? 'text-red-700 font-medium' : 'text-emerald-700'}>
                          {medicine.prescriptionRequired ? 'Rx Required' : 'OTC'}
                        </span>
                      </p>
                      <div className="mt-2 inline-flex items-center border border-slate-200 rounded-lg">
                        <button
                          type="button"
                          onClick={() => onUpdateQty(medicine.id, quantity - 1)}
                          className="p-1.5 text-slate-600 hover:bg-slate-50 cursor-pointer"
                          aria-label="Decrease quantity"
                        >
                          <Minus className="w-3.5 h-3.5" />
                        </button>
                        <span className="px-3 text-xs font-mono tabular-nums">{quantity}</span>
                        <button
                          type="button"
                          onClick={() => onUpdateQty(medicine.id, quantity + 1)}
                          className="p-1.5 text-slate-600 hover:bg-slate-50 cursor-pointer"
                          aria-label="Increase quantity"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="font-mono text-sm font-semibold text-slate-900 tabular-nums">
                        {formatINR(medicine.sellingPrice * quantity)}
                      </p>
                      <button
                        type="button"
                        onClick={() => onRemove(medicine.id)}
                        className="mt-2 text-slate-400 hover:text-red-600 cursor-pointer"
                        aria-label="Remove item"
                      >
                        <Trash2 className="w-4 h-4 inline" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              {requiresRx && (
                <div className="p-4 rounded-xl bg-red-50/70 border border-red-200 space-y-2.5">
                  <div className="flex items-start gap-2 text-red-900 text-xs font-semibold">
                    <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>Prescription required for pharmacist verification</span>
                  </div>
                  {user ? (
                    prescriptions.length > 0 ? (
                      <select
                        value={selectedRxId}
                        onChange={(e) => setSelectedRxId(e.target.value)}
                        className="w-full px-3 py-2 text-xs bg-white border border-red-200 rounded-lg"
                      >
                        <option value="">Select uploaded or doctor-issued Rx…</option>
                        {prescriptions.map((rx) => (
                          <option key={rx.id} value={rx.id}>
                            {rx.id} — {rx.doctorName} ({rx.issuedDate})
                          </option>
                        ))}
                      </select>
                    ) : (
                      <div className="text-xs text-red-800">
                        <p>No prescriptions found in your account yet.</p>
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onGoUploadRx();
                          }}
                          className="mt-1.5 font-semibold underline cursor-pointer"
                        >
                          Upload a Prescription first
                        </button>
                      </div>
                    )
                  ) : (
                    <p className="text-xs text-red-800">Sign in to attach a valid prescription.</p>
                  )}
                </div>
              )}

              {/* Address Selection */}
              {user && (
                <div className="space-y-3 pt-4 border-t border-slate-200">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-800">Delivery Address</span>
                    <button
                      type="button"
                      onClick={() => setShowNewAddress((s) => !s)}
                      className="text-xs font-semibold text-blue-700 hover:underline cursor-pointer"
                    >
                      {showNewAddress ? 'Cancel' : '+ Add Address'}
                    </button>
                  </div>

                  {showNewAddress ? (
                    <form onSubmit={handleSaveAddress} className="space-y-2.5 text-xs">
                      <div className="grid grid-cols-2 gap-2">
                        <input required placeholder="Label (Home/Work)" value={label} onChange={(e) => setLabel(e.target.value)} className="px-3 py-2 border border-slate-300 rounded-lg" />
                        <input required placeholder="Mobile" value={mobile} onChange={(e) => setMobile(e.target.value)} className="px-3 py-2 border border-slate-300 rounded-lg" />
                      </div>
                      <input required placeholder="Recipient Name" value={recipientName} onChange={(e) => setRecipientName(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
                      <input required placeholder="House / Street / Area" value={line1} onChange={(e) => setLine1(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
                      <div className="grid grid-cols-3 gap-2">
                        <input required placeholder="City" value={city} onChange={(e) => setCity(e.target.value)} className="px-3 py-2 border border-slate-300 rounded-lg" />
                        <input placeholder="State" value={stateName} onChange={(e) => setStateName(e.target.value)} className="px-3 py-2 border border-slate-300 rounded-lg" />
                        <input required placeholder="PIN" value={pinCode} onChange={(e) => setPinCode(e.target.value)} className="px-3 py-2 border border-slate-300 rounded-lg" />
                      </div>
                      <button type="submit" className="w-full py-2 rounded-lg bg-slate-900 text-white font-semibold cursor-pointer">
                        Save Address
                      </button>
                    </form>
                  ) : addresses.length > 0 ? (
                    <select
                      value={selectedAddressId}
                      onChange={(e) => setSelectedAddressId(e.target.value)}
                      className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
                    >
                      {addresses.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.label}: {a.line1}, {a.city} - {a.pinCode}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <p className="text-xs text-slate-500">Add a delivery address to proceed.</p>
                  )}
                </div>
              )}

              {/* Payment mode */}
              <div className="space-y-2 pt-4 border-t border-slate-200">
                <span className="text-xs font-semibold text-slate-800 block">Payment Method (Auto Invoice)</span>
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <button
                    type="button"
                    onClick={() => setPaymentMode('razorpay')}
                    className={`py-2 px-3 rounded-lg border font-medium cursor-pointer flex items-center justify-center gap-1.5 ${
                      paymentMode === 'razorpay'
                        ? 'bg-blue-50 border-blue-600 text-blue-800'
                        : 'border-slate-200 text-slate-700'
                    }`}
                  >
                    <CreditCard className="w-3.5 h-3.5" />
                    Razorpay Online
                  </button>
                  <button
                    type="button"
                    onClick={() => setPaymentMode('cod')}
                    className={`py-2 px-3 rounded-lg border font-medium cursor-pointer ${
                      paymentMode === 'cod'
                        ? 'bg-blue-50 border-blue-600 text-blue-800'
                        : 'border-slate-200 text-slate-700'
                    }`}
                  >
                    Cash on Delivery
                  </button>
                </div>
                <p className="text-[11px] text-slate-500">
                  {paymentConfig?.mode === 'live'
                    ? 'Secure Razorpay checkout enabled — your GST invoice generates automatically after payment.'
                    : 'Sandbox test preview mode — test payment generates an invoice automatically. Add Razorpay keys in Settings > Secrets for live payments.'}
                </p>
              </div>
            </>
          )}
        </div>

        {!confirmedOrder && items.length > 0 && (
          <div className="border-t border-slate-200 p-6 space-y-3 bg-slate-50/70">
            <dl className="space-y-1.5 text-xs text-slate-600">
              <div className="flex justify-between">
                <dt>Subtotal</dt>
                <dd className="font-mono tabular-nums">{formatINR(subtotal)}</dd>
              </div>
              <div className="flex justify-between">
                <dt>Delivery {subtotal >= 499 ? '(Free above ₹499)' : ''}</dt>
                <dd className="font-mono tabular-nums">{deliveryFee === 0 ? 'Free' : formatINR(deliveryFee)}</dd>
              </div>
              <div className="flex justify-between text-sm font-semibold text-slate-900 pt-2 border-t border-slate-200">
                <dt>Total Payable</dt>
                <dd className="font-mono tabular-nums">{formatINR(total)}</dd>
              </div>
            </dl>
            {error && <p className="text-xs text-red-700">{error}</p>}
            <button
              type="button"
              disabled={loading}
              onClick={handleCheckout}
              className="w-full py-2.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold cursor-pointer disabled:opacity-60"
            >
              {!user
                ? 'Sign In to Checkout'
                : loading
                  ? 'Processing Payment & Invoice…'
                  : paymentMode === 'razorpay'
                    ? `Pay ${formatINR(total)} & Generate Invoice`
                    : `Place COD Order (${formatINR(total)})`}
            </button>
          </div>
        )}
      </div>

      {invoiceModalOpen && (
        <InvoiceModal invoice={generatedInvoice} onClose={() => setInvoiceModalOpen(false)} />
      )}
    </div>
  );
}
