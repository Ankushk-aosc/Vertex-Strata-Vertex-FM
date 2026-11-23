import { Injectable } from '@nestjs/common';
import { TenantTransaction } from '../core/database';
import { Errors } from '../core/errors';
import type { Principal, Tx } from '../core/request-context';
import type { SchemePermissions, SchemeReadScope } from './strata-route-permissions';

type Permission = Parameters<SchemePermissions['can']>[1];
type Scope = Parameters<SchemePermissions['can']>[2];
type Assignment = { role: string; scopeType: string; scopeId: string | null };

const ROLES: Record<Permission, readonly string[]> = {
  'strata.ledger.read': ['tenant_admin', 'strata_manager', 'strata_accountant', 'owner', 'auditor'],
  'strata.scheme.read': ['tenant_admin', 'strata_manager', 'strata_accountant', 'committee_member', 'owner', 'occupier', 'auditor'],
  'strata.scheme.manage': ['tenant_admin', 'strata_manager'],
  'strata.lot.read': ['tenant_admin', 'strata_manager', 'strata_accountant', 'committee_member', 'auditor'],
  'strata.contact.manage': ['tenant_admin', 'strata_manager', 'strata_accountant', 'owner', 'occupier'],
  'strata.report.run': ['strata_manager', 'strata_accountant', 'committee_member', 'auditor'],
};
const SCOPED_ROLES = ['committee_member', 'owner', 'occupier'];
const PROFILE_ROLES = ['owner', 'occupier'];

@Injectable()
export class StrataPermissions implements SchemePermissions {
  constructor(private readonly transactions: TenantTransaction) {}

  async can(principal: Principal, permission: Permission, scope: Scope): Promise<boolean> {
    return this.transactions.run(async (tx) => {
      const authorized = await this.assignments(tx, principal, permission);
      // Owner ledger access is limited to explicitly assigned lots, never a broad scheme assignment.
      if (permission === 'strata.ledger.read') {
        for (let index = authorized.length - 1; index >= 0; index--) {
          const assignment = authorized[index]!;
          if (assignment.role === 'owner' && (assignment.scopeType !== 'lot' || assignment.scopeId !== scope.lotId)) {
            authorized.splice(index, 1);
          }
        }
      }
      if (authorized.some((assignment) => assignment.scopeType === 'tenant' && !SCOPED_ROLES.includes(assignment.role))) {
        return true;
      }
      if (!authorized.length) return false;
      if (scope.contactId) {
        if (authorized.some((assignment) => PROFILE_ROLES.includes(assignment.role))) {
          const own = await tx.selectFrom('platform.contacts').select('id').where('id', '=', scope.contactId)
            .where('user_id', '=', principal.actorId).where('deleted_at', 'is', null).executeTakeFirst();
          if (own) return true;
        }
        throw Errors.notFound('Contact was not found');
      }
      const ownership = scope.ownershipId
        ? await tx.selectFrom('strata.ownerships').select('lot_id as lotId').where('id', '=', scope.ownershipId).executeTakeFirst()
        : undefined;
      const lotId = scope.lotId ?? ownership?.lotId;
      const lot = lotId
        ? await tx.selectFrom('strata.lots').select('scheme_id as schemeId').where('id', '=', lotId)
          .where('deleted_at', 'is', null).executeTakeFirst()
        : undefined;
      const schemeId = scope.schemeId ?? lot?.schemeId;
      if (!schemeId) {
        if (scope.lotId || scope.ownershipId) throw Errors.notFound();
        return false;
      }
      const permitted = authorized.filter((assignment) =>
        permission !== 'strata.contact.manage' || !PROFILE_ROLES.includes(assignment.role),
      );
      if (permitted.some((assignment) =>
        (assignment.scopeType === 'scheme' && assignment.scopeId === schemeId) ||
        (assignment.scopeType === 'lot' && lotId != null && assignment.scopeId === lotId),
      )) return true;

      if (permission === 'strata.scheme.read' && permitted.some((assignment) => assignment.scopeType === 'lot')) {
        return (await this.schemeIds(tx, permitted)).includes(schemeId);
      }
      if (!permitted.length) return false;
      throw Errors.notFound();
    }, { tenantId: principal.tenantId });
  }

  async readableSchemes(principal: Principal): Promise<SchemeReadScope | null> {
    return this.transactions.run(async (tx) => {
      const authorized = await this.assignments(tx, principal, 'strata.scheme.read');
      if (!authorized.length) return null;
      if (authorized.some((assignment) => assignment.scopeType === 'tenant' && !SCOPED_ROLES.includes(assignment.role))) {
        return 'all';
      }
      return this.schemeIds(tx, authorized);
    }, { tenantId: principal.tenantId });
  }

  private async assignments(tx: Tx, principal: Principal, permission: Permission): Promise<Assignment[]> {
    if (!principal.membershipId) return [];
    return tx.selectFrom('platform.role_assignments')
      .select(['role', 'scope_type as scopeType', 'scope_id as scopeId'])
      .where('membership_id', '=', principal.membershipId)
      .where('role', 'in', ROLES[permission])
      .execute();
  }

  private async schemeIds(tx: Tx, assignments: Assignment[]): Promise<string[]> {
    const schemes = new Set<string>();
    const lots = new Set<string>();
    for (const assignment of assignments) {
      if (!assignment.scopeId) continue;
      if (assignment.scopeType === 'scheme') schemes.add(assignment.scopeId);
      if (assignment.scopeType === 'lot') lots.add(assignment.scopeId);
    }
    if (lots.size > 0) {
      const rows = await tx.selectFrom('strata.lots').select('scheme_id as schemeId')
        .where('id', 'in', [...lots]).where('deleted_at', 'is', null).execute();
      for (const row of rows) schemes.add(row.schemeId);
    }
    return [...schemes];
  }
}
