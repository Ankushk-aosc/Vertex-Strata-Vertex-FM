/**
 * Strata Meetings & Voting API (BACKEND_AUDIT M3; F-ST-10; docs/07-api/OPENAPI.yaml). Rules are in MeetingsService.
 * Staff routes need strata.meeting.manage; voter routes need strata.vote.cast (owners and committee members, for the
 * lots whose vote they hold). Voting rules are D-05 defaults, not signed off.
 */
import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { z } from 'zod';
import { Permission } from '../../auth/rbac/rbac';
import { TenantTransaction } from '../../core/database';
import { ZodPipe } from '../../core/validation';
import { MeetingsService } from './meetings.service';

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'must be a date (YYYY-MM-DD)');
const meetingSchema = z
  .object({
    type: z.enum(['agm', 'egm', 'committee']),
    scheduledAt: z.string().datetime({ offset: true }),
    mode: z.enum(['online', 'onsite', 'hybrid']),
    location: z.string().trim().min(1).max(300).optional(),
    videoLink: z.string().url().max(500).optional(),
    recordDate: date.optional(),
    quorumPct: z.number().gt(0).max(100).optional(),
  })
  .strict();
const motionSchema = z
  .object({
    title: z.string().trim().min(1).max(300),
    body: z.string().max(10_000).optional(),
    resolutionType: z.enum(['ordinary', 'special', 'unanimous', 'committee']),
    weighting: z.enum(['per_lot', 'entitlement']).optional(),
    secretBallot: z.boolean().optional(),
  })
  .strict();
const proxySchema = z.object({ grantorLotId: z.string().uuid(), proxyContactId: z.string().uuid(), documentId: z.string().uuid().optional() }).strict();
const attendanceSchema = z.object({ lotIds: z.array(z.string().uuid()).min(1).max(1000) }).strict();
const transitionSchema = z.object({ to: z.enum(['notice_issued', 'open', 'closed', 'minutes_published', 'cancelled']) }).strict();
const voteSchema = z.object({ lotId: z.string().uuid(), choice: z.enum(['for', 'against', 'abstain']) }).strict();

@Controller('strata')
export class MeetingsController {
  constructor(
    private readonly tenantTx: TenantTransaction,
    private readonly meetings: MeetingsService,
  ) {}

  @Post('schemes/:id/meetings')
  @Permission('strata.meeting.manage')
  create(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(meetingSchema)) body: z.infer<typeof meetingSchema>) {
    return this.tenantTx.run(() => this.meetings.create(id, body));
  }

  @Get('schemes/:id/meetings')
  @Permission('strata.meeting.manage')
  list(@Param('id', ParseUUIDPipe) id: string) {
    return this.tenantTx.run(() => this.meetings.list(id));
  }

  @Get('meetings/:id')
  @Permission('strata.meeting.manage')
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.tenantTx.run(() => this.meetings.get(id));
  }

  @Post('meetings/:id/motions')
  @Permission('strata.meeting.manage')
  addMotion(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(motionSchema)) body: z.infer<typeof motionSchema>) {
    return this.tenantTx.run(() => this.meetings.addMotion(id, body));
  }

  @Post('meetings/:id/proxies')
  @Permission('strata.meeting.manage')
  addProxy(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(proxySchema)) body: z.infer<typeof proxySchema>) {
    return this.tenantTx.run(() => this.meetings.addProxy(id, body));
  }

  @Post('meetings/:id/attendance')
  @HttpCode(200)
  @Permission('strata.meeting.manage')
  attendance(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(attendanceSchema)) body: z.infer<typeof attendanceSchema>) {
    return this.tenantTx.run(() => this.meetings.recordAttendance(id, body.lotIds));
  }

  @Post('meetings/:id/transitions')
  @HttpCode(200)
  @Permission('strata.meeting.manage')
  transition(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(transitionSchema)) body: z.infer<typeof transitionSchema>) {
    return this.tenantTx.run(() => this.meetings.transition(id, body.to));
  }

  @Post('motions/:id/recorded-votes')
  @HttpCode(200)
  @Permission('strata.meeting.manage')
  recordVote(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(voteSchema)) body: z.infer<typeof voteSchema>) {
    return this.tenantTx.run(() => this.meetings.recordVote(id, body.lotId, body.choice));
  }

  @Post('motions/:id/votes')
  @HttpCode(200)
  @Permission('strata.vote.cast')
  vote(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(voteSchema)) body: z.infer<typeof voteSchema>) {
    return this.tenantTx.run(() => this.meetings.castVote(id, body.lotId, body.choice));
  }

  @Get('meetings/:id/ballot')
  @Permission('strata.vote.cast')
  ballot(@Param('id', ParseUUIDPipe) id: string) {
    return this.tenantTx.run(() => this.meetings.ballot(id));
  }

  @Get('my-meetings')
  @Permission('strata.vote.cast')
  myMeetings() {
    return this.tenantTx.run(() => this.meetings.myMeetings());
  }
}
