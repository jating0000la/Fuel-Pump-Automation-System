import type { PoolClient } from 'pg';
import type { AuthenticatedRequest } from '../middleware/authMiddleware';
export interface AuditContext { actorId:number; actorName:string; reason:string; }
export function correctionContext(req: AuthenticatedRequest): AuditContext {
  if (!req.authUser) throw new Error('Authentication required');
  const reason = typeof req.body.reason === 'string' ? req.body.reason.trim() : '';
  if (reason.length < 3 || reason.length > 500) throw new Error('Enter a correction reason between 3 and 500 characters');
  return {actorId:req.authUser.id,actorName:req.authUser.name,reason};
}
export async function recordAudit(client:PoolClient, table:string, id:string|number, before:unknown, after:unknown, context:AuditContext):Promise<void> {
  if (JSON.stringify(before) === JSON.stringify(after)) return;
  await client.query(`INSERT INTO correction_history(entity_type,entity_id,original_value,corrected_value,actor_id,actor_name,reason)
    VALUES ($1,$2,$3::jsonb,$4::jsonb,$5,$6,$7)`,[table,String(id),JSON.stringify(before),JSON.stringify(after),context.actorId,context.actorName,context.reason]);
}
