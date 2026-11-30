/**
 * Emails magic-link invites (GAP-02; BACKEND_AUDIT B13). Before this, nothing consumed identity.invite.created and the
 * API withholds the token in production, so an invited user never received anything.
 *
 * Runs in the worker as an idempotent consumer: one invite, one email, even if the event is delivered twice. The link
 * token is rebuilt from the invite id (auth/invite-token.ts); it is never stored, logged or written to the audit trail.
 * The email is sent straight to the invited address (there may be no user or contact yet), so no notification row is
 * written; the audit entry records that it was sent and where it was sent to.
 */
import { Inject, Injectable, Logger } from '@nestjs/common';
import { inviteToken } from '../../auth/invite-token';
import type { AppConfig } from '../../config';
import { APP_CONFIG } from '../../core/config.module';
import { TenantTransaction } from '../../core/database';
import type { Tx } from '../../core/request-context';
import { IdempotentConsumer } from '../../events/consumer';
import { AuditService } from '../../events/audit.service';
import type { EventEnvelope } from '../../events/relay';
import { ChannelSenders } from './channels';

/** The accept page in the product app the tenant licenses (Strata first when it has both). */
export function inviteLink(config: Pick<AppConfig, 'STRATA_APP_URL' | 'FM_APP_URL'>, products: string[], token: string): string {
  const base = products.includes('strata') || !products.includes('fm') ? config.STRATA_APP_URL : config.FM_APP_URL;
  return `${base}/invite/accept?token=${encodeURIComponent(token)}`;
}

export function inviteEmail(input: { name: string; tenantName: string; link: string; expiresAt: Date }) {
  const expires = input.expiresAt.toISOString().replace('T', ' ').slice(0, 16);
  return {
    subject: `You're invited to ${input.tenantName} on Vertex`.replace(/[\r\n]+/g, ' '),
    text: [
      `Hello ${input.name},`,
      '',
      `You have been invited to join ${input.tenantName} on Vertex.`,
      'Open this link to accept the invitation, then sign in:',
      input.link,
      '',
      `The link works once and expires on ${expires} UTC.`,
      'If you were not expecting this, you can ignore this email.',
    ].join('\n'),
  };
}

@Injectable()
export class InviteEmailConsumer extends IdempotentConsumer {
  readonly types = ['identity.invite.created'] as const;
  private readonly logger = new Logger('InviteEmail');

  constructor(
    tenantTx: TenantTransaction,
    private readonly senders: ChannelSenders,
    private readonly audit: AuditService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {
    super('invite-email', tenantTx);
  }

  protected async handle(tx: Tx, event: EventEnvelope): Promise<void> {
    const inviteId = String((event.data as { inviteId?: unknown }).inviteId ?? '');
    const invite = await tx.selectFrom('platform.user_invites').select(['id', 'email', 'name', 'expires_at', 'accepted_at']).where('id', '=', inviteId).executeTakeFirst();
    if (!invite) return;
    const expiresAt = new Date(invite.expires_at);
    if (invite.accepted_at || expiresAt < new Date()) {
      this.logger.log(`invite ${inviteId} not emailed: ${invite.accepted_at ? 'already accepted' : 'expired'}`);
      return;
    }
    const tenant = await tx.selectFrom('platform.tenants').select(['name', 'products']).where('id', '=', event.tenant_id).executeTakeFirst();
    const link = inviteLink(this.config, (tenant?.products as string[] | null) ?? [], inviteToken(this.config.LOCAL_MASTER_KEY, invite.id));
    const msg = inviteEmail({ name: invite.name, tenantName: tenant?.name ?? 'your organisation', link, expiresAt });
    // A send failure throws: the transaction rolls back without the processed marker, so the event is retried.
    const sent = await this.senders.email({ to: invite.email, subject: msg.subject, text: msg.text });
    await this.audit.record(tx, {
      actorType: 'system',
      action: 'identity.invite.sent',
      entityType: 'user_invite',
      entityId: invite.id,
      after: { email: invite.email, channel: 'email', providerId: sent.providerId },
    });
  }
}
