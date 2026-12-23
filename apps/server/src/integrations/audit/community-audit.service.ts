import { Injectable, Logger } from '@nestjs/common';
import { InjectKysely } from 'nestjs-kysely';
import { ClsService } from 'nestjs-cls';
import { KyselyDB } from '@docmost/db/types/kysely.types';
import {
  ActorType,
  AuditLogData,
  AuditLogPayload,
  EXCLUDED_AUDIT_EVENTS,
} from '../../common/events/audit-events';
import {
  AUDIT_CONTEXT_KEY,
  AuditContext,
} from '../../common/middlewares/audit-context.middleware';
import { AuditLogContext, IAuditService } from './audit.service';

/**
 * Open-source audit writer.
 *
 * Persists the audit events that the OSS services already emit into the
 * `audit` table. Replaces the no-op implementation when the EE bundle is not
 * present in the build.
 */
@Injectable()
export class CommunityAuditService implements IAuditService {
  private readonly logger = new Logger(CommunityAuditService.name);

  constructor(
    @InjectKysely() private readonly db: KyselyDB,
    private readonly cls: ClsService,
  ) {}

  async log(payload: AuditLogPayload): Promise<void> {
    const context = this.readContext();
    if (!context?.workspaceId) {
      return;
    }

    await this.write(
      [payload],
      {
        workspaceId: context.workspaceId,
        actorId: context.actorId ?? undefined,
        actorType: context.actorType ?? 'user',
        ipAddress: context.ipAddress ?? undefined,
        userAgent: context.userAgent ?? undefined,
      },
    );
  }

  async logWithContext(
    payload: AuditLogPayload,
    context: AuditLogContext,
  ): Promise<void> {
    await this.write([payload], context);
  }

  async logBatchWithContext(
    payloads: AuditLogPayload[],
    context: AuditLogContext,
  ): Promise<void> {
    await this.write(payloads, context);
  }

  setActorId(actorId: string): void {
    const context = this.readContext();
    if (!context) return;
    context.actorId = actorId;
    this.cls.set(AUDIT_CONTEXT_KEY, context);
  }

  setActorType(actorType: ActorType): void {
    const context = this.readContext();
    if (!context) return;
    context.actorType = actorType;
    this.cls.set(AUDIT_CONTEXT_KEY, context);
  }

  async updateRetention(
    workspaceId: string,
    retentionDays: number,
  ): Promise<void> {
    await this.db
      .updateTable('workspaces')
      .set({ auditRetentionDays: retentionDays })
      .where('id', '=', workspaceId)
      .execute();
  }

  private readContext(): AuditContext | undefined {
    try {
      return this.cls.get<AuditContext>(AUDIT_CONTEXT_KEY);
    } catch {
      return undefined;
    }
  }

  private async write(
    payloads: AuditLogPayload[],
    context: AuditLogContext,
  ): Promise<void> {
    const workspaceId = context.workspaceId;
    if (!workspaceId) {
      return;
    }

    const rows: AuditLogData[] = payloads
      .filter((payload) => !EXCLUDED_AUDIT_EVENTS.has(payload.event))
      .map((payload) => ({
        ...payload,
        workspaceId,
        actorId: context.actorId,
        actorType: context.actorType ?? 'user',
        ipAddress: context.ipAddress,
        userAgent: context.userAgent,
      }));

    if (rows.length === 0) return;

    try {
      await this.db
        .insertInto('audit')
        .values(
          rows.map((row) => ({
            workspaceId: row.workspaceId,
            actorId: row.actorId ?? null,
            actorType: row.actorType ?? 'user',
            event: row.event,
            resourceType: row.resourceType,
            resourceId: row.resourceId ?? null,
            spaceId: row.spaceId ?? null,
            changes: (row.changes ?? null) as any,
            metadata: (row.metadata ?? null) as any,
            ipAddress: row.ipAddress ?? null,
            userAgent: row.userAgent ?? null,
          })),
        )
        .execute();
    } catch (error) {
      // Audit logging must never break the request it describes.
      this.logger.error(`Failed to persist audit event: ${error}`);
    }
  }
}
