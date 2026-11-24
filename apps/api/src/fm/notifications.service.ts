import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { OutboxService } from '../core/outbox';
import { AuditService } from '../core/audit';
import type { Tx } from '../core/request-context';

export interface NotificationPayload {
  tenantId: string;
  channel: 'email' | 'sms' | 'in_app';
  recipient: string;
  subject: string;
  body: string;
  entityType?: string;
  entityId?: string;
}

/**
 * Service dispatching email and SMS notifications via the Transactional Outbox (VX-009).
 */
@Injectable()
export class FmNotificationService {
  constructor(
    private readonly outbox: OutboxService,
    private readonly audit: AuditService,
  ) {}

  /**
   * Dispatches a notification by enqueuing it in the transactional outbox.
   * Guarantees delivery even if email/SMS provider is temporarily offline.
   */
  async sendNotification(tx: Tx, payload: NotificationPayload): Promise<{ id: string; status: 'queued' }> {
    const notificationId = randomUUID();
    const now = new Date().toISOString();

    // 1. Transactional Outbox entry
    await this.outbox.insert(tx, {
      tenantId: payload.tenantId,
      type: `notification.${payload.channel}.dispatch`,
      subjectType: payload.entityType || 'notification',
      subjectId: payload.entityId || notificationId,
      payload: {
        notificationId,
        channel: payload.channel,
        recipient: payload.recipient,
        subject: payload.subject,
        body: payload.body,
        enqueuedAt: now,
      },
    });

    // 2. Audit event for legal compliance
    await this.audit.record(tx, {
      tenantId: payload.tenantId,
      actorType: 'system',
      actorId: 'notification-service',
      action: `notification.${payload.channel}_dispatched`,
      entityType: payload.entityType || 'notification',
      entityId: payload.entityId || notificationId,
      after: {
        notificationId,
        recipient: payload.recipient,
        subject: payload.subject,
        channel: payload.channel,
      },
    });

    return { id: notificationId, status: 'queued' };
  }
}
