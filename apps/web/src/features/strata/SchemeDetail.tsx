import React, { useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { EntityHeader } from '../../components/ui/EntityHeader';
import { DataTable } from '../../components/ui/DataTable';
import { MoneyText } from '../../components/ui/MoneyText';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { Timeline } from '../../components/ui/Timeline';
import { DocumentUploader } from '../../components/ui/DocumentUploader';
import { mockSchemes, mockLots, mockAuditEvents } from '../../lib/mockData';
import { Plus, Users, Receipt, Calendar, Wrench, Shield, FileText, Activity } from 'lucide-react';
import { cn } from '../../lib/utils';

export const SchemeDetail: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const scheme = mockSchemes.find((s) => s.id === id) || mockSchemes[0];

  const [activeTab, setActiveTab] = useState<'overview' | 'lots' | 'budget' | 'timeline' | 'documents'>('overview');

  const tabs = [
    { id: 'overview', label: 'Scheme Overview' },
    { id: 'lots', label: `Lots & Roll (${scheme.lotsCount})` },
    { id: 'budget', label: 'Financial Budget' },
    { id: 'documents', label: 'Documents & By-Laws' },
    { id: 'timeline', label: 'Audit Timeline' },
  ];

  return (
    <div className="space-y-4 max-w-7xl mx-auto">
      {/* 360 Entity Header */}
      <EntityHeader
        title={scheme.name}
        subtitle={`${scheme.registrationNo} • ${scheme.address}`}
        breadcrumbs={[
          { label: 'Schemes', to: '/app/strata/schemes' },
          { label: scheme.name },
        ]}
        status={scheme.status}
        keyFacts={[
          { label: 'Trust Cash', value: <MoneyText cents={scheme.trustCashCents} /> },
          { label: 'Admin Balance', value: <MoneyText cents={scheme.adminCashCents} /> },
          { label: 'Capital Works', value: <MoneyText cents={scheme.capitalWorksCashCents} /> },
          { label: 'Arrears Total', value: <MoneyText cents={scheme.arrearsTotalCents} colored /> },
          { label: 'Jurisdiction', value: scheme.jurisdiction },
          { label: 'Portfolio Lead', value: scheme.manager },
        ]}
        primaryActions={
          <button
            onClick={() => navigate('/app/strata/levies')}
            className="px-3.5 py-2 bg-sky-600 hover:bg-sky-700 text-white rounded-lg text-xs font-semibold shadow-soft transition"
          >
            Issue Quarterly Levy
          </button>
        }
      />

      {/* Navigation Tabs */}
      <div className="flex border-b border-slate-200/80 dark:border-slate-800">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id as any)}
            className={cn(
              'px-4 py-2.5 text-xs font-semibold border-b-2 transition-all -mb-px',
              activeTab === tab.id
                ? 'border-sky-600 text-sky-600 dark:text-sky-400'
                : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
            )}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Tab Panels */}
      {activeTab === 'overview' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200/80 dark:border-slate-800/80 p-5 space-y-4 shadow-soft">
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">Scheme Governance</h3>
            <div className="text-xs space-y-3 text-slate-600 dark:text-slate-300">
              <div className="flex justify-between border-b pb-2 border-slate-100 dark:border-slate-800">
                <span className="text-slate-400">Strata Plan Number</span>
                <span className="font-mono font-bold">{scheme.registrationNo}</span>
              </div>
              <div className="flex justify-between border-b pb-2 border-slate-100 dark:border-slate-800">
                <span className="text-slate-400">Financial Year Starting</span>
                <span>Month {scheme.fyStartMonth} (July)</span>
              </div>
              <div className="flex justify-between border-b pb-2 border-slate-100 dark:border-slate-800">
                <span className="text-slate-400">Billing Cadence</span>
                <span className="capitalize">{scheme.levyFrequency}</span>
              </div>
              <div className="flex justify-between border-b pb-2 border-slate-100 dark:border-slate-800">
                <span className="text-slate-400">GST Registration</span>
                <span>{scheme.gstRegistered ? 'Active GST Registration (ATO compliant)' : 'Not Registered'}</span>
              </div>
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200/80 dark:border-slate-800/80 p-5 space-y-4 shadow-soft">
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">Operational Actions</h3>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <button
                onClick={() => navigate('/app/strata/receipts')}
                className="p-3.5 rounded-xl border border-slate-200/80 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-left transition shadow-soft-sm group"
              >
                <Receipt className="w-5 h-5 text-sky-600 mb-2 transition group-hover:scale-105" />
                <div className="font-semibold text-slate-900 dark:text-slate-100">Post Receipt</div>
                <div className="text-[10px] text-slate-400">Allocate lot payment</div>
              </button>
              <button
                onClick={() => navigate('/app/strata/banking')}
                className="p-3.5 rounded-xl border border-slate-200/80 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-left transition shadow-soft-sm group"
              >
                <Activity className="w-5 h-5 text-emerald-600 mb-2 transition group-hover:scale-105" />
                <div className="font-semibold text-slate-900 dark:text-slate-100">Reconcile Feeds</div>
                <div className="text-[10px] text-slate-400">Match transactions</div>
              </button>
              <button
                onClick={() => navigate('/app/strata/meetings')}
                className="p-3.5 rounded-xl border border-slate-200/80 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-left transition shadow-soft-sm group"
              >
                <Calendar className="w-5 h-5 text-purple-600 mb-2 transition group-hover:scale-105" />
                <div className="font-semibold text-slate-900 dark:text-slate-100">Annual General Meeting</div>
                <div className="text-[10px] text-slate-400">Motions and ballots</div>
              </button>
              <button
                onClick={() => navigate('/app/strata/works')}
                className="p-3.5 rounded-xl border border-slate-200/80 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-left transition shadow-soft-sm group"
              >
                <Wrench className="w-5 h-5 text-amber-600 mb-2 transition group-hover:scale-105" />
                <div className="font-semibold text-slate-900 dark:text-slate-100">Works & Work Orders</div>
                <div className="text-[10px] text-slate-400">Quote comparison</div>
              </button>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'lots' && (
        <DataTable
          data={mockLots}
          keyExtractor={(l) => l.id}
          onRowClick={(l) => navigate(`/app/strata/lots/${l.id}`)}
          columns={[
            { key: 'lotNumber', header: 'Lot #', align: 'center' },
            { key: 'unitLabel', header: 'Unit Label' },
            { key: 'floor', header: 'Building / Floor' },
            { key: 'entitlement', header: 'Entitlement (UOE)', align: 'right' },
            { key: 'ownerName', header: 'Owner' },
            { key: 'ownerEmail', header: 'Contact' },
            {
              key: 'balanceCents',
              header: 'Balance',
              align: 'right',
              render: (l) => <MoneyText cents={l.balanceCents} colored />,
            },
            {
              key: 'arrearsLevel',
              header: 'Status',
              render: (l) =>
                l.arrearsLevel > 0 ? (
                  <StatusBadge status={`Level ${l.arrearsLevel} Arrears`} family="warning" />
                ) : (
                  <StatusBadge status="Current" family="done" />
                ),
            },
          ]}
        />
      )}

      {activeTab === 'budget' && (
        <div className="p-8 bg-white dark:bg-slate-900 rounded-xl border border-slate-200/80 dark:border-slate-800/80 text-center shadow-soft">
          <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 mb-1">Interactive Annual Budget Planner</h3>
          <p className="text-xs text-slate-500 mb-4 max-w-md mx-auto">
            Manage fund lines, prior year actuals, and calculate per-lot levy contributions.
          </p>
          <button
            onClick={() => navigate('/app/strata/budget')}
            className="px-4 py-2 bg-sky-600 text-white rounded-lg text-xs font-semibold shadow-soft hover:bg-sky-700 transition"
          >
            Launch Budget Editor
          </button>
        </div>
      )}

      {activeTab === 'documents' && (
        <div className="space-y-4">
          <DocumentUploader />
        </div>
      )}

      {activeTab === 'timeline' && (
        <Timeline
          items={mockAuditEvents.map((a) => ({
            id: a.id,
            time: a.time,
            actor: a.actor,
            actorRole: a.actorRole,
            action: a.action,
            details: a.changes,
          }))}
        />
      )}
    </div>
  );
};
