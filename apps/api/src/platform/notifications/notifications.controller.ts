/**
 * In-app notifications (API_CATALOG rows 22–23: GET /notifications, POST /notifications/{id}/read; "own"), plus
 * GET /notifications/unread-count and GET /notifications/stream (Server-Sent Events: an `unread` event whenever the
 * count changes, checked every second, NOT-10 "within 2 s"). Additions flagged in Plane.
 * Minimal tasks API (API_CATALOG row 26, task.manage): create, list, update. Notes/timeline/UI are FX-22.
 */
import { randomUUID } from 'node:crypto';
import { Body, Controller, Get, HttpCode, Injectable, Module, Param, ParseUUIDPipe, Patch, Post, Query, Req, Res } from '@nestjs/common';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { sql } from 'kysely';
import { z } from 'zod';
import { AUTHENTICATED, Permission, can, type ResourceScope } from '../../auth/rbac/rbac';
import { TenantTransaction } from '../../core/database';
import { Errors } from '../../core/errors';
import { currentContext } from '../../core/request-context';
import { ZodPipe } from '../../core/validation';
import { ChangeRecorder } from '../../events/outbox.service';
import { ChannelSenders } from './channels';
import { NotificationsConsumer } from './notifications.consumer';
import { NotificationsService, notificationDto } from './notifications.service';

const me = () => {
  const p = currentContext()?.principal;
  if (!p?.actorId) throw Errors.unauthenticated();
  return p;
};

@Controller('notifications')
export class NotificationsController {
  constructor(
    private readonly tenantTx: TenantTransaction,
    private readonly notifications: NotificationsService,
  ) {}

  @Get()
  @Permission(AUTHENTICATED)
  list(@Query(new ZodPipe(z.object({ unread: z.enum(['true', 'false']).optional(), limit: z.coerce.number().int().min(1).max(200).optional() }).strict())) q: { unread?: string; limit?: number }) {
    const p = me();
    return this.tenantTx.run(async () => ({ data: (await this.notifications.list(p.actorId, { unreadOnly: q.unread === 'true', limit: q.limit })).map(notificationDto), unread: await this.notifications.unreadCount(p.actorId) }));
  }

  @Get('unread-count')
  @Permission(AUTHENTICATED)
  unread() {
    const p = me();
    return this.tenantTx.run(async () => ({ unread: await this.notifications.unreadCount(p.actorId) }));
  }

  @Post('read-all')
  @Permission(AUTHENTICATED)
  @HttpCode(200)
  readAll() {
    const p = me();
    return this.tenantTx.run(() => this.notifications.markAllRead(p.actorId));
  }

  @Post(':id/read')
  @Permission(AUTHENTICATED)
  @HttpCode(200)
  read(@Param('id', ParseUUIDPipe) id: string) {
    const p = me();
    return this.tenantTx.run(() => this.notifications.markRead(p.actorId, id));
  }

  /** SSE: `event: unread` with {"unread": n} on connect and whenever it changes; a comment heartbeat every 15 s. */
  @Get('stream')
  @Permission(AUTHENTICATED)
  stream(@Req() req: FastifyRequest, @Res() reply: FastifyReply) {
    const p = me();
    const headers = { ...(reply.getHeaders() as Record<string, string>), 'content-type': 'text/event-stream', 'cache-control': 'no-store', connection: 'keep-alive', 'x-accel-buffering': 'no' };
    reply.hijack();
    reply.raw.writeHead(200, headers);
    let last = -1;
    let ticks = 0;
    let closed = false;
    const tick = async () => {
      try {
        const n = await this.tenantTx.run(() => this.notifications.unreadCount(p.actorId), { tenantId: p.tenantId });
        if (closed) return;
        if (n !== last) {
          last = n;
          reply.raw.write(`event: unread\ndata: ${JSON.stringify({ unread: n })}\n\n`);
        } else if (++ticks % 15 === 0) reply.raw.write(': keep-alive\n\n');
      } catch {
        /* the next tick retries */
      }
    };
    void tick();
    const timer = setInterval(() => void tick(), 1_000);
    req.raw.on('close', () => {
      closed = true;
      clearInterval(timer);
    });
  }
}

export const taskSchema = z.object({ title: z.string().min(1).max(200), description: z.string().max(4000).optional(), assigneeUserId: z.string().uuid().optional(), dueAt: z.string().datetime({ offset: true }).optional(), priority: z.enum(['low', 'normal', 'high', 'urgent']).optional(), entityType: z.string().max(50).optional(), entityId: z.string().uuid().optional() }).strict();
const taskPatch = z.object({ title: z.string().min(1).max(200).optional(), description: z.string().max(4000).optional(), assigneeUserId: z.string().uuid().nullable().optional(), dueAt: z.string().datetime({ offset: true }).nullable().optional(), priority: z.enum(['low', 'normal', 'high', 'urgent']).optional(), status: z.enum(['open', 'done', 'cancelled']).optional() }).strict();
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const taskDto = (r: Record<string, any>) => ({ id: r.id, title: r.title, description: r.description, assigneeUserId: r.assignee_user_id, dueAt: r.due_at, priority: r.priority, status: r.status, entityType: r.entity_type, entityId: r.entity_id, source: r.source, createdAt: r.created_at, completedAt: r.completed_at });

@Injectable()
export class TaskService {
  constructor(
    private readonly tenantTx: TenantTransaction,
    private readonly changes: ChangeRecorder,
  ) {}

