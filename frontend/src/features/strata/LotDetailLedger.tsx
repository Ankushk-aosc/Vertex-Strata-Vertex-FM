import React, { useState } from 'react';
import { useParams } from 'react-router-dom';
import { EntityHeader } from '../../components/ui/EntityHeader';
import { LedgerTable } from '../../components/ui/LedgerTable';
import { MoneyText } from '../../components/ui/MoneyText';
import { MoneyInput } from '../../components/ui/MoneyInput';
import { mockLots, mockLedgerEntries } from '../../lib/mockData';
import { LedgerEntry } from '../../types/strata';
import { Plus, CreditCard, Download, FileText, ArrowLeft } from 'lucide-react';
import { useNavigate } from 'react-router-dom';

export const LotDetailLedger: React.FC = () => {
  const { lotId } = useParams<{ lotId: string }>();
  const navigate = useNavigate();
  const lot = mockLots.find((l) => l.id === lotId) || mockLots[1];

  const [entries, setEntries] = useState<LedgerEntry[]>(mockLedgerEntries);
  const [showChargeModal, setShowChargeModal] = useState(false);
  const [chargeAmountCents, setChargeAmountCents] = useState(15000);
  const [chargeDesc, setChargeDesc] = useState('Key Fob Replacement Charge');

  const handleAddCharge = (e: React.FormEvent) => {
    e.preventDefault();
    const newEntry: LedgerEntry = {
      id: `led-${Date.now()}`,
      schemeId: lot.schemeId,
      lotId: lot.id,
      date: new Date().toISOString().split('T')[0],
      type: 'sundry',
      fund: 'administrative',
      description: chargeDesc,
      debitCents: chargeAmountCents,
      creditCents: 0,
      runningBalanceCents: (entries[entries.length - 1]?.runningBalanceCents || 0) + chargeAmountCents,
    };
    setEntries([...entries, newEntry]);
    setShowChargeModal(false);
  };

  return (
    <div className="space-y-4 max-w-7xl mx-auto">
      <button
        onClick={() => navigate(`/app/strata/schemes/${lot.schemeId}`)}
        className="inline-flex items-center gap-1.5 text-xs text-sky-600 hover:underline font-semibold"
      >
        <ArrowLeft className="w-3.5 h-3.5" /> Back to Scheme
      </button>

      <EntityHeader
        title={`${lot.unitLabel} (Lot ${lot.lotNumber})`}
        subtitle={`Owner: ${lot.ownerName} • ${lot.ownerEmail} • ${lot.ownerPhone}`}
        breadcrumbs={[
          { label: 'Schemes', to: '/app/strata/schemes' },
          { label: 'The Pacific Heights', to: `/app/strata/schemes/${lot.schemeId}` },
          { label: `Lot ${lot.lotNumber}` },
        ]}
        status={lot.balanceCents > 0 ? `Level ${lot.arrearsLevel} Arrears` : 'Paid in Full'}
        statusFamily={lot.balanceCents > 0 ? 'warning' : 'done'}
        keyFacts={[
          { label: 'Outstanding Balance', value: <MoneyText cents={lot.balanceCents} colored /> },
          { label: 'Unit Entitlement', value: `${lot.entitlement} UOE` },
          { label: 'Property Type', value: lot.type },
          { label: 'Building Floor', value: `${lot.building} - ${lot.floor}` },
        ]}
        primaryActions={
          <div className="flex items-center gap-2">
            <button
              onClick={() => setShowChargeModal(true)}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-sky-600 hover:bg-sky-700 text-white rounded-lg text-xs font-semibold shadow-soft transition"
            >
              <Plus className="w-4 h-4" />
              <span>Add Sundry Charge</span>
            </button>
            <button
              onClick={() => alert('Statement of Contribution downloaded.')}
              className="flex items-center gap-1.5 px-3 py-1.5 border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 rounded-lg text-xs font-semibold transition shadow-soft-sm"
            >
              <FileText className="w-4 h-4" />
              <span>Statement PDF</span>
            </button>
          </div>
        }
      />

      {/* Lot Ledger Running Balance Table */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
            Lot Contribution Ledger
          </h3>
          <span className="text-xs text-slate-400">Strict DR/CR double-entry accounting</span>
        </div>

        <LedgerTable entries={entries} />
      </div>

      {/* Add Sundry Charge Modal */}
      {showChargeModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4 animate-in fade-in">
          <div className="bg-white dark:bg-slate-900 rounded-xl shadow-soft-lg border border-slate-200 dark:border-slate-800 w-full max-w-sm p-5 space-y-4">
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              Post Sundry Charge to Lot {lot.lotNumber}
            </h3>

            <form onSubmit={handleAddCharge} className="space-y-3.5 text-xs">
              <div>
                <label className="block text-slate-500 mb-1">Charge Description *</label>
                <input
                  type="text"
                  required
                  value={chargeDesc}
                  onChange={(e) => setChargeDesc(e.target.value)}
                  className="w-full p-2.5 rounded-lg border border-slate-300 dark:border-slate-700 dark:bg-slate-800"
                />
              </div>

              <div>
                <label className="block text-slate-500 mb-1">Amount *</label>
                <MoneyInput
                  valueCents={chargeAmountCents}
                  onChangeCents={(cents) => setChargeAmountCents(cents)}
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowChargeModal(false)}
                  className="px-3.5 py-1.5 rounded-lg text-slate-500 hover:bg-slate-100 transition"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 rounded-lg bg-sky-600 text-white font-semibold hover:bg-sky-700 shadow-soft transition"
                >
                  Post Charge
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
