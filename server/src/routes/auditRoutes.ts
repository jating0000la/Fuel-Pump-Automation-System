import { Router } from 'express';
import { pool } from '../config';
import { authenticate, type AuthenticatedRequest } from '../middleware/authMiddleware';
import { sendSuccess, sendError } from '../utils/response';
import type { AppPage } from '@pump/shared';
const router=Router(); router.use(authenticate);
const resources:[RegExp,string,AppPage][]=[
  [/^\/expenses\/([^/]+)$/,'expenses','expenses'],[/^\/payments\/([^/]+)$/,'payments','payments'],[/^\/fuel-rates\/([^/]+)$/,'fuel_rates','fuel-rates'],
  [/^\/contractors\/vehicles\/([^/]+)$/,'contractor_vehicles','contractors'],[/^\/contractors\/payments\/([^/]+)$/,'contractor_payments','contractors'],[/^\/contractors\/ledger\/([^/]+)$/,'contractor_ledger','contractors'],[/^\/contractors\/([^/]+)$/,'contractor_master','contractors'],
  [/^\/products\/entries\/([^/]+)$/,'sales_entries','products'],[/^\/products\/([^/]+)$/,'products','products'],
  [/^\/iocl\/fuel-in\/([^/]+)$/,'fuel_in','iocl'],[/^\/iocl\/testing\/([^/]+)$/,'fuel_testing','iocl'],[/^\/iocl\/nozzle\/([^/]+)$/,'nozzle_readings','iocl'],[/^\/iocl\/dip\/([^/]+)$/,'dip_records','iocl'],
];
router.get('/',async(req:AuthenticatedRequest,res)=>{
  try {
    const path=typeof req.query.path==='string' ? req.query.path : '';
    const resource=path ? resources.find(([pattern])=>pattern.test(path)) : undefined;
    if(path && !resource) {sendError(res,'Unknown record type');return;}
    const scope=typeof req.query.page==='string' ? req.query.page : '';
    if(scope && !['iocl','reports'].includes(scope)) {sendError(res,'Unknown history scope');return;}
    const page=resource?.[2] ?? (scope==='iocl'?'iocl':'reports');
    if(req.authUser?.role!=='admin' && !req.authUser?.permissions?.includes(page)) {sendError(res,'You do not have access to this history',403);return;}
    const result=resource
      ? await pool.query('SELECT * FROM correction_history WHERE entity_type=$1 AND entity_id=$2 ORDER BY created_at DESC,id DESC',[resource[1],path.match(resource[0])![1]])
      : await pool.query('SELECT * FROM correction_history WHERE entity_type=ANY($1::text[]) ORDER BY created_at DESC,id DESC',[scope==='iocl' ? ['fuel_in','fuel_testing','nozzle_readings','dip_records'] : req.authUser?.role==='admin' ? ['expenses','payments','fuel_rates','contractor_master','contractor_vehicles','contractor_payments','contractor_ledger','products','sales_entries','fuel_in','fuel_testing','nozzle_readings','dip_records','shift_closures'] : [...new Set(resources.filter(([, ,page])=>req.authUser?.permissions?.includes(page)).map(([,table])=>table)),'shift_closures']]);
    sendSuccess(res,{entries:result.rows});
  } catch(error) {sendError(res,(error as Error).message);}
});
export default router;