  async validateCreation(b: z.infer<typeof taskSchema>, options: { viaAi?: boolean; scope?: ResourceScope } = {}) {
    const p = me();
    const permission = can(p, 'task.manage', options.scope, true);
    if (!permission.allowed) throw Errors.forbidden('Missing task.manage permission');
    const ownOnly = permission.access === 'own';
    if (ownOnly && b.assigneeUserId && b.assigneeUserId !== p.actorId) throw Errors.forbidden('You can only create tasks for yourself');
    const assigneeUserId = b.assigneeUserId ?? (ownOnly || options.viaAi ? p.actorId : null);
    if (assigneeUserId) {
      const member = await this.tenantTx.current().selectFrom('platform.memberships as m')
        .innerJoin('platform.users as u', 'u.id', 'm.user_id').select('m.id')
        .where('m.tenant_id', '=', this.tenantTx.currentTenantId()).where('m.user_id', '=', assigneeUserId)
        .where('m.status', '=', 'active').where('u.status', '=', 'active').executeTakeFirst();
      if (!member) throw Errors.notFound('Task assignee not found');
    }
    return assigneeUserId;
  }

  async create(b: z.infer<typeof taskSchema>, options: { viaAi?: boolean; scope?: ResourceScope } = {}) {
    const assigneeUserId = await this.validateCreation(b, options);
    const p = me();
    const tx = this.tenantTx.current();
    const row = await tx
      .insertInto('platform.tasks')
      .values({ id: randomUUID(), tenant_id: this.tenantTx.currentTenantId(), title: b.title, description: b.description ?? null, assignee_user_id: assigneeUserId, due_at: b.dueAt ? new Date(b.dueAt) : null, priority: b.priority ?? 'normal', entity_type: b.entityType ?? null, entity_id: b.entityId ?? null })
      .returningAll()
      .executeTakeFirstOrThrow();
    await this.changes.record(tx, { ...(options.viaAi ? { actorType: 'ai' as const, onBehalfOf: p.actorId } : {}), action: 'task.created', entityType: 'task', entityId: row.id, after: taskDto(row) }, { type: 'task.created', subject: { type: 'task', id: row.id }, data: { taskId: row.id, assigneeUserId: row.assignee_user_id } });
    return taskDto(row);
  }
}

/** Tasks (platform.tasks). "own" holders see and update only tasks assigned to them. */
@Controller('tasks')
export class TasksController {
  constructor(
    private readonly tenantTx: TenantTransaction,
    private readonly changes: ChangeRecorder,
    private readonly tasks: TaskService,
  ) {}

  private ownOnly() {
    return can(currentContext()?.principal, 'task.manage').access === 'own';
  }

  @Post()
  @Permission('task.manage')
  create(@Body(new ZodPipe(taskSchema)) b: z.infer<typeof taskSchema>) {
    return this.tenantTx.run(() => this.tasks.create(b));
  }

  @Get()
  @Permission('task.manage')
  list(@Query(new ZodPipe(z.object({ status: z.enum(['open', 'done', 'cancelled']).optional(), mine: z.enum(['true', 'false']).optional() }).strict())) q: { status?: string; mine?: string }) {
    const p = me();
    return this.tenantTx.run(async (tx) => {
      let qb = tx.selectFrom('platform.tasks').selectAll();
      if (this.ownOnly() || q.mine === 'true') qb = qb.where('assignee_user_id', '=', p.actorId);
      if (q.status) qb = qb.where('status', '=', q.status);
      return { data: (await qb.orderBy(sql`due_at nulls last`).orderBy('created_at', 'desc').limit(200).execute()).map(taskDto) };
    });
  }

  @Patch(':id')
  @Permission('task.manage')
  update(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(taskPatch)) b: z.infer<typeof taskPatch>) {
    const p = me();
    return this.tenantTx.run(async (tx) => {
      let q = tx.selectFrom('platform.tasks').selectAll().where('id', '=', id);
      if (this.ownOnly()) q = q.where('assignee_user_id', '=', p.actorId);
      const before = await q.executeTakeFirst();
      if (!before) throw Errors.notFound();
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const set: Record<string, any> = {};
      if (b.title !== undefined) set.title = b.title;
      if (b.description !== undefined) set.description = b.description;
      if (b.assigneeUserId !== undefined) set.assignee_user_id = b.assigneeUserId;
      if (b.dueAt !== undefined) set.due_at = b.dueAt ? new Date(b.dueAt) : null;
      if (b.priority !== undefined) set.priority = b.priority;
      if (b.status !== undefined) {
        set.status = b.status;
        set.completed_at = b.status === 'done' ? new Date() : null;
      }
      if (!Object.keys(set).length) return taskDto(before);
      const row = await tx.updateTable('platform.tasks').set(set).where('id', '=', id).returningAll().executeTakeFirstOrThrow();
      await this.changes.record(tx, { action: 'task.updated', entityType: 'task', entityId: id, before: taskDto(before), after: taskDto(row) }, { type: 'task.updated', subject: { type: 'task', id }, data: { taskId: id, fields: Object.keys(b) } });
      return taskDto(row);
    });
  }
}

@Module({ controllers: [NotificationsController, TasksController], providers: [ChannelSenders, NotificationsService, NotificationsConsumer, TaskService], exports: [NotificationsService, NotificationsConsumer, ChannelSenders, TaskService] })
export class NotificationsModule {}
