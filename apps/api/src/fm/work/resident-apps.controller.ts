/**
 * Inbound service requests from resident apps (VX-043 INT-T-12; FR-IN-05; docs/07-api/OPENAPI.yaml
 * `POST /integrations/resident-apps/{provider}/requests`; docs/10-integrations/INTEGRATION_CATALOG.md INT-05).
 *
 * Auth: OAuth2 client credentials (@ClientCredentials). The caller is a service principal resolved from
 * platform.api_clients — its tenant, its `fm.requests:write` scope and its optional property list come from that row,
 * never from the request. The tenant must license FM.
 *
 * Idempotency: the business key is (provider, externalId), kept in platform.external_refs. A repeat returns the
 * existing request with 200; a new one is 201 (OPENAPI). The Idempotency-Key header is still required, as documented.
 *
 * propertyRef: the provider's property reference, mapped through platform.external_refs (entity_type `property`),
 * or a Vertex property id. Anything the client may not reach is reported as not found (no enumeration).
 *
 * Not imported yet: `photos` (URIs would have to be fetched, scanned and stored as documents), `unitRef` (no mapping
 * to locations exists) and `requester` (no contact matching). They are validated and accepted, but not stored.
 */
import { Body, Controller, Param, Post, Req, Res } from '@nestjs/common';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { ClientCredentials } from '../../auth/api-client.service';
import { Permission, can } from '../../auth/rbac/rbac';
import { TenantTransaction } from '../../core/database';
import { Errors } from '../../core/errors';
import { ZodPipe } from '../../core/validation';
import { WorkOrdersService } from './work-orders.service';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PROVIDER = /^[a-z0-9][a-z0-9-]{0,39}$/;

export const residentRequestSchema = z
  .object({
    externalId: z.string().trim().min(1).max(200),
    propertyRef: z.string().trim().min(1).max(200),
    unitRef: z.string().max(200).optional(),
    category: z.string().trim().min(1).max(50).optional(),
    description: z.string().trim().min(1).max(4000),
    photos: z.array(z.string().url()).max(5).optional(),
    accessConsent: z.object({ granted: z.boolean(), window: z.string().max(200).optional() }).strict().optional(),
    requester: z.object({ name: z.string().max(200).optional(), email: z.string().max(320).optional(), phone: z.string().max(50).optional() }).strict().optional(),
  })
  .strict();

@Controller('integrations/resident-apps')
export class ResidentAppsController {
  constructor(
    private readonly tenantTx: TenantTransaction,
    private readonly wo: WorkOrdersService,
  ) {}

  @Post(':provider/requests')
  @ClientCredentials()
  @Permission('fm.request.create')
  async create(
    @Param('provider') provider: string,
    @Body(new ZodPipe(residentRequestSchema)) body: z.infer<typeof residentRequestSchema>,
    @Req() req: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    if (!PROVIDER.test(provider)) throw Errors.validation([{ path: '/provider', code: 'INVALID', message: 'unknown provider' }]);
    const key = req.headers['idempotency-key'];
    if (typeof key !== 'string' || key.length < 8 || key.length > 128) {
      throw Errors.malformed('The Idempotency-Key header is required (8 to 128 characters)', [{ path: '/headers/idempotency-key', code: 'REQUIRED', message: 'must be 8 to 128 characters' }]);
    }
    if (!(req.principal?.products ?? []).includes('fm')) throw Errors.productNotLicensed('fm');

    const r = await this.tenantTx.run(async (tx) => {
      const mapped = await tx.selectFrom('platform.external_refs').select('entity_id').where('provider', '=', provider).where('external_id', '=', body.propertyRef).where('entity_type', '=', 'property').executeTakeFirst();
      let propertyId = mapped?.entity_id as string | undefined;
      if (!propertyId && UUID.test(body.propertyRef)) {
        const p = await tx.selectFrom('fm.properties').select('id').where('id', '=', body.propertyRef).where('deleted_at', 'is', null).executeTakeFirst();
        propertyId = p?.id as string | undefined;
      }
      if (!propertyId || !can(req.principal, 'fm.request.create', { propertyId }, true).allowed) {
        throw Errors.validation([{ path: '/propertyRef', code: 'NOT_FOUND', message: 'property not found' }]);
      }
      return this.wo.createRequest({
        propertyId,
        category: body.category ?? 'general',
        description: body.description,
        accessConsent: body.accessConsent,
        external: { provider, externalId: body.externalId },
      });
    });
    reply.status(r.created ? 201 : 200);
    return r.request;
  }
}
