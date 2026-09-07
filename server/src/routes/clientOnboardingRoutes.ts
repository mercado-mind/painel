import { Router } from "express";
import multer from "multer";
import { ClientOnboardingController } from "../controllers/clientOnboardingController";
import { authenticateUser } from "../middlewares/authMiddleware";

const router = Router();
const controller = new ClientOnboardingController();
const logoUpload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 5 * 1024 * 1024, files: 1 },
});

router.post("/forms", authenticateUser, controller.createForm.bind(controller));
router.get("/forms", authenticateUser, controller.listForms.bind(controller));
router.delete("/forms/:id", authenticateUser, controller.deleteForm.bind(controller));
router.get("/forms/:token", controller.getForm.bind(controller));
router.post("/forms/:token/submit", logoUpload.single("logo"), controller.submitForm.bind(controller));

export default router;
