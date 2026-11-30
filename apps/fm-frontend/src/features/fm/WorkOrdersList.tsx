import React, { useState, useEffect } from 'react';
import { DataTable } from '../../components/ui/DataTable';
import { StatusBadge, PriorityBadge } from '../../components/ui/StatusBadge';
import { SLAClock } from '../../components/ui/SLAClock';
import { FilterBar, type FilterChip } from '../../components/ui/FilterBar';
import { type WorkOrder } from '../../types/fm';
import { CreateWorkOrderModal } from './modals/CreateWorkOrderModal';
import { ApiProblemError } from '../../lib/apiClient';
import { createWorkOrderApi, fetchPropertyOptions, fetchWorkOrders, mapApiWorkOrderToUI } from '../../lib/fmApi';
import { Plus } from 'lucide-react';
import { useNavigate } from 'react-router-dom';

export const WorkOrdersList: React.FC = () => {
  const navigate = useNavigate();
  const [wos, setWos] = useState<WorkOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [createError, setCreateError] = useState<string | null>(null);
  const [propertyMap, setPropertyMap] = useState<Record<string, string>>({});

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [propOpts, woRes] = await Promise.all([
          fetchPropertyOptions().catch(() => []),
          fetchWorkOrders({ limit: 50 }),
        ]);
        if (!active) return;
        const pMap: Record<string, string> = {};
        propOpts.forEach((p) => {
          pMap[p.id] = p.name;
        });
        setPropertyMap(pMap);
        setWos(woRes.data.map((item) => mapApiWorkOrderToUI(item, pMap)));
      } catch (e) {
        if (active) setLoadError(problemText(e, 'Work orders could not be loaded.'));
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedPriorities, setSelectedPriorities] = useState<string[]>([]);
  const [chipsState, setChipsState] = useState<{ [id: string]: boolean }>({
    active: false,
    attention: false,
    risk: false,
    breached: false,
    contractor: false,
  });

  const toggleChip = (id: string) => {
    setChipsState((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const togglePriority = (val: string) => {
    setSelectedPriorities((prev) =>
      prev.includes(val) ? prev.filter((p) => p !== val) : [...prev, val]
    );
  };

  const handleClearAll = () => {
    setChipsState({
      active: false,
      attention: false,
      risk: false,
      breached: false,
      contractor: false,
    });
    setSelectedPriorities([]);
    setSearchQuery('');
  };

  // Creates the work order through the API; only the API's saved record is added to the list.
  const handleCreateWO = async (newWO: Partial<WorkOrder>) => {
    setCreateError(null);
    try {
      const created = await createWorkOrderApi({
        propertyId: newWO.propertyId ?? '',
        priority: newWO.priority ?? 'P3',
        category: newWO.category || 'General Maintenance',
        description: newWO.description ?? '',
        ...(newWO.nteAmountCents ? { nte: { amountCents: newWO.nteAmountCents, currency: 'AUD' } } : {}),
        ...(newWO.checklist?.length ? { checklist: newWO.checklist.map((c) => ({ label: c.label })) } : {}),
      });
      setWos((prev) => [mapApiWorkOrderToUI(created, propertyMap), ...prev]);
    } catch (e) {
      setCreateError(problemText(e, 'The work order could not be created.'));
    }
  };

  const priorityLabel =
    selectedPriorities.length === 0
      ? 'Priority'
      : selectedPriorities.length === 1
      ? selectedPriorities[0] === 'P1'
        ? 'P1 Emergency'
        : selectedPriorities[0] === 'P2'
        ? 'P2 Urgent'
        : selectedPriorities[0] === 'P3'
        ? 'P3 Standard'
        : 'P4 Scheduled'
      : `Priority (${selectedPriorities.length})`;

  const filterChips: FilterChip[] = [
    { id: 'active', label: 'Active only', active: !!chipsState.active },
    { id: 'attention', label: 'Needs attention', active: !!chipsState.attention },
    {
      id: 'priority',
      label: priorityLabel,
      active: selectedPriorities.length > 0,
      isDropdown: true,
      dropdownConfig: {
        selectedValues: selectedPriorities,
        options: [
          { value: 'P1', label: 'P1 Emergency', colorDot: 'bg-rose-500' },
          { value: 'P2', label: 'P2 Urgent', colorDot: 'bg-amber-500' },
          { value: 'P3', label: 'P3 Standard', colorDot: 'bg-emerald-500' },
          { value: 'P4', label: 'P4 Scheduled', colorDot: 'bg-slate-400' },
        ],
        onToggle: togglePriority,
        onClear: () => setSelectedPriorities([]),
      },
    },
    { id: 'risk', label: 'At Risk (>80%)', active: !!chipsState.risk },
    { id: 'breached', label: 'Breached', active: !!chipsState.breached },
    { id: 'contractor', label: 'Contractor Assigned', active: !!chipsState.contractor },
  ];

  const isAllActive =
    !chipsState.active &&
    !chipsState.attention &&
    !chipsState.risk &&
    !chipsState.breached &&
    !chipsState.contractor &&
    selectedPriorities.length === 0 &&
    !searchQuery.trim();

  const filteredWOs = wos.filter((w) => {
    // Filter: Active only (exclude completed, verified, closed, cancelled)
    if (chipsState.active) {
      const isActive =
        w.status !== 'completed' &&
        w.status !== 'verified' &&
        w.status !== 'closed' &&
        w.status !== 'cancelled';
      if (!isActive) return false;
    }

    // Filter: Needs attention (P1, at-risk/breached SLA, or triage status)
    if (chipsState.attention) {
      const needsAttention =
        w.slaState === 'at_risk' ||
        w.slaState === 'breached' ||
        w.priority === 'P1' ||
        w.status === 'triage';
      if (!needsAttention) return false;
    }

    // Filter: Priority dropdown selection
    if (selectedPriorities.length > 0 && !selectedPriorities.includes(w.priority)) {
      return false;
    }

    // Filter: At Risk (>80%)
    if (chipsState.risk && w.slaState !== 'at_risk') return false;

    // Filter: Breached
    if (chipsState.breached && w.slaState !== 'breached') return false;

    // Filter: Contractor Assigned
    if (chipsState.contractor && w.assigneeType !== 'contractor') return false;

    // Search query
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      const matchNumber = w.number.toLowerCase().includes(q);
      const matchProperty = w.propertyName.toLowerCase().includes(q);
      const matchCategory = w.category.toLowerCase().includes(q);
      const matchAssignee = w.assigneeName.toLowerCase().includes(q);
      const matchDesc = w.description ? w.description.toLowerCase().includes(q) : false;
      if (!matchNumber && !matchProperty && !matchCategory && !matchAssignee && !matchDesc) {
        return false;
      }
    }

    return true;
  });

  return (
    <div className="bg-white rounded-xl border border-[#E5EEF5] p-5 sm:p-6 shadow-[0_1px_3px_rgba(8,41,74,0.03)] space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-3 border-b border-[#F0F5FA]">
        <div>
          <h1 className="text-lg sm:text-xl font-bold tracking-tight text-[#102747] font-sans">
            Work Orders Directory
          </h1>
          <p className="text-xs text-[#71849A] mt-0.5 font-medium">
            Corrective & planned maintenance jobs with active SLA timers and contractor compliance
          </p>
        </div>

        <button
          onClick={() => setIsCreateModalOpen(true)}
          className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#00B5A4] hover:bg-[#008F87] text-white rounded-lg text-xs font-bold shadow-2xs transition cursor-pointer self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" />
          <span>Create Work Order</span>
        </button>
      </div>

      {(loadError || createError) && (
        <p role="alert" className="p-3 rounded-xl border border-red-200 bg-red-50 text-xs text-red-700 font-medium">
          {loadError || createError}
        </p>
      )}
      {loading && (
        <p role="status" className="text-xs text-[#334B68] font-medium">
          Loading work orders…
        </p>
      )}

      <FilterBar
        chips={filterChips}
        onToggleChip={toggleChip}
        onClearAll={handleClearAll}
        showAllButton={true}
        allLabel="All"
        isAllActive={isAllActive}
        searchValue={searchQuery}
        onSearchChange={setSearchQuery}
        searchPlaceholder="Search work orders by number, property, trade, or assignee..."
      />

      <DataTable
        data={filteredWOs}
        keyExtractor={(wo) => wo.id}
        onRowClick={(wo) => navigate(`/app/fm/work-orders/${wo.id}`)}
        emptyState={
          <div className="py-8 text-center space-y-2">
            <p className="text-sm font-semibold text-[#102747]">No work orders match the selected filters</p>
            <p className="text-xs text-[#71849A]">Try adjusting your filter chips or search keyword</p>
            <button
              onClick={handleClearAll}
              className="mt-2 px-3.5 py-1.5 bg-[#00B5A4] hover:bg-[#008F87] text-white rounded-lg text-xs font-bold transition shadow-2xs"
            >
              Reset All Filters
            </button>
          </div>
        }
        bulkActions={[
          { label: 'Bulk Reassign', action: (ids) => alert(`Reassign ${ids.length} work orders`) },
          { label: 'Cancel', action: (ids) => alert(`Cancel ${ids.length} work orders`), isDestructive: true },
        ]}
        columns={[
          {
            key: 'number',
            header: 'WO Number',
            render: (wo) => <span className="font-sans font-bold text-[#102747] text-xs">{wo.number}</span>,
          },
          {
            key: 'propertyName',
            header: 'Property',
            render: (wo) => <span className="font-sans font-bold text-[#102747] text-xs">{wo.propertyName}</span>,
          },
          {
            key: 'priority',
            header: 'Priority',
            render: (wo) => <PriorityBadge priority={wo.priority} />,
          },
          {
            key: 'category',
            header: 'Category',
            render: (wo) => <span className="font-sans font-bold text-[#102747] text-xs">{wo.category}</span>,
          },
          {
            key: 'status',
            header: 'Status',
            render: (wo) => <StatusBadge status={wo.status} />,
          },
          {
            key: 'assigneeName',
            header: 'Assignee',
            render: (wo) => (
              <div>
                <div className="font-sans font-bold text-[#102747] text-xs">{wo.assigneeName}</div>
                <div className="font-sans font-normal text-[11px] text-[#71849A] capitalize">{wo.assigneeType}</div>
              </div>
            ),
          },
          {
            key: 'slaClock',
            header: 'SLA Countdown',
            render: (wo) => (
              <SLAClock
                dueIsoString={wo.slaDue}
                slaPercentUsed={wo.slaPercentUsed}
                slaState={wo.slaState}
              />
            ),
          },
        ]}
      />

      <CreateWorkOrderModal
        isOpen={isCreateModalOpen}
        onClose={() => setIsCreateModalOpen(false)}
        onSubmit={handleCreateWO}
      />
    </div>
  );
};

function problemText(e: unknown, fallback: string): string {
  if (e instanceof ApiProblemError) {
    if (e.status === 403) return 'You do not have permission for this.';
    return e.detail || e.title || fallback;
  }
  return 'The Vertex API could not be reached. Check your connection and try again.';
}
