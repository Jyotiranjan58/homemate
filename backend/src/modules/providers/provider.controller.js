const {
  getProviderProfile,
  updateProviderProfile,
  updateProviderAvailability,
  getProviderDashboardStats,
} = require("./provider.service");
const sendSuccessResponse = require("../../utils/sendSuccessResponse");

// GET PROVIDER PROFILE
const getProfile = async (req, res) => {
  const provider = await getProviderProfile(req.auth.id);

  return sendSuccessResponse(
    res,
    200,
    "Provider profile retrieved successfully.",
    provider,
  );
};

// UPDATE PROVIDER PROFILE
const updateProfile = async (req, res) => {
  const updatedProvider = await updateProviderProfile(req.auth.id, req.body);

  return sendSuccessResponse(
    res,
    200,
    "Provider profile updated successfully.",
    updatedProvider,
  );
};

// UPDATE PROVIDER AVAILABILITY
const updateAvailability = async (req, res) => {
  const availability = await updateProviderAvailability(
    req.auth.id,
    req.body.availability,
  );

  return sendSuccessResponse(
    res,
    200,
    "Provider availability updated successfully.",
    availability,
  );
};

// GET PROVIDER DASHBOARD STATISTICS
const getDashboardStats = async (req, res) => {
  const stats = await getProviderDashboardStats(req.auth.id);

  return sendSuccessResponse(
    res,
    200,
    "Provider dashboard statistics retrieved successfully.",
    stats,
  );
};

module.exports = {
  getProfile,
  updateProfile,
  updateAvailability,
  getDashboardStats,
};
