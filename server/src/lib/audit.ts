// Audit trail for administrative, submission and evaluation actions (NFR-007, NFR-020).
import type { Prisma } from "@prisma/client";

export function audit(
  tx: Prisma.TransactionClient,
  actorId: number,
  action: string,
  entity: string,
  entityId: number,
  details?: Prisma.InputJsonValue,
) {
  return tx.auditLog.create({ data: { actorId, action, entity, entityId, details } });
}
