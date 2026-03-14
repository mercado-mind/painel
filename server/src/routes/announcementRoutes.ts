import { Router } from 'express';
import { AnnouncementController } from '../controllers/announcementController';
import { authenticateUser } from '../middlewares/authMiddleware';

const router = Router();
const controller = new AnnouncementController();

// Use authentication middleware for all routes
router.use((req, res, next) => authenticateUser(req, res, next));

router.get('/', (req, res) => controller.getAnnouncements(req, res));
router.post('/', (req, res) => controller.createAnnouncement(req, res));
router.delete('/:id', (req, res) => controller.deleteAnnouncement(req, res));

export default router;
