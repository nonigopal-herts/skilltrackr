import {Router, Response} from 'express';
import {query} from '../sql/db';
import {createCanvasStage, CanvasStageError} from '../services/canvasStage';

const router=Router();
const service=createCanvasStage(query);
function fail(res: Response, error: unknown) {
  if(error instanceof CanvasStageError) {
    res.status(error.status).json({error:{code:error.code,message:error.message}});
    return;
  }
  console.error('Canvas mock staging read failed');
  res.status(503).json({error:{code:'CANVAS_STAGE_UNAVAILABLE',message:'Canvas mock staging is unavailable.'}});
}
router.use((_req,res,next)=>{res.set('Cache-Control','no-store');next();});
router.get('/overview',async(_req,res)=>{try {res.json(await service.overview());}catch(err){fail(res,err);}});
router.get('/modules',async(req,res)=>{try {res.json(await service.list(req.query.q,req.query.status));}catch(err){fail(res,err);}});
router.get('/modules/:id',async(req,res)=>{try {res.json(await service.detail(req.params.id));}catch(err){fail(res,err);}});
export default router;
