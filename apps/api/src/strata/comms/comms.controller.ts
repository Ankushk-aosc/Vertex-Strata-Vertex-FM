/**
 * Strata Comms & Wall API (BACKEND_AUDIT M4; WF-12, F-ST-11/13; docs/07-api/OPENAPI.yaml). Rules are in CommsService.
 * Campaigns need strata.campaign.send (strata managers). Walls need strata.wall.post (owners, occupiers, committee
 * members post and report; strata managers, whose grant is noted "moderate", hide and pin).
 */
import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { z } from 'zod';
import { Permission } from '../../auth/rbac/rbac';
import { TenantTransaction } from '../../core/database';
import { ZodPipe } from '../../core/validation';
import { CommsService } from './comms.service';

const audienceSchema = z
  .object({
    schemeIds: z.array(z.string().uuid()).min(1).max(50),
    buildingIds: z.array(z.string().uuid()).max(100).optional(),
    roles: z.array(z.enum(['owner', 'occupier', 'committee'])).min(1),
    ownershipTypes: z.array(z.enum(['owner_occupier', 'investor', 'company'])).min(1).optional(),
  })
  .strict();
const channels = z.array(z.enum(['email', 'sms', 'in_app'])).min(1);
const campaignSchema = z
  .object({
    name: z.string().trim().min(1).max(200),
    subject: z.string().trim().min(1).max(200),
    body: z.string().trim().min(1).max(20_000),
    category: z.enum(['operational', 'statutory']).optional(),
    channels: channels.optional(),
    audience: audienceSchema,
  })
  .strict();
const campaignPatch = z
  .object({
    name: z.string().trim().min(1).max(200).optional(),
    subject: z.string().trim().min(1).max(200).optional(),
    body: z.string().trim().min(1).max(20_000).optional(),
    category: z.enum(['operational', 'statutory']).optional(),
    channels: channels.optional(),
    audience: audienceSchema.optional(),
  })
  .strict();
const wallQuery = z.object({ wall: z.enum(['community', 'committee']).default('community') }).strict();
const postSchema = z.object({ wall: z.enum(['community', 'committee']).default('community'), body: z.string().trim().min(1).max(4000) }).strict();
const reportSchema = z.object({ reason: z.string().trim().max(500).optional() }).strict();
const moderateSchema = z.object({ hidden: z.boolean().optional(), pinned: z.boolean().optional() }).strict();

@Controller('strata')
export class CommsController {
  constructor(
    private readonly tenantTx: TenantTransaction,
    private readonly comms: CommsService,
  ) {}

  @Post('campaigns')
  @Permission('strata.campaign.send')
  create(@Body(new ZodPipe(campaignSchema)) body: z.infer<typeof campaignSchema>) {
    return this.tenantTx.run(() => this.comms.create(body));
  }

  @Get('campaigns')
  @Permission('strata.campaign.send')
  list() {
    return this.tenantTx.run(() => this.comms.list());
  }

  @Get('campaigns/:id')
  @Permission('strata.campaign.send')
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.tenantTx.run(() => this.comms.get(id));
  }

  @Patch('campaigns/:id')
  @Permission('strata.campaign.send')
  update(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(campaignPatch)) body: z.infer<typeof campaignPatch>) {
    return this.tenantTx.run(() => this.comms.update(id, body));
  }

  @Get('campaigns/:id/preview')
  @Permission('strata.campaign.send')
  preview(@Param('id', ParseUUIDPipe) id: string) {
    return this.tenantTx.run(() => this.comms.preview(id));
  }

  @Post('campaigns/:id/test')
  @HttpCode(200)
  @Permission('strata.campaign.send')
  test(@Param('id', ParseUUIDPipe) id: string) {
    return this.tenantTx.run(() => this.comms.testSend(id));
  }

  @Post('campaigns/:id/send')
  @HttpCode(200)
  @Permission('strata.campaign.send')
  send(@Param('id', ParseUUIDPipe) id: string) {
    return this.tenantTx.run(() => this.comms.send(id));
  }

  @Get('schemes/:id/wall')
  @Permission('strata.wall.post')
  wall(@Param('id', ParseUUIDPipe) id: string, @Query(new ZodPipe(wallQuery)) q: z.infer<typeof wallQuery>) {
    return this.tenantTx.run(() => this.comms.listWall(id, q.wall));
  }

  @Post('schemes/:id/wall')
  @Permission('strata.wall.post')
  post(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(postSchema)) body: z.infer<typeof postSchema>) {
    return this.tenantTx.run(() => this.comms.post(id, body.wall, body.body));
  }

  @Post('wall-posts/:id/report')
  @HttpCode(200)
  @Permission('strata.wall.post')
  report(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(reportSchema)) body: z.infer<typeof reportSchema>) {
    return this.tenantTx.run(() => this.comms.report(id, body.reason));
  }

  @Post('wall-posts/:id/moderate')
  @HttpCode(200)
  @Permission('strata.wall.post')
  moderate(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(moderateSchema)) body: z.infer<typeof moderateSchema>) {
    return this.tenantTx.run(() => this.comms.moderate(id, body));
  }
}
