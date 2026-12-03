import React, { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ReportsStatementsPanel } from './ReportsStatementsPanel';
import { UsersRolesPanel } from './UsersRolesPanel';
import { SystemSettingsPanel, type SystemSubTab } from './SystemSettingsPanel';

interface ReportsAdministrationProps {
  initialTab?: 'statements' | 'users' | 'system';
  initialSubTab?: SystemSubTab;
}

const SUB_TABS: Array<{ id: SystemSubTab; label: string }> = [
  { id: 'rules', label: 'Organisation & Audit' },
  { id: 'jurisdictions', label: 'Jurisdictions' },
  { id: 'banking', label: 'Bank Accounts' },
  { id: 'gst', label: 'GST & Compliance' },
];

const HEADINGS: Record<'statements' | 'users' | SystemSubTab, { title: string; text: string }> = {
  statements: { title: 'Reports & Financial Statements', text: 'Run a statutory report for a scheme, view it here, or download it as CSV or PDF.' },
  users: { title: 'Users & Roles Administration', text: 'The people in this organisation, their roles, and pending invites.' },
  rules: { title: 'Organisation Settings & Audit Log', text: 'The organisation name, time zone, locale and brand colour, and the record of changes.' },
  jurisdictions: { title: 'State & Territory Jurisdictions', text: 'The jurisdiction each scheme is registered under.' },
  banking: { title: 'Bank Accounts', text: 'The trust bank accounts held for each scheme.' },
  gst: { title: 'GST & Compliance', text: 'GST registration and financial year of each scheme.' },
};

/**
 * Reports, Users & Roles, and Settings on the real API (no sample data). Each panel checks the signed-in user's
 * permissions from GET /me and shows a short notice instead of a request the API would refuse.
 */
export const ReportsAdministration: React.FC<ReportsAdministrationProps> = ({ initialTab = 'statements', initialSubTab = 'rules' }) => {
  const location = useLocation();
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState(initialTab);
  const [systemSubTab, setSystemSubTab] = useState<SystemSubTab>(initialSubTab);

  useEffect(() => setActiveTab(initialTab), [initialTab]);
  useEffect(() => setSystemSubTab(initialSubTab), [initialSubTab, location.pathname]);

  const heading = HEADINGS[activeTab === 'system' ? systemSubTab : activeTab];

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-xl border border-[#E5EEF5] p-5 shadow-[0_1px_3px_rgba(8,41,74,0.03)]">
        <div className="pb-4 border-b border-[#F0F5FA]">
          <h2 className="text-base sm:text-lg font-bold text-[#102747] font-sans">{heading.title}</h2>
          <p className="text-xs text-[#71849A] font-medium mt-0.5 font-sans">{heading.text}</p>
        </div>

        {activeTab === 'system' ? (
          <div className="flex items-center gap-1.5 overflow-x-auto pt-3">
            {SUB_TABS.map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => {
                  setSystemSubTab(f.id);
                  navigate(`/app/settings/${f.id}`);
                }}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer shrink-0 ${
                  systemSubTab === f.id ? 'bg-[#E6F8F6] text-[#008F87] border border-[#00B5A4]/50 font-bold shadow-2xs' : 'text-[#5A6E85] hover:bg-[#F4F8FC] hover:text-[#102747] border border-transparent'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        ) : null}

        {activeTab === 'statements' ? <ReportsStatementsPanel /> : null}
        {activeTab === 'users' ? <UsersRolesPanel /> : null}
        {activeTab === 'system' ? <SystemSettingsPanel subTab={systemSubTab} /> : null}
      </div>
    </div>
  );
};
