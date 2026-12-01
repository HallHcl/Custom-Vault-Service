import { Router } from "express";
import { requireAnyRole, requireRole } from "../middleware/rbac";
import {
  create,
  getOne,
  getTechStack,
  list,
  remove,
  restore,
  update,
  updateTechStack,
} from "../controllers/projects.controller";

const router = Router();

router.get("/", list);
router.post("/", requireRole("admin"), create);
router.get("/:id", getOne);
router.get("/:id/tech-stack", getTechStack);
router.put("/:id/tech-stack", requireAnyRole(["admin", "member"]), updateTechStack);
router.patch("/:id", requireRole("admin"), update);
router.delete("/:id", requireRole("admin"), remove);
router.post("/:id/restore", requireRole("admin"), restore);

export default router;
