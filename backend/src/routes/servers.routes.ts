import { Router } from "express";
import { requireAnyRole, requireRole } from "../middleware/rbac";
import { create, getOne, list, listServiceTypes, logAccess, remove, restore, update } from "../controllers/servers.controller";

const router = Router();

router.get("/", list);
router.get("/service-types", listServiceTypes);
router.post("/", requireAnyRole(["admin", "member"]), create);
router.get("/:id", getOne);
router.post("/:id/access-log", requireAnyRole(["admin", "member", "viewer"]), logAccess);
router.patch("/:id", requireAnyRole(["admin", "member"]), update);
router.delete("/:id", requireRole("admin"), remove);
router.post("/:id/restore", requireRole("admin"), restore);

export default router;
