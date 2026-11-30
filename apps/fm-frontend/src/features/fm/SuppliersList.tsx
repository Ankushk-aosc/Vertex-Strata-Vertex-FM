import React, { useEffect, useState } from 'react';
import { DataTable } from '../../components/ui/DataTable';
import { StatusBadge, CATEGORY_STYLES } from '../../components/ui/StatusBadge';
import { problemText } from '../../lib/apiClient';
import { abnDigits, createSupplier, fetchSuppliers, mapApiSupplierToUI } from '../../lib/fmRegistersApi';
import { type Supplier } from '../../types/common';
import { ShieldCheck, Plus, Phone, Mail, X } from 'lucide-react';
import { Toast } from '../../components/ui/Toast';

export const SuppliersList: React.FC = () => {
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const emptyForm = { name: '', taxId: '', trade: 'HVAC & Mechanical', phone: '', email: '' };
  const [form, setForm] = useState(emptyForm);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await fetchSuppliers({ limit: 100 });
        if (!active) return;
        setSuppliers(res.data.map(mapApiSupplierToUI));
        setHasMore(res.nextCursor !== null);
      } catch (e) {
        if (active) setLoadError(problemText(e, 'Suppliers could not be loaded.'));
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const handleAddContractor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) return;
    const taxId = form.taxId.trim() ? abnDigits(form.taxId) : undefined;
    if (taxId === null) {
      setFormError('The ABN must be 11 digits.');
      return;
    }
    setSaving(true);
    setFormError(null);
    try {
      const created = mapApiSupplierToUI(
        await createSupplier({
          name: form.name.trim(),
          ...(taxId ? { taxId } : {}),
          trades: [form.trade],
          ...(form.phone.trim() ? { phone: form.phone.trim() } : {}),
          ...(form.email.trim() ? { email: form.email.trim() } : {}),
        }),
      );
      setSuppliers([created, ...suppliers]);
      setIsAddModalOpen(false);
      setForm(emptyForm);
      setToastMessage(`Contractor "${created.name}" added to the supplier register.`);
    } catch (err) {
      setFormError(problemText(err, 'The contractor could not be added.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="bg-white rounded-xl border border-[#E5EEF5] p-5 sm:p-6 shadow-[0_1px_3px_rgba(8,41,74,0.03)] space-y-4 font-sans">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[#F0F5FA]">
        <div>
          <h1 className="text-lg sm:text-xl font-bold tracking-tight text-[#102747]">
            Contractors & Suppliers Directory
          </h1>
          <p className="text-xs text-[#71849A] mt-0.5 font-medium">
            Verified trades register, Public Liability insurance checks, safeguarding, and ABN validation
          </p>
        </div>

        <button
          onClick={() => setIsAddModalOpen(true)}
          className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#00B5A4] hover:bg-[#008F87] text-white rounded-lg text-xs font-bold shadow-2xs transition cursor-pointer self-start sm:self-auto shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>Add Contractor</span>
        </button>
      </div>

      {loadError && (
        <p role="alert" className="p-3 rounded-xl border border-red-200 bg-red-50 text-xs text-red-700 font-medium">
          {loadError}
        </p>
      )}
      {loading && (
        <p role="status" className="text-xs text-[#334B68] font-medium">
          Loading suppliers…
        </p>
      )}
      {!loading && !loadError && suppliers.length === 0 && (
        <p role="status" className="text-xs text-[#334B68] font-medium">
          No suppliers yet. Use Add Contractor to register the first one.
        </p>
      )}
      {hasMore && (
        <p role="status" className="text-xs text-[#71849A] font-medium">
          Showing the first 100 suppliers by name.
        </p>
      )}

      <DataTable
        data={suppliers}
        keyExtractor={(s) => s.id}
        columns={[
          {
            key: 'name',
            header: 'Contractor Name',
            render: (s) => (
              <div>
                <div className="font-sans font-bold text-[#102747] text-xs">{s.name}</div>
                <div className="font-sans font-normal text-[11px] text-[#71849A]">ABN: {s.taxId || '—'}</div>
              </div>
            ),
          },
          {
            key: 'trades',
            header: 'Trades',
            render: (s) => (
              <div className="flex flex-wrap gap-1">
                {s.trades.map((t, idx) => (
                  <span key={idx} className={`whitespace-nowrap px-2 py-0.5 rounded-md text-[10.5px] font-semibold border ${CATEGORY_STYLES.slate.bg} ${CATEGORY_STYLES.slate.border} ${CATEGORY_STYLES.slate.text}`}>
                    {t}
                  </span>
                ))}
              </div>
            ),
          },
          {
            key: 'complianceStatus',
            header: 'Compliance Status',
            render: (s) => (
              <StatusBadge
                status={s.complianceStatus}
                family={
                  s.complianceStatus === 'compliant'
                    ? 'done'
                    : s.complianceStatus === 'warning'
                      ? 'warning'
                      : 'error'
                }
              />
            ),
          },
          {
            key: 'expiringNext',
            header: 'Cover Expiry Next',
            className: 'whitespace-nowrap',
            render: (s) =>
              s.expiringNext ? (
                <span className="font-sans font-bold text-[#102747] text-xs">{s.expiringNext}</span>
              ) : (
                <span className="text-[11px] text-[#71849A]" title="Expiry dates are kept on each supplier's compliance records">—</span>
              ),
          },
          {
            key: 'openWOsCount',
            header: 'Active WOs',
            align: 'left',
            render: (s) => (
              <span className="font-bold text-[#102747] text-xs">
                {s.openWOsCount ?? <span className="font-normal text-[#71849A]" title="The supplier list does not report work-order counts">—</span>}
              </span>
            ),
          },
          {
            key: 'contact',
            header: 'Contact',
            render: (s) => (
              <div className="text-[11px] space-y-1">
                <div className="flex items-center gap-1.5 text-[#102747] font-bold">
                  <Mail className="w-3.5 h-3.5 text-[#00B5A4]" />
                  <span>{s.email || '—'}</span>
                </div>
                <div className="flex items-center gap-1.5 font-sans font-normal text-[11px] text-[#71849A]">
                  <Phone className="w-3.5 h-3.5 text-[#71849A]" />
                  <span>{s.phone || '—'}</span>
                </div>
              </div>
            ),
          },
        ]}
      />

      {/* Add Contractor Modal */}
      {isAddModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#08294A]/60 backdrop-blur-xs p-4 overflow-y-auto">
          <div className="w-full max-w-md bg-white rounded-2xl shadow-2xl border border-[#CBD5E1] overflow-hidden animate-in fade-in zoom-in-95 my-8">
            <div className="px-5 py-4 bg-[#08294A] text-white flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-5 h-5 text-[#00B5A4]" />
                <h3 className="font-bold text-sm">Register New Trade Contractor</h3>
              </div>
              <button onClick={() => setIsAddModalOpen(false)} className="text-white/70 hover:text-white p-1">
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleAddContractor} className="p-5 space-y-4 text-xs">
              <div>
                <label className="block text-[11px] font-bold text-[#102747] mb-1">Contractor Business Name</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Apex Mechanical & HVAC Services Pty Ltd"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg text-xs font-semibold focus:outline-none focus:border-[#00B5A4]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-[#102747] mb-1">Australian Business # (ABN)</label>
                  <input
                    type="text"
                    inputMode="numeric"
                    placeholder="11 digits"
                    value={form.taxId}
                    onChange={(e) => setForm({ ...form, taxId: e.target.value })}
                    className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg text-xs font-mono font-semibold focus:outline-none focus:border-[#00B5A4]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-[#102747] mb-1">Trade Discipline</label>
                  <select
                    value={form.trade}
                    onChange={(e) => setForm({ ...form, trade: e.target.value })}
                    className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg text-xs font-semibold focus:outline-none focus:border-[#00B5A4]"
                  >
                    <option value="HVAC & Mechanical">HVAC & Mechanical</option>
                    <option value="Fire Safety">Fire Safety</option>
                    <option value="Hydraulics & Plumbing">Hydraulics & Plumbing</option>
                    <option value="Electrical & Automation">Electrical & Automation</option>
                    <option value="Vertical Transport">Vertical Transport</option>
                    <option value="Access Control & Security">Access Control & Security</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-[#102747] mb-1">Contact Phone</label>
                  <input
                    type="text"
                    value={form.phone}
                    onChange={(e) => setForm({ ...form, phone: e.target.value })}
                    className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg text-xs font-semibold focus:outline-none focus:border-[#00B5A4]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-[#102747] mb-1">Dispatch Email</label>
                  <input
                    type="email"
                    value={form.email}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                    className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg text-xs font-semibold focus:outline-none focus:border-[#00B5A4]"
                  />
                </div>
              </div>

              <div className="p-3 bg-[#E6F8F6] border border-[#00B5A4]/30 rounded-lg flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-[#008F87] shrink-0" />
                <span className="text-[11px] text-[#008F87] font-semibold">
                  Add the supplier's insurance and licence records after registering; compliance status follows those records.
                </span>
              </div>

              {formError && (
                <p role="alert" className="p-2.5 rounded-lg border border-red-200 bg-red-50 text-[11px] text-red-700 font-medium">
                  {formError}
                </p>
              )}

              <div className="pt-3 border-t border-[#E5EEF5] flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setIsAddModalOpen(false)}
                  className="px-4 py-2 border border-[#CBD5E1] text-[#334B68] rounded-lg font-bold hover:bg-[#F4F8FC]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 bg-[#00B5A4] hover:bg-[#008F87] disabled:opacity-50 text-white rounded-lg font-bold shadow-2xs"
                >
                  {saving ? 'Registering…' : 'Register Contractor'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {toastMessage && (
        <Toast
          message={toastMessage}
          type="success"
          onClose={() => setToastMessage(null)}
        />
      )}
    </div>
  );
};
