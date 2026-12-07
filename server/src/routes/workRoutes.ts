import { Router } from 'express';
import type { AppPage, TodayWork } from '@pump/shared';
import { pool } from '../config';
import { authenticate, type AuthenticatedRequest } from '../middleware/authMiddleware';
import { getCurrentShiftContext } from '../utils/date';
import { getReconciliation } from '../services/reconciliationService';
import { sendSuccess, sendError } from '../utils/response';
const router=Router();router.use(authenticate);
router.get('/today',async(req:AuthenticatedRequest,res)=>{
  try {
    const shift=getCurrentShiftContext();
    const can=(page:AppPage)=>req.authUser?.role==='admin'||Boolean(req.authUser?.permissions?.includes(page));
    const result:TodayWork={shift,missingReadings:[],missingRates:[],reviews:[]};
    if(can('iocl'))result.missingReadings=(await pool.query(`SELECT t.nozzle,t.tank,t.fuel,t.machine_no AS machine FROM tank_nozzle_master t
      WHERE t.active=TRUE AND NOT EXISTS(SELECT 1 FROM nozzle_readings n WHERE n.nozzle=t.nozzle AND n.shift_date=$1 AND COALESCE(n.shift_name,'Day')=$2) ORDER BY t.machine_no,t.nozzle`,[shift.shiftDate,shift.shiftName])).rows;
    if(can('fuel-rates'))result.missingRates=(await pool.query(`SELECT DISTINCT t.fuel FROM tank_nozzle_master t WHERE t.active=TRUE AND NOT EXISTS(SELECT 1 FROM fuel_rates r WHERE r.fuel_name=t.fuel AND r.date<=$1 AND r.effective_at<=NOW() AND r.rate>0) ORDER BY t.fuel`,[shift.shiftDate])).rows.map(row=>row.fuel);
    if(can('reports')) {
      const candidates=(await pool.query(`SELECT DISTINCT shift_date AS date,COALESCE(shift_name,'Day') AS shift FROM (
        SELECT shift_date,shift_name FROM nozzle_readings UNION ALL SELECT shift_date,shift_name FROM payments
        UNION ALL SELECT shift_date,shift_name FROM sales_entries UNION ALL SELECT shift_date,shift_name FROM expenses
        UNION ALL SELECT shift_date,shift_name FROM contractor_ledger UNION ALL SELECT shift_date,shift_name FROM fuel_in
        UNION ALL SELECT shift_date,shift_name FROM fuel_testing UNION ALL SELECT shift_date,shift_name FROM dip_records
        UNION ALL SELECT shift_date,shift_name FROM shift_closures
      ) activity WHERE shift_date BETWEEN $1::date-6 AND $1::date AND (shift_date<$1::date OR COALESCE(shift_name,'Day')='Day' OR $2='Night')
      ORDER BY date DESC,shift`,[shift.shiftDate,shift.shiftName])).rows;
      if(!candidates.some(row=>row.date===shift.shiftDate&&row.shift===shift.shiftName))candidates.unshift({date:shift.shiftDate,shift:shift.shiftName});
      for(const row of candidates) {
        const review=await getReconciliation(row.date,row.shift);
        if(review.status!=='closed')result.reviews.push({date:row.date,shift:row.shift,status:review.status});
      }
    }
    sendSuccess(res,result);
  } catch(error){sendError(res,(error as Error).message);}
});
export default router;
