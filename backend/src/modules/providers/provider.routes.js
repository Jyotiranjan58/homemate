const express = require("express");

const {
  getProfile,
  updateProfile,
  updateAvailability,
  getDashboardStats,
} = require("./provider.controller");

const authenticateToken = require("../../middleware/auth.middleware");
const authorizeRoles = require("../../middleware/role.middleware");
const validate = require("../../middleware/validate.middleware");

const { ROLES } = require("../../constants/app.constants");

const {
  providerProfileValidator,
  providerAvailabilityValidator,
} = require("../../validators/provider.validator");

const router = express.Router();

// GET PROVIDER PROFILE
router.get(
  "/provider/profile",
  authenticateToken,
  authorizeRoles(ROLES.PROVIDER),
  getProfile,
);

// UPDATE PROVIDER AVAILABILITY
router.patch(
  "/provider/availability",
  authenticateToken,
  authorizeRoles(ROLES.PROVIDER),
  ...providerAvailabilityValidator,
  validate,
  updateAvailability,
);

// GET PROVIDER DASHBOARD STATISTICS
router.get(
  "/provider/dashboard/stats",
  authenticateToken,
  authorizeRoles(ROLES.PROVIDER),
  getDashboardStats,
);

// UPDATE PROVIDER PROFILE
router.put(
  "/provider/profile",
  authenticateToken,
  authorizeRoles(ROLES.PROVIDER),
  ...providerProfileValidator,
  validate,
  updateProfile,
);

module.exports = router;
