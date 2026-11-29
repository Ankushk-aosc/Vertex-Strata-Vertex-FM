/**
 * Strata register (VX-021; WF-03, FR-ST-01..03): schemes, buildings, lots, ownerships, occupancies and the roll.
 * Scheme creation provisions, in the same transaction: Admin + Capital Works funds (BR-ST-01), the chart of accounts
 * (TRUST_ACCOUNTING.md), the trust bank account and the portal site (EV-032). Audit + outbox via ChangeRecorder.
 */
import { randomUUID } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { addDays } from '@vertex/domain-kit';
import { type SqlBool, sql } from 'kysely';
import type { AppConfig } from '../../config';
import { contactReach, contactReachWhere } from '../../platform/contacts/contacts.controller';
import { APP_CONFIG } from '../../core/config.module';
import { TenantTransaction } from '../../core/database';
import { mapUnique } from '../../core/db-errors';
import { AppError, Errors } from '../../core/errors';
import { FieldCrypto, last4 } from '../../core/field-crypto';
import { type Tx, currentContext } from '../../core/request-context';
import { scopeOf, scopeWhere } from '../../auth/rbac/scope';
import { ChangeRecorder } from '../../events/outbox.service';
import { crn } from '../domain/receivables';
import { CHART_OF_ACCOUNTS, TRUST_BANK_ACCOUNT_CODE } from './chart-of-accounts';

export interface Address {
  line1?: string;
  line2?: string;
  suburb?: string;
  state?: string;
  postcode?: string;
  country?: string;
}

export interface SchemeInput {
  name: string;
  registrationNo: string;
  jurisdiction: string;
  address: Address;
  fyStartMonth?: number;
  levyFrequency: 'monthly' | 'quarterly' | 'half_yearly' | 'annual';
  firstDueDate: string;
  gstRegistered?: boolean;
  trustAccount?: { bank: string; bsb: string; accountNo: string };
}

export interface LotInput {
  lotNumber: string;
  unitLabel?: string;
  floorLabel?: string;
  buildingId?: string;
  entitlement: number;
  lotType?: 'residential' | 'commercial' | 'parking' | 'storage';
}

export interface OwnershipInput {
  contactId: string;
  validFrom: string;
  sharePct?: number;
  ownershipType?: 'owner_occupier' | 'investor' | 'company';
  endCurrentOwnership?: boolean;
}

/**
 * Placeholder used when a scheme is created without trust account details (SchemeCreate in OPENAPI.yaml has none).
 * Flagged in Plane: the real account must be entered before banking (VX-023+).
 */
export const PENDING_TRUST_ACCOUNT = { bank: 'To be confirmed', bsb: '000-000', accountNo: '0000' };

const toDate = (v: unknown) => (v instanceof Date ? v.toISOString().slice(0, 10) : (v as string | null));

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = Record<string, any>;

export function schemeDto(r: Row, portalBase: string) {
  return {
    id: r.id,
    name: r.name,
    registrationNo: r.registration_no,
    jurisdiction: r.jurisdiction,
    address: r.address,
    fyStartMonth: r.fy_start_month,
    levyFrequency: r.levy_frequency,
    firstDueDate: toDate(r.first_due_date),
    gstRegistered: r.gst_registered,
    status: r.status,
    lotCount: r.lot_count === undefined ? undefined : Number(r.lot_count),
    totalEntitlement: r.total_entitlement === undefined ? undefined : Number(r.total_entitlement),
    portalUrl: `${portalBase}/portal/${r.id}`,
    version: r.version,
  };
}

export function lotDto(r: Row, owners: Array<{ contactId: string; name: string; sharePct: number }> = []) {
  return {
    id: r.id,
    schemeId: r.scheme_id,
    buildingId: r.building_id,
    lotNumber: r.lot_number,
    unitLabel: r.unit_label,
    floorLabel: r.floor_label,
    entitlement: r.entitlement,
    lotType: r.lot_type,
    crn: r.crn,
    owners,
  };
}

