import React, { useState } from 'react';
import { DataTable } from '../../components/ui/DataTable';
import { Users, Phone, Mail, Building } from 'lucide-react';

export const CRMContacts: React.FC = () => {
  const contacts = [
    { id: 'c1', name: 'Alexander Vance', role: 'Committee Chairperson', property: 'The Pacific Heights', email: 'a.vance@example.com', phone: '0412 345 678' },
    { id: 'c2', name: 'David Thorne', role: 'Committee Treasurer', property: 'The Pacific Heights', email: 'thorne_family@example.com', phone: '0434 567 890' },
    { id: 'c3', name: 'Tom Bradley', role: 'Lead Facilities Technician', property: 'Internal Staff', email: 't.bradley@horizonfm.com.au', phone: '0400 999 111' },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            FM CRM Contacts & Directory (SCR-217)
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Key client contacts, building managers, committee liaisons, and technician contacts
          </p>
        </div>
      </div>

      <DataTable
        data={contacts}
        keyExtractor={(c) => c.id}
        columns={[
          { key: 'name', header: 'Contact Name' },
          { key: 'role', header: 'Role' },
          { key: 'property', header: 'Scheme / Property' },
          { key: 'email', header: 'Email' },
          { key: 'phone', header: 'Phone' },
        ]}
      />
    </div>
  );
};
