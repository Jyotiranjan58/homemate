const Service = require("../services/service.model");
const mongoose = require("mongoose");

const Booking = require("../bookings/booking.model");
const { BOOKING_STATUS } = require("../../constants/app.constants");

const Provider = require("./provider.model");

// Get Provider Profile Service
const getProviderProfile = async (providerId) => {
  const provider = await Provider.findById(providerId)
    .select(
      "name email mobile city providedServices serviceIds availability status role createdAt updatedAt",
    )
    .populate({
      path: "serviceIds",
      select: "name description category price durationMinutes isActive",
    });

  if (!provider) {
    const error = new Error("Provider not found.");
    error.statusCode = 404;
    throw error;
  }

  return provider;
};

// Update Provider Profile Service
const updateProviderProfile = async (providerId, profileData = {}) => {
  const { name, mobile, city, serviceIds } = profileData;

  const updates = {};

  if (name !== undefined) {
    updates.name = name;
  }

  if (mobile !== undefined) {
    updates.mobile = String(mobile).trim();
  }

  if (city !== undefined) {
    if (
      typeof city !== "string" ||
      city.trim().toLowerCase() !== "bhubaneswar"
    ) {
      const error = new Error(
        "HomeMate currently operates only in Bhubaneswar.",
      );

      error.statusCode = 400;
      throw error;
    }

    updates.city = "Bhubaneswar";
  }

  if (serviceIds !== undefined) {
    if (
      !Array.isArray(serviceIds) ||
      serviceIds.length === 0 ||
      serviceIds.length > 20
    ) {
      const error = new Error("Please select between 1 and 20 services.");
      error.statusCode = 400;
      throw error;
    }

    // Validate MongoDB IDs
    const normalizedServiceIds = serviceIds.map((id) =>
      String(id).trim().toLowerCase(),
    );

    if (!normalizedServiceIds.every((id) => mongoose.isValidObjectId(id))) {
      const error = new Error("One or more service IDs are invalid.");
      error.statusCode = 400;
      throw error;
    }

    // Prevent duplicate service IDs
    const uniqueIds = new Set(normalizedServiceIds);

    if (uniqueIds.size !== normalizedServiceIds.length) {
      const error = new Error("Duplicate services are not allowed.");
      error.statusCode = 400;
      throw error;
    }

    // Find selected active services in the catalog
    const services = await Service.find({
      _id: { $in: normalizedServiceIds },
      isActive: true,
    }).select("_id name");

    if (services.length !== normalizedServiceIds.length) {
      const error = new Error(
        "One or more selected services do not exist or are inactive.",
      );
      error.statusCode = 400;
      throw error;
    }

    // Preserve the order selected by the provider
    const servicesById = new Map(
      services.map((service) => [
        service._id.toString().toLowerCase(),
        service,
      ]),
    );

    const selectedServices = normalizedServiceIds.map((id) =>
      servicesById.get(id),
    );

    // Save Service Catalog references
    updates.serviceIds = selectedServices.map((service) => service._id);

    // Keep names for backward compatibility with existing booking logic
    updates.providedServices = selectedServices.map((service) => service.name);
  }

  if (Object.keys(updates).length === 0) {
    const error = new Error("No profile information provided.");

    error.statusCode = 400;
    throw error;
  }

  const updatedProvider = await Provider.findByIdAndUpdate(
    providerId,
    {
      $set: updates,
    },
    {
      new: true,
      runValidators: true,
    },
  ).select("-password");

  if (!updatedProvider) {
    const error = new Error("Provider not found.");
    error.statusCode = 404;
    throw error;
  }

  return updatedProvider;
};

// UPDATE PROVIDER AVAILABILITY
const updateProviderAvailability = async (providerId, availability = []) => {
  const provider = await Provider.findById(providerId);

  if (!provider) {
    const error = new Error("Provider not found.");
    error.statusCode = 404;
    throw error;
  }

  provider.availability = availability;

  await provider.save();

  return provider.availability;
};

// GET PROVIDER DASHBOARD STATISTICS
const getProviderDashboardStats = async (providerId) => {
  const provider = await Provider.findById(providerId).select("_id email");

  if (!provider) {
    const error = new Error("Provider not found.");
    error.statusCode = 404;
    throw error;
  }

  // Count currently accepted jobs
  const activeJobs = await Booking.countDocuments({
    providerEmail: provider.email,
    status: BOOKING_STATUS.ACCEPTED,
  });

  // Count completed jobs
  const completedJobs = await Booking.countDocuments({
    providerEmail: provider.email,
    status: BOOKING_STATUS.COMPLETED,
  });

  return {
    totalAssignedJobs: activeJobs + completedJobs,
    activeJobs,
    completedJobs,
  };
};

module.exports = {
  getProviderProfile,
  updateProviderProfile,
  updateProviderAvailability,
  getProviderDashboardStats,
};