export const ownershipDto = (r: Row) => ({
  id: r.id,
  lotId: r.lot_id,
  contactId: r.contact_id,
  sharePct: Number(r.share_pct),
  ownershipType: r.ownership_type,
  isPrimary: r.is_primary,
  validFrom: toDate(r.valid_from),
  validTo: toDate(r.valid_to),
});

export const contactName = (c: Row) => (c.kind === 'company' ? c.company_name : [c.first_name, c.last_name].filter(Boolean).join(' ')) ?? '';

@Injectable()
export class RegisterService {
  constructor(
    private readonly tenantTx: TenantTransaction,
    private readonly changes: ChangeRecorder,
    private readonly crypto: FieldCrypto,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  /** The owner portal is part of the Strata app, on its own domain. */
  get portalBase() {
    return this.config.STRATA_APP_URL;
  }

  private get tx(): Tx {
    return this.tenantTx.current();
  }

  // ------------------------------------------------------------------ schemes

  async createScheme(input: SchemeInput) {
    const tx = this.tx;
    const tenantId = this.tenantTx.currentTenantId();
    const id = randomUUID();
    const scheme = await mapUnique(
      () =>
        tx
          .insertInto('strata.schemes')
          .values({
            id,
            tenant_id: tenantId,
            name: input.name,
            registration_no: input.registrationNo,
            jurisdiction: input.jurisdiction,
            address: JSON.stringify(input.address),
            fy_start_month: input.fyStartMonth ?? 7,
            levy_frequency: input.levyFrequency,
            first_due_date: input.firstDueDate,
            gst_registered: input.gstRegistered ?? false,
          })
          .returningAll()
          .executeTakeFirstOrThrow(),
      [{ match: 'registration_no', code: 'DUPLICATE_REGISTRATION_NO', detail: 'A scheme with this registration number already exists in this jurisdiction' }],
    );

    // BR-ST-01: exactly one Admin and one Capital Works fund (unique index one_admin_cw_fund enforces it).
    const funds = { admin: randomUUID(), capital_works: randomUUID() };
    await tx
      .insertInto('strata.funds')
      .values([
        { id: funds.admin, tenant_id: tenantId, scheme_id: id, type: 'admin', name: 'Administrative fund' },
        { id: funds.capital_works, tenant_id: tenantId, scheme_id: id, type: 'capital_works', name: 'Capital works fund' },
      ])
      .execute();

    const accounts = CHART_OF_ACCOUNTS.map((a) => ({
      id: randomUUID(),
      tenant_id: tenantId,
      scheme_id: id,
      code: a.code,
      name: a.name,
      type: a.type,
      fund_id: a.fund ? funds[a.fund] : null,
    }));
    await tx.insertInto('strata.gl_accounts').values(accounts).execute();

    const trust = input.trustAccount ?? PENDING_TRUST_ACCOUNT;
    const bankId = randomUUID();
    await tx
      .insertInto('strata.bank_accounts')
      .values({
        id: bankId,
        tenant_id: tenantId,
        scheme_id: id,
        bank: trust.bank,
        bsb: trust.bsb,
        account_no_enc: this.crypto.encrypt(trust.accountNo, `strata.bank_accounts:${tenantId}:${bankId}`),
        account_last4: last4(trust.accountNo),
        gl_account_id: accounts.find((a) => a.code === TRUST_BANK_ACCOUNT_CODE)!.id,
      })
      .execute();

    await tx.insertInto('strata.portal_sites').values({ id: randomUUID(), tenant_id: tenantId, scheme_id: id, status: 'live' }).execute();

    const dto = schemeDto({ ...scheme, lot_count: 0, total_entitlement: 0 }, this.portalBase);
    await this.changes.record(
      tx,
      { action: 'strata.scheme.created', entityType: 'scheme', entityId: id, after: { ...dto, trustAccountPending: !input.trustAccount } },
      { type: 'strata.scheme.created', subject: { type: 'scheme', id }, data: { schemeId: id, name: input.name, registrationNo: input.registrationNo } },
    );
    return dto;
  }

  private schemeQuery() {
    return this.tx
      .selectFrom('strata.schemes as s')
      .selectAll('s')
      .select([
        sql<number>`(SELECT count(*) FROM strata.lots l WHERE l.scheme_id = s.id AND l.deleted_at IS NULL)`.as('lot_count'),
        sql<number>`(SELECT coalesce(sum(entitlement), 0) FROM strata.lots l WHERE l.scheme_id = s.id AND l.deleted_at IS NULL)`.as('total_entitlement'),
      ])
      .where('s.deleted_at', 'is', null)
      // VX-007: only schemes the caller reaches for strata.scheme.read.
      .where((eb) => scopeWhere(eb, scopeOf(currentContext()?.principal, 'strata.scheme.read'), { scheme: 's.id' }));
  }

  listSchemesQuery() {
    return this.schemeQuery();
  }

  async getScheme(id: string) {
    const row = await this.schemeQuery().where('s.id', '=', id).executeTakeFirst();
    if (!row) throw Errors.notFound();
    return row as Row;
  }

  async updateScheme(id: string, version: number, patch: Partial<Pick<SchemeInput, 'name' | 'address' | 'fyStartMonth' | 'levyFrequency' | 'firstDueDate' | 'gstRegistered'>>) {
    const before = await this.getScheme(id);
    const set: Row = {};
    if (patch.name !== undefined) set.name = patch.name;
    if (patch.address !== undefined) set.address = JSON.stringify(patch.address);
    if (patch.fyStartMonth !== undefined) set.fy_start_month = patch.fyStartMonth;
    if (patch.levyFrequency !== undefined) set.levy_frequency = patch.levyFrequency;
    if (patch.firstDueDate !== undefined) set.first_due_date = patch.firstDueDate;
    if (patch.gstRegistered !== undefined) set.gst_registered = patch.gstRegistered;
    const updated = await this.tx
      .updateTable('strata.schemes')
      .set({ ...set, version: sql`version + 1` })
      .where('id', '=', id)
      .where('version', '=', version)
      .returning('id')
      .executeTakeFirst();
    if (!updated) throw Errors.versionConflict();
    const after = await this.getScheme(id);
    await this.changes.record(
      this.tx,
      { action: 'strata.scheme.updated', entityType: 'scheme', entityId: id, before: schemeDto(before, this.portalBase), after: schemeDto(after, this.portalBase) },
      { type: 'strata.scheme.updated', subject: { type: 'scheme', id }, data: { schemeId: id, fields: Object.keys(patch) } },
    );
    return after;
  }

  async funds(schemeId: string) {
    await this.getScheme(schemeId);
    return this.tx.selectFrom('strata.funds').select(['id', 'type', 'name']).where('scheme_id', '=', schemeId).orderBy('type').execute();
  }

  // ------------------------------------------------------------------ buildings

  async createBuilding(schemeId: string, input: { name: string; address?: Address }) {
    await this.getScheme(schemeId);
    const row = await this.tx
      .insertInto('strata.buildings')
      .values({ id: randomUUID(), tenant_id: this.tenantTx.currentTenantId(), scheme_id: schemeId, name: input.name, address: input.address ? JSON.stringify(input.address) : null })
      .returningAll()
      .executeTakeFirstOrThrow();
    await this.changes.record(
      this.tx,
      { action: 'strata.building.created', entityType: 'building', entityId: row.id, after: row },
      { type: 'strata.building.created', subject: { type: 'building', id: row.id }, data: { schemeId, buildingId: row.id } },
    );
    return { id: row.id, schemeId, name: row.name, address: row.address };
  }

  async buildings(schemeId: string) {
    await this.getScheme(schemeId);
    const rows = await this.tx.selectFrom('strata.buildings').selectAll().where('scheme_id', '=', schemeId).orderBy('name').execute();
    return rows.map((r) => ({ id: r.id, schemeId, name: r.name, address: r.address }));
  }

  // ------------------------------------------------------------------ lots

  async createLot(schemeId: string, input: LotInput) {
    const scheme = await this.getScheme(schemeId);
    if (!/^\d{1,4}$/.test(input.lotNumber)) {
      // The CRN embeds the lot number (LEVY_ENGINE.md); non-numeric lot numbers are not specified (flagged).
      throw Errors.validation([{ path: '/lotNumber', code: 'INVALID', message: 'must be a number from 1 to 9999 (used in the payment reference)' }]);
    }
    if (input.buildingId) {
      const b = await this.tx.selectFrom('strata.buildings').select('id').where('id', '=', input.buildingId).where('scheme_id', '=', schemeId).executeTakeFirst();
      if (!b) throw Errors.validation([{ path: '/buildingId', code: 'NOT_FOUND', message: 'is not a building of this scheme' }]);
    }
    const id = randomUUID();
    const row = await mapUnique(
      () =>
        this.tx
          .insertInto('strata.lots')
          .values({
            id,
            tenant_id: this.tenantTx.currentTenantId(),
            scheme_id: schemeId,
            building_id: input.buildingId ?? null,
            lot_number: String(Number(input.lotNumber)),
            unit_label: input.unitLabel ?? null,
            floor_label: input.floorLabel ?? null,
            entitlement: input.entitlement,
            lot_type: input.lotType ?? 'residential',
            crn: crn(scheme.registration_no, Number(input.lotNumber)),
          })
          .returningAll()
          .executeTakeFirstOrThrow(),
      [
        { match: 'lot_number', code: 'DUPLICATE_LOT_NUMBER', detail: 'This lot number already exists in the scheme' },
        { match: 'crn', code: 'DUPLICATE_CRN', detail: 'Another lot in this tenant already has this payment reference' },
      ],
    );
    await this.changes.record(
      this.tx,
      { action: 'strata.lot.created', entityType: 'lot', entityId: id, after: lotDto(row) },
      { type: 'strata.lot.created', subject: { type: 'lot', id }, data: { schemeId, lotId: id, lotNumber: row.lot_number, entitlement: row.entitlement } },
    );
    return lotDto(row);
  }

  /** Lots the caller reaches for strata.lot.read (scheme scope, lot scope or own lots). */
  private lotScope() {
    const scope = scopeOf(currentContext()?.principal, 'strata.lot.read');
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return (eb: any) => scopeWhere(eb, scope, { scheme: 'scheme_id', lot: 'id' });
  }

  lotsQuery(schemeId: string) {
    return this.tx.selectFrom('strata.lots').selectAll().where('scheme_id', '=', schemeId).where('deleted_at', 'is', null).where(this.lotScope());
  }

  async getLot(id: string) {
    const row = await this.tx.selectFrom('strata.lots').selectAll().where('id', '=', id).where('deleted_at', 'is', null).where(this.lotScope()).executeTakeFirst();
    if (!row) throw Errors.notFound();
    return row as Row;
  }

  async updateLot(id: string, patch: Partial<Pick<LotInput, 'unitLabel' | 'floorLabel' | 'entitlement' | 'lotType'>>) {
    const before = await this.getLot(id);
    const set: Row = {};
    if (patch.unitLabel !== undefined) set.unit_label = patch.unitLabel;
    if (patch.floorLabel !== undefined) set.floor_label = patch.floorLabel;
    if (patch.entitlement !== undefined) set.entitlement = patch.entitlement;
    if (patch.lotType !== undefined) set.lot_type = patch.lotType;
    if (Object.keys(set).length === 0) return lotDto(before, await this.currentOwners([id]).then((m) => m.get(id) ?? []));
    const row = await this.tx.updateTable('strata.lots').set(set).where('id', '=', id).returningAll().executeTakeFirstOrThrow();
    await this.changes.record(
      this.tx,
      { action: 'strata.lot.updated', entityType: 'lot', entityId: id, before: lotDto(before), after: lotDto(row) },
      { type: 'strata.lot.updated', subject: { type: 'lot', id }, data: { lotId: id, fields: Object.keys(patch) } },
    );
    return lotDto(row, (await this.currentOwners([id])).get(id) ?? []);
  }

  /** Owners whose ownership covers `asAt` (default today), keyed by lot. */
  async currentOwners(lotIds: string[], asAt = new Date().toISOString().slice(0, 10)) {
    const map = new Map<string, Array<{ contactId: string; name: string; sharePct: number }>>();
    if (lotIds.length === 0) return map;
    const rows = await this.tx
      .selectFrom('strata.ownerships as o')
      .innerJoin('platform.contacts as c', 'c.id', 'o.contact_id')
      .select(['o.lot_id', 'o.contact_id', 'o.share_pct', 'c.kind', 'c.first_name', 'c.last_name', 'c.company_name'])
      .where('o.lot_id', 'in', lotIds)
      .where('o.valid_from', '<=', asAt)
      .where((eb) => eb.or([eb('o.valid_to', 'is', null), eb('o.valid_to', '>=', asAt)]))
      .orderBy('o.is_primary', 'desc')
      .execute();
    for (const r of rows) {
      const list = map.get(r.lot_id) ?? [];
      list.push({ contactId: r.contact_id, name: contactName(r), sharePct: Number(r.share_pct) });
      map.set(r.lot_id, list);
    }
    return map;
  }

  // ------------------------------------------------------------------ ownerships & occupancies

  /**
   * BRD SF-02: the ownership and occupancy register is staff work. Routes are gated by strata.contact.manage, which
   * owners and occupiers hold as "own" (their profile only), so the register needs staff reach (tenant, scheme or lot
   * scope): "own" only ⇒ 403; a lot outside the staff reach ⇒ 404. Returns the lot.
   */
  private async registerLot(lotId: string) {
    const reach = contactReach(currentContext()?.principal);
    if (!(reach.all || reach.schemeIds.length || reach.lotIds.length)) throw Errors.forbidden('Only staff can change or read the ownership register');
    const row = await this.tx
      .selectFrom('strata.lots')
      .selectAll()
      .where('id', '=', lotId)
      .where('deleted_at', 'is', null)
      .where(reach.all ? sql<SqlBool>`true` : sql<SqlBool>`(scheme_id = ANY(${reach.schemeIds}::uuid[]) OR id = ANY(${reach.lotIds}::uuid[]))`)
      .executeTakeFirst();
    if (!row) throw Errors.notFound();
    return row as Row;
  }

  /** The contact must exist and be within the caller's contact reach (SF-01), else 422 as for a missing one. */
  private async assertContact(contactId: string) {
    const c = await this.tx
      .selectFrom('platform.contacts')
      .select('id')
      .where('id', '=', contactId)
      .where('deleted_at', 'is', null)
      .where(contactReachWhere(contactReach(currentContext()?.principal)))
      .executeTakeFirst();
    if (!c) throw Errors.validation([{ path: '/contactId', code: 'NOT_FOUND', message: 'contact not found' }]);
  }

  /**
   * Adds an ownership. With endCurrentOwnership (default true) this is a transfer: every open ownership of the lot
   * ends the day before `validFrom` (VX-021 AC; OPENAPI /strata/lots/{id}/ownerships). With
   * endCurrentOwnership=false it is a co-owner: the shares of the lot's owners on or after `validFrom` plus the new
   * share may not exceed 100% (FORMS.md "share sums 100"; QA-D12), or it is 409 SHARE_TOTAL_EXCEEDED.
   */
  async addOwnership(lotId: string, input: OwnershipInput) {
    const lot = await this.registerLot(lotId);
    await this.assertContact(input.contactId);
    const tx = this.tx;
    const ended: Row[] = [];
    if (input.endCurrentOwnership !== false) {
      const open = await tx.selectFrom('strata.ownerships').selectAll().where('lot_id', '=', lotId).where('valid_to', 'is', null).forUpdate().execute();
      const dayBefore = addDays(input.validFrom, -1);
      for (const o of open) {
        if (toDate(o.valid_from)! > dayBefore) {
          throw new AppError(422, 'VALIDATION_FAILED', {
            detail: 'The new ownership must start after the current ownership started',
            errors: [{ path: '/validFrom', code: 'BEFORE_CURRENT_OWNERSHIP', message: `must be after ${toDate(o.valid_from)}` }],
          });
        }
        ended.push(await tx.updateTable('strata.ownerships').set({ valid_to: dayBefore }).where('id', '=', o.id).returningAll().executeTakeFirstOrThrow());
      }
    }
    const share = input.sharePct ?? 100;
    if (input.endCurrentOwnership === false) {
      // The lot row is locked so two co-owners added at once cannot both pass the check (even on a lot with no
      // owner yet). The new ownership is open-ended, so every ownership still running on or after validFrom overlaps it.
      await tx.selectFrom('strata.lots').select('id').where('id', '=', lotId).forUpdate().executeTakeFirstOrThrow();
      const overlapping = await tx
        .selectFrom('strata.ownerships')
        .select(['id', 'share_pct'])
        .where('lot_id', '=', lotId)
        .where((eb) => eb.or([eb('valid_to', 'is', null), eb('valid_to', '>=', input.validFrom)]))
        .forUpdate()
        .execute();
      // Shares are numeric(5,2); compare in hundredths so 33.33 + 33.33 + 33.34 is exactly 100.
      const totalHundredths = overlapping.reduce((sum, o) => sum + Math.round(Number(o.share_pct) * 100), 0) + Math.round(share * 100);
      if (totalHundredths > 10_000) {
        throw new AppError(409, 'SHARE_TOTAL_EXCEEDED', {
          detail: `The lot's ownership shares would total ${(totalHundredths / 100).toFixed(2)}%; they may not exceed 100%`,
          errors: [{ path: '/sharePct', code: 'SHARE_TOTAL_EXCEEDED', message: `at most ${((10_000 - (totalHundredths - Math.round(share * 100))) / 100).toFixed(2)} is available` }],
        });
      }
    }
    const row = await tx
      .insertInto('strata.ownerships')
      .values({
        id: randomUUID(),
        tenant_id: this.tenantTx.currentTenantId(),
        lot_id: lotId,
        contact_id: input.contactId,
        share_pct: share,
        ownership_type: input.ownershipType ?? 'owner_occupier',
        is_primary: true,
        valid_from: input.validFrom,
      })
      .returningAll()
      .executeTakeFirstOrThrow();
    await this.changes.record(
      tx,
      { action: 'strata.ownership.changed', entityType: 'lot', entityId: lotId, before: ended.map(ownershipDto), after: ownershipDto(row) },
      {
        type: 'strata.ownership.changed',
        subject: { type: 'lot', id: lotId },
        data: { schemeId: lot.scheme_id, lotId, ownershipId: row.id, contactId: input.contactId, validFrom: input.validFrom, ended: ended.map((e) => e.id) },
      },
    );
    return { ...ownershipDto(row), ended: ended.map(ownershipDto) };
  }

  async ownerships(lotId: string) {
    await this.registerLot(lotId);
    const rows = await this.tx
      .selectFrom('strata.ownerships as o')
      .leftJoin('platform.contacts as c', 'c.id', 'o.contact_id')
      .selectAll('o')
      .select(['c.kind', 'c.first_name', 'c.last_name', 'c.company_name'])
      .where('o.lot_id', '=', lotId)
      .orderBy('o.valid_from', 'desc')
      .execute();
    // contactName is promised by OPENAPI /strata/lots/{id}/ownerships (BACKEND_AUDIT B6).
    return rows.map((r) => ({ ...ownershipDto(r), contactName: r.kind ? contactName(r) || null : null }));
  }

  async endOwnership(id: string, validTo: string) {
    const o = await this.tx.selectFrom('strata.ownerships').selectAll().where('id', '=', id).forUpdate().executeTakeFirst();
    if (!o) throw Errors.notFound();
    const lot = await this.registerLot(o.lot_id); // reach before any state is revealed or changed
    if (o.valid_to) throw new AppError(409, 'INVALID_STATE_TRANSITION', { detail: 'The ownership has already ended' });
    if (validTo < toDate(o.valid_from)!) throw Errors.validation([{ path: '/validTo', code: 'BEFORE_START', message: 'must not be before the ownership started' }]);
    const row = await this.tx.updateTable('strata.ownerships').set({ valid_to: validTo }).where('id', '=', id).returningAll().executeTakeFirstOrThrow();
    await this.changes.record(
      this.tx,
      { action: 'strata.ownership.changed', entityType: 'lot', entityId: o.lot_id, before: ownershipDto(o), after: ownershipDto(row) },
      { type: 'strata.ownership.changed', subject: { type: 'lot', id: o.lot_id }, data: { schemeId: lot.scheme_id, lotId: o.lot_id, ownershipId: id, validTo } },
    );
    return ownershipDto(row);
  }

  async addOccupancy(lotId: string, input: { contactId: string; validFrom: string; validTo?: string }) {
    await this.registerLot(lotId);
    await this.assertContact(input.contactId);
    if (input.validTo && input.validTo < input.validFrom) throw Errors.validation([{ path: '/validTo', code: 'BEFORE_START', message: 'must not be before validFrom' }]);
    const row = await this.tx
      .insertInto('strata.occupancies')
      .values({ id: randomUUID(), tenant_id: this.tenantTx.currentTenantId(), lot_id: lotId, contact_id: input.contactId, valid_from: input.validFrom, valid_to: input.validTo ?? null })
      .returningAll()
      .executeTakeFirstOrThrow();
    await this.changes.record(
      this.tx,
      { action: 'strata.occupancy.created', entityType: 'lot', entityId: lotId, after: row },
      { type: 'strata.occupancy.created', subject: { type: 'lot', id: lotId }, data: { lotId, contactId: input.contactId } },
    );
    return { id: row.id, lotId, contactId: row.contact_id, validFrom: toDate(row.valid_from), validTo: toDate(row.valid_to) };
  }

  async occupancies(lotId: string) {
    await this.registerLot(lotId);
    const rows = await this.tx.selectFrom('strata.occupancies').selectAll().where('lot_id', '=', lotId).orderBy('valid_from', 'desc').execute();
    return rows.map((r) => ({ id: r.id, lotId, contactId: r.contact_id, validFrom: toDate(r.valid_from), validTo: toDate(r.valid_to) }));
  }

  /** Strata roll as at a date: every lot with its owners and occupiers (FR-ST-01; GET /strata/schemes/{id}/roll). */
  async roll(schemeId: string, asAt = new Date().toISOString().slice(0, 10)) {
    const scheme = await this.getScheme(schemeId);
    const lots = await this.lotsQuery(schemeId).orderBy(sql`lot_number::int`).execute();
    const ids = lots.map((l) => l.id);
    const owners = await this.currentOwners(ids, asAt);
    const occ =
      ids.length === 0
        ? []
        : await this.tx
            .selectFrom('strata.occupancies as o')
            .innerJoin('platform.contacts as c', 'c.id', 'o.contact_id')
            .select(['o.lot_id', 'o.contact_id', 'c.kind', 'c.first_name', 'c.last_name', 'c.company_name'])
            .where('o.lot_id', 'in', ids)
            .where('o.valid_from', '<=', asAt)
            .where((eb) => eb.or([eb('o.valid_to', 'is', null), eb('o.valid_to', '>=', asAt)]))
            .execute();
    return {
      schemeId,
      schemeName: scheme.name,
      asAt,
      lots: lots.map((l) => ({
        lotId: l.id,
        lotNumber: l.lot_number,
        unitLabel: l.unit_label,
        entitlement: l.entitlement,
        owners: owners.get(l.id) ?? [],
        occupiers: occ.filter((o) => o.lot_id === l.id).map((o) => ({ contactId: o.contact_id, name: contactName(o) })),
      })),
    };
  }
}
