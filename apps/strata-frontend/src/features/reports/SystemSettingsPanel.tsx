import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useCan } from '../../services/api/myPermissions';
import { apiErrorMessage, apiWriteErrorMessage } from '../../services/api/vertexApi';
import { fetchAllSchemes, type Scheme } from '../../services/api/strataPropertyApi';
import { fetchBankAccounts, type BankAccount } from '../../services/api/strataReportsApi';
import { fetchAuditEvents, fetchTenantSettings, settingsDiff, updateTenantSettings, type AuditEvent, type TenantSettings } from '../../services/api/adminApi';
import { Alert, Empty, NoAccess, NotConfigurable, adminCls, dateTime } from './adminUi';

const { input, labelCls, primary, secondary, th, td } = adminCls;
const card = 'border border-[#E5EEF5] rounded-xl p-4 space-y-3';

export type SystemSubTab = 'rules' | 'jurisdictions' | 'banking' | 'gst';

/** GET/PATCH /tenant/settings (platform.settings.manage): name, time zone, locale and brand colour. */
const OrganisationSettings: React.FC = () => {
  const [settings, setSettings] = useState<TenantSettings | null>(null);
  const [form, setForm] = useState({ name: '', timezone: '', locale: '', primaryColour: '' });
  const [error, setError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);

  const show = (s: TenantSettings) => {
    setSettings(s);
    setForm({ name: s.name, timezone: s.timezone, locale: s.locale, primaryColour: s.branding.primaryColour ?? '' });
  };
  useEffect(() => {
    fetchTenantSettings()
      .then(show)
      .catch((e) => setError(apiErrorMessage(e, 'The organisation settings could not be loaded.')));
  }, []);

  if (error) return <Alert text={error} />;
  if (!settings) return <p className="text-xs text-[#71849A]">Loading organisation settings…</p>;
  const patch = settingsDiff(settings, form);
  const changed = Object.keys(patch).length > 0;

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setSaveError(null);
    setSaved(false);
    try {
      show(await updateTenantSettings(patch));
      setSaved(true);
    } catch (err) {
      setSaveError(apiWriteErrorMessage(err, 'The settings could not be saved.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className={card} onSubmit={save}>
      <h3 className="text-sm font-bold text-[#102747]">Organisation</h3>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <div>
          <label className={labelCls} htmlFor="set-name">
            Name
          </label>
          <input id="set-name" className={input} value={form.name} maxLength={200} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        </div>
        <div>
          <label className={labelCls} htmlFor="set-tz">
            Time zone (IANA, e.g. Australia/Sydney)
          </label>
          <input id="set-tz" className={input} value={form.timezone} maxLength={64} onChange={(e) => setForm({ ...form, timezone: e.target.value })} />
        </div>
        <div>
          <label className={labelCls} htmlFor="set-locale">
            Locale (e.g. en-AU)
          </label>
          <input id="set-locale" className={input} value={form.locale} onChange={(e) => setForm({ ...form, locale: e.target.value })} />
        </div>
        <div>
          <label className={labelCls} htmlFor="set-colour">
            Brand colour (hex, blank for none)
          </label>
          <input id="set-colour" className={input} value={form.primaryColour} placeholder="#1F3A5F" onChange={(e) => setForm({ ...form, primaryColour: e.target.value })} />
        </div>
      </div>
      <dl className="grid grid-cols-2 md:grid-cols-4 gap-2 text-xs text-[#334B68]">
        <div>
          <dt className="font-bold">Currency</dt>
          <dd>{settings.currency}</dd>
        </div>
        <div>
          <dt className="font-bold">Jurisdiction</dt>
          <dd>{settings.jurisdiction ?? 'Not set'}</dd>
        </div>
        <div>
          <dt className="font-bold">Single sign-on</dt>
          <dd>{settings.sso.configured ? 'Configured' : 'Not configured'}</dd>
        </div>
        <div>
          <dt className="font-bold">Last updated</dt>
          <dd>{dateTime(settings.updatedAt)}</dd>
        </div>
      </dl>
      <Alert text={saveError} />
      {saved ? <p className="text-xs text-emerald-700 font-medium">Saved.</p> : null}
      <div className="flex gap-2">
        <button type="submit" className={primary} disabled={!changed || busy}>
          {busy ? 'Saving…' : 'Save Changes'}
        </button>
        <button type="button" className={secondary} disabled={!changed || busy} onClick={() => show(settings)}>
          Discard
        </button>
      </div>
    </form>
  );
};

/** GET /audit-events (platform.audit.read), newest first, filtered by action. */
const AuditLog: React.FC = () => {
  const [events, setEvents] = useState<AuditEvent[] | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [action, setAction] = useState('');
  const [query, setQuery] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setEvents(null);
    setError(null);
    fetchAuditEvents({ action: query })
      .then((p) => {
        if (!active) return;
        setEvents(p.data);
        setCursor(p.hasMore ? p.nextCursor : null);
      })
      .catch((e) => active && setError(apiErrorMessage(e, 'The audit log could not be loaded.')));
    return () => {
      active = false;
    };
  }, [query]);

  const more = async () => {
    if (!cursor) return;
    try {
      const p = await fetchAuditEvents({ action: query, cursor });
      setEvents((ev) => [...(ev ?? []), ...p.data]);
      setCursor(p.hasMore ? p.nextCursor : null);
    } catch (e) {
      setError(apiErrorMessage(e, 'More audit events could not be loaded.'));
    }
  };

  return (
    <div className={card}>
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-bold text-[#102747]">Audit log</h3>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setQuery(action);
          }}
        >
          <input aria-label="Filter by action" className={`${input} w-64`} value={action} placeholder="Exact action, e.g. tenant.settings.updated" onChange={(e) => setAction(e.target.value)} />
        </form>
      </div>
      <Alert text={error} />
      {events === null && !error ? <p className="text-xs text-[#71849A]">Loading audit log…</p> : null}
      {events && events.length === 0 ? <Empty text="No audit events." /> : null}
      {events && events.length > 0 ? (
        <div className="overflow-x-auto border border-[#E5EEF5] rounded-xl">
          <table className="w-full border-collapse">
            <thead>
              <tr className="bg-[#F8FAFC] border-b border-[#E5EEF5]">
                <th className={th}>When</th>
                <th className={th}>Who</th>
                <th className={th}>Action</th>
                <th className={th}>Record</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F0F5FA]">
              {events.map((ev) => (
                <tr key={ev.id}>
                  <td className={td}>{dateTime(ev.occurredAt)}</td>
                  <td className={td}>{ev.actorEmail ?? `${ev.actorType}${ev.actorId ? ` ${ev.actorId.slice(0, 8)}` : ''}`}</td>
                  <td className={`${td} font-mono`}>{ev.action}</td>
                  <td className={`${td} font-mono`}>{ev.entityType ? `${ev.entityType} ${ev.entityId?.slice(0, 8) ?? ''}` : '-'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
      {cursor ? (
        <button type="button" className={secondary} onClick={more}>
          Load more
        </button>
      ) : null}
    </div>
  );
};

/** Schemes in reach (strata.scheme.read) with the column a sub-tab is about. */
const SchemeTable: React.FC<{ column: 'jurisdiction' | 'gst' }> = ({ column }) => {
  const [schemes, setSchemes] = useState<Scheme[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    fetchAllSchemes()
      .then(setSchemes)
      .catch((e) => setError(apiErrorMessage(e, 'The schemes could not be loaded.')));
  }, []);
  if (error) return <Alert text={error} />;
  if (!schemes) return <p className="text-xs text-[#71849A]">Loading schemes…</p>;
  if (!schemes.length) return <Empty text="No schemes yet." />;
  return (
    <div className="overflow-x-auto border border-[#E5EEF5] rounded-xl">
      <table className="w-full border-collapse">
        <thead>
          <tr className="bg-[#F8FAFC] border-b border-[#E5EEF5]">
            <th className={th}>Scheme</th>
            <th className={th}>Registration</th>
            <th className={th}>{column === 'jurisdiction' ? 'Jurisdiction' : 'GST registered'}</th>
            {column === 'gst' ? <th className={th}>Financial year starts</th> : null}
          </tr>
        </thead>
        <tbody className="divide-y divide-[#F0F5FA]">
          {schemes.map((s) => (
            <tr key={s.id}>
              <td className={`${td} font-bold text-[#102747]`}>{s.name}</td>
              <td className={td}>{s.registrationNo}</td>
              <td className={td}>{column === 'jurisdiction' ? s.jurisdiction : s.gstRegistered ? 'Yes' : 'No'}</td>
              {column === 'gst' ? <td className={td}>{new Date(2000, s.fyStartMonth - 1, 1).toLocaleString('en-AU', { month: 'long' })}</td> : null}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};

/** The trust bank accounts of a scheme (strata.bank.reconcile), read-only. */
const BankAccounts: React.FC = () => {
  const navigate = useNavigate();
  const [schemes, setSchemes] = useState<Scheme[] | null>(null);
  const [schemeId, setSchemeId] = useState('');
  const [accounts, setAccounts] = useState<BankAccount[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    fetchAllSchemes()
      .then((s) => {
        setSchemes(s);
        setSchemeId(s[0]?.id ?? '');
      })
      .catch((e) => setError(apiErrorMessage(e, 'The schemes could not be loaded.')));
  }, []);
  useEffect(() => {
    if (!schemeId) return;
    let active = true;
    setAccounts(null);
    fetchBankAccounts(schemeId)
      .then((a) => active && setAccounts(a))
      .catch((e) => active && setError(apiErrorMessage(e, 'The bank accounts could not be loaded.')));
    return () => {
      active = false;
    };
  }, [schemeId]);
  if (error) return <Alert text={error} />;
  if (!schemes) return <p className="text-xs text-[#71849A]">Loading schemes…</p>;
  if (!schemes.length) return <Empty text="No schemes yet." />;
  return (
    <div className={card}>
      <div className="flex items-end justify-between gap-2">
        <div className="w-72">
          <label className={labelCls} htmlFor="bank-scheme">
            Scheme
          </label>
          <select id="bank-scheme" className={input} value={schemeId} onChange={(e) => setSchemeId(e.target.value)}>
            {schemes.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name} ({s.registrationNo})
              </option>
            ))}
          </select>
        </div>
        <button type="button" className="text-xs font-bold text-[#008F87] hover:underline" onClick={() => navigate('/app/finance/bank-rec')}>
          Bank reconciliation →
        </button>
      </div>
      {accounts === null ? <p className="text-xs text-[#71849A]">Loading bank accounts…</p> : null}
      {accounts && accounts.length === 0 ? <Empty text="This scheme has no bank accounts." /> : null}
      {accounts && accounts.length > 0 ? (
        <table className="w-full border-collapse">
          <thead>
            <tr className="bg-[#F8FAFC] border-b border-[#E5EEF5]">
              <th className={th}>Bank</th>
              <th className={th}>BSB</th>
              <th className={th}>Account</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#F0F5FA]">
            {accounts.map((a) => (
              <tr key={a.id}>
                <td className={`${td} font-bold text-[#102747]`}>{a.bank}</td>
                <td className={td}>{a.bsb ?? '-'}</td>
                <td className={td}>{a.accountLast4 ? `···${a.accountLast4}` : '-'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}
    </div>
  );
};

/**
 * System settings. Only what the API holds is shown: organisation settings and the audit log; scheme jurisdictions,
 * GST registration and bank accounts read-only. Statutory rule sets, jurisdiction rule sets, bank feeds and GST/BAS
 * policies have no API yet, so they are stated as not configurable rather than shown with invented values.
 */
export const SystemSettingsPanel: React.FC<{ subTab: SystemSubTab }> = ({ subTab }) => {
  const { can, loaded } = useCan();
  if (!loaded) return <p className="p-4 text-xs text-[#71849A]">Loading…</p>;
  const settings = can('platform.settings.manage');
  const audit = can('platform.audit.read');
  const schemes = can('strata.scheme.read');
  const bank = can('strata.bank.reconcile');

  return (
    <div className="space-y-4 pt-3">
      {subTab === 'rules' ? (
        <>
          <NotConfigurable what="Statutory rules (interest rates, notice periods, quorum)">Arrears escalation is set per scheme by its arrears policy (Finance › Arrears).</NotConfigurable>
          {settings ? <OrganisationSettings /> : null}
          {audit ? <AuditLog /> : null}
          {!settings && !audit ? <NoAccess /> : null}
        </>
      ) : null}
      {subTab === 'jurisdictions' ? (
        <>
          <NotConfigurable what="Jurisdiction rule sets">Each scheme records its jurisdiction, shown below.</NotConfigurable>
          {schemes ? <SchemeTable column="jurisdiction" /> : <NoAccess />}
        </>
      ) : null}
      {subTab === 'banking' ? (
        <>
          <NotConfigurable what="Electronic bank feeds">Statements are imported per bank account in bank reconciliation.</NotConfigurable>
          {bank && schemes ? <BankAccounts /> : <NoAccess />}
        </>
      ) : null}
      {subTab === 'gst' ? (
        <>
          <NotConfigurable what="GST, BAS and retention policies">Each scheme records whether it is GST registered, shown below.</NotConfigurable>
          {schemes ? <SchemeTable column="gst" /> : <NoAccess />}
        </>
      ) : null}
    </div>
  );
};
