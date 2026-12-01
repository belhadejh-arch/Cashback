import { Router, type IRouter } from "express";
import healthRouter from "./health";
import cashbackRouter from "./cashback";
import cashbackMerchantRouter from "./cashback-merchant";
import oneClickRouter from "./oneclick";
import paymasterRouter from "./paymaster";

const router: IRouter = Router();

router.use(healthRouter);
router.use(oneClickRouter);
router.use(paymasterRouter);
router.use(cashbackMerchantRouter);
router.use(cashbackRouter);

export default router;
