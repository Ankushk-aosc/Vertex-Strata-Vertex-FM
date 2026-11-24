import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { AuditService } from '../core/audit';
import { AppError } from '../core/errors';
import { OutboxService } from '../core/outbox';
import type { Tx } from '../core/request-context';

export interface ServiceRequestRecord {
  id: string;
  tenant_id: string;
  domain: 'strata' | 'fm';
  number: string;
  property_id: string | null;
  location_id: string | null;
  asset_id: string | null;
  source: 'portal' | 'staff' | 'email' | 'api';
  requester_contact_id: string | null;
  category: string;
  description: string;
  access_consent: Record<string, unknown> | null;
  status: 'submitted' | 'triaged' | 'converted' | 'rejected' | 'duplicate' | 'closed';
}

export interface CreateServiceRequestInput {
  domain?: 'strata' | 'fm';
  propertyId?: string;
  locationId?: string;
  assetId?: string;
  source?: 'portal' | 'staff' | 'email' | 'api';
  requesterContactId?: string;
  category: string;
  description: string;
  accessConsent?: Record<string, unknown>;
}

@Injectable()
export class ServiceRequestsService {
  constructor(
    private readonly auditService: AuditService,
    private readonly outboxService: OutboxService,
  ) {}

  /**
   * Intakes a new service request from resident portal, staff, email, or external API.
   */
  async createServiceRequest(
    tx: Tx,
    tenantId: string,
    input: CreateServiceRequestInput,
  ): Promise<ServiceRequestRecord> {
    const id = randomUUID();
    const domain = input.domain ?? 'fm';
    const source = input.source ?? 'portal';
    const number = `SR-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${id.slice(0, 6).toUpperCase()}`;
    const accessConsentJson = input.accessConsent ? JSON.stringify(input.accessConsent) : null;

    const res = await sql<ServiceRequestRecord>`
      INSERT INTO common.service_requests (
        id, tenant_id, domain, number, property_id, location_id, asset_id,
        source, requester_contact_id, category, description, access_consent, status
      ) VALUES (
        ${id}::uuid,
        ${tenantId}::uuid,
        ${domain},
        ${number},
        ${input.propertyId ? sql`${input.propertyId}::uuid` : null},
        ${input.locationId ? sql`${input.locationId}::uuid` : null},
        ${input.assetId ? sql`${input.assetId}::uuid` : null},
        ${source},
        ${input.requesterContactId ? sql`${input.requesterContactId}::uuid` : null},
        ${input.category},
        ${input.description},
        ${accessConsentJson ? sql`${accessConsentJson}::jsonb` : null},
        'submitted'
      )
      RETURNING
        id, tenant_id, domain, number, property_id, location_id, asset_id,
        source, requester_contact_id, category, description, access_consent, status
    `.execute(tx);

    const row = res.rows[0];
    if (!row) throw new Error('Failed to create service request');

    // Outbox event
    await this.outboxService.insert(tx, {
      type: 'fm.service_request.created',
      tenantId,
      subjectType: 'service_request',
      subjectId: id,
      payload: { id, number, category: input.category, propertyId: input.propertyId },
    });

    // Cryptographic audit writer
    await this.auditService.record(tx, {
      tenantId,
      action: 'service_request.created',
      entityType: 'service_request',
      entityId: id,
      after: { number, category: input.category, status: 'submitted' },
    });

    return row;
  }

  /**
   * Triages a service request: marks as triaged, rejected, duplicate, or converted.
   */
  async triageServiceRequest(
    tx: Tx,
    tenantId: string,
    requestId: string,
    action: 'triage' | 'reject' | 'duplicate' | 'convert',
  ): Promise<ServiceRequestRecord> {
    const statusMap = {
      triage: 'triaged',
      reject: 'rejected',
      duplicate: 'duplicate',
      convert: 'converted',
    } as const;

    const newStatus = statusMap[action];

    const res = await sql<ServiceRequestRecord>`
      UPDATE common.service_requests
      SET status = ${newStatus}
      WHERE id = ${requestId}::uuid AND tenant_id = ${tenantId}::uuid
      RETURNING
        id, tenant_id, domain, number, property_id, location_id, asset_id,
        source, requester_contact_id, category, description, access_consent, status
    `.execute(tx);

    const row = res.rows[0];
    if (!row) throw new AppError(404, 'NOT_FOUND', { detail: `Service request ${requestId} not found` });

    await this.auditService.record(tx, {
      tenantId,
      action: `service_request.${action}`,
      entityType: 'service_request',
      entityId: requestId,
      after: { status: newStatus },
    });

    return row;
  }
}
