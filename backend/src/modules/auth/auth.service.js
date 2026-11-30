const bcrypt = require("bcrypt");
const mongoose = require("mongoose");
const Service = require("../services/service.model");
const Category = require("../categories/category.model");

const Admin = require("../admins/admin.model");
const User = require("../users/user.model");
const Provider = require("../providers/provider.model");
const generateAuthToken = require("../../utils/generateAuthToken");
const { ROLES, PROVIDER_STATUS } = require("../../constants/app.constants");

// Helper for authentication errors
const createAuthError = (message, statusCode) => {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
};

const isValidEmail = (email) => {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
};

const isValidIndianMobile = (mobile) => {
  return /^[6-9]\d{9}$/.test(mobile);
};

// ADMIN LOGIN SERVICE
const loginAdmin = async (credentials = {}) => {
  const { email, password } = credentials;

  if (
    typeof email !== "string" ||
    !email.trim() ||
    typeof password !== "string" ||
    !password
  ) {
    throw createAuthError("Email and password are required.", 400);
  }

  const normalizedEmail = email.trim().toLowerCase();

  const admin = await Admin.findOne({
    email: normalizedEmail,
  }).select("+password");

  if (!admin) {
    throw createAuthError("Invalid email or password.", 401);
  }

  const isPasswordValid = await bcrypt.compare(password, admin.password);

  if (!isPasswordValid) {
    throw createAuthError("Invalid email or password.", 401);
  }

  const token = generateAuthToken(admin._id, admin.role);

  return {
    token,
    admin: {
      id: admin._id,
      name: admin.name,
      email: admin.email,
      role: admin.role,
    },
  };
};

//User Signup Service
const signupUser = async (userData = {}) => {
  const { name, email, mobile, password } = userData;

  // Check required fields and their data types
  if (
    typeof name !== "string" ||
    !name.trim() ||
    typeof email !== "string" ||
    !email.trim() ||
    (typeof mobile !== "string" && typeof mobile !== "number") ||
    typeof password !== "string" ||
    !password
  ) {
    throw createAuthError("Please fill all required fields.", 400);
  }

  // Normalize values
  const normalizedName = name.trim();
  const normalizedEmail = email.trim().toLowerCase();
  const normalizedMobile = String(mobile).trim();

  // Validate email
  if (!isValidEmail(normalizedEmail)) {
    throw createAuthError("Please enter a valid email address.", 400);
  }

  // Validate Indian mobile number
  if (!isValidIndianMobile(normalizedMobile)) {
    throw createAuthError(
      "Please enter a valid 10-digit Indian mobile number.",
      400,
    );
  }

  // Validate password length
  if (password.length < 8) {
    throw createAuthError("Password must contain at least 8 characters.", 400);
  }

  // Check whether the email already exists
  const existingUser = await User.findOne({
    email: normalizedEmail,
  });

  if (existingUser) {
    throw createAuthError("Email already in use.", 409);
  }

  // Hash password before saving
  const hashedPassword = await bcrypt.hash(password, 10);

  const newUser = new User({
    name: normalizedName,
    email: normalizedEmail,
    mobile: normalizedMobile,
    password: hashedPassword,
  });

  await newUser.save();
};

//User Login Service
const loginUser = async (credentials = {}) => {
  const { email, password } = credentials;

  // Validate input
  if (
    typeof email !== "string" ||
    !email.trim() ||
    typeof password !== "string" ||
    !password
  ) {
    throw createAuthError("Email and password are required.", 400);
  }

  // Normalize email
  const normalizedEmail = email.trim().toLowerCase();

  if (!isValidEmail(normalizedEmail)) {
    throw createAuthError("Please enter a valid email address.", 400);
  }

  // Explicitly retrieve password because the model hides it by default
  const user = await User.findOne({
    email: normalizedEmail,
  }).select("+password");

  if (!user) {
    throw createAuthError("Invalid email or password.", 401);
  }

  // Compare entered password with stored hash
  const isMatch = await bcrypt.compare(password, user.password);

  if (!isMatch) {
    throw createAuthError("Invalid email or password.", 401);
  }

  // Prevent deactivated users from logging in
  if (user.isActive === false) {
    throw createAuthError(
      "Your account has been deactivated. Please contact support.",
      403,
    );
  }

  // Generate authentication token
  const token = generateAuthToken(user._id, ROLES.USER);

  // Remove password before returning user data
  const userData = user.toObject();
  delete userData.password;

  return {
    token,
    user: userData,
  };
};

const signupProvider = async (providerData = {}) => {
  const { name, email, mobile, password, city, serviceIds } = providerData;

  if (
    typeof name !== "string" ||
    !name.trim() ||
    typeof email !== "string" ||
    !email.trim() ||
    mobile === undefined ||
    mobile === null ||
    typeof password !== "string" ||
    !password ||
    typeof city !== "string" ||
    !city.trim() ||
    serviceIds === undefined
  ) {
    throw createAuthError("Please fill all required fields.", 400);
  }
  const normalizedEmail = email.trim().toLowerCase();

  if (!isValidEmail(normalizedEmail)) {
    throw createAuthError("Please enter a valid email address.", 400);
  }

  const normalizedMobile = String(mobile).trim();

  if (!isValidIndianMobile(normalizedMobile)) {
    throw createAuthError(
      "Please enter a valid 10-digit Indian mobile number.",
      400,
    );
  }

  if (password.length < 8) {
    throw createAuthError("Password must contain at least 8 characters.", 400);
  }

  // Validate selected Service IDs
  if (
    !Array.isArray(serviceIds) ||
    serviceIds.length === 0 ||
    serviceIds.length > 20
  ) {
    throw createAuthError("Please select between 1 and 20 services.", 400);
  }

  const normalizedServiceIds = serviceIds.map((id) => {
    if (typeof id !== "string" || !/^[a-fA-F0-9]{24}$/.test(id.trim())) {
      throw createAuthError("One or more service IDs are invalid.", 400);
    }

    return id.trim().toLowerCase();
  });

  // Prevent duplicate Service IDs
  if (new Set(normalizedServiceIds).size !== normalizedServiceIds.length) {
    throw createAuthError("Duplicate services are not allowed.", 400);
  }

  // Get active category IDs
  const activeCategoryIds = await Category.distinct("_id", {
    isActive: true,
  });

  const services = await Service.find({
    _id: { $in: normalizedServiceIds },
    isActive: true,
    category: { $in: activeCategoryIds },
  }).select("_id name");

  if (services.length !== normalizedServiceIds.length) {
    throw createAuthError(
      "One or more selected services do not exist or are inactive.",
      400,
    );
  }

  // Preserve the order selected by the provider
  const servicesById = new Map(
    services.map((service) => [service._id.toString().toLowerCase(), service]),
  );

  const selectedServices = normalizedServiceIds.map((id) =>
    servicesById.get(id),
  );

  if (city.trim().toLowerCase() !== "bhubaneswar") {
    throw createAuthError(
      "HomeMate currently operates only in Bhubaneswar.",
      400,
    );
  }

  const existingProvider = await Provider.findOne({
    email: normalizedEmail,
  });

  if (existingProvider) {
    throw createAuthError("An account with this email already exists.", 409);
  }

  const hashedPassword = await bcrypt.hash(password, 10);

  const newProvider = new Provider({
    name: name.trim(),
    email: normalizedEmail,
    mobile: normalizedMobile,
    password: hashedPassword,
    city: "Bhubaneswar",
    providedServices: selectedServices.map((service) => service.name),
    serviceIds: selectedServices.map((service) => service._id),
  });

  await newProvider.save();
};

const loginProvider = async (credentials = {}) => {
  const { email, password } = credentials;

  if (
    typeof email !== "string" ||
    !email.trim() ||
    typeof password !== "string" ||
    !password
  ) {
    throw createAuthError("Email and password are required.", 400);
  }

  const normalizedEmail = email.trim().toLowerCase();

  const provider = await Provider.findOne({
    email: normalizedEmail,
  }).select("+password");

  if (!provider) {
    throw createAuthError("Invalid email or password.", 401);
  }

  const isMatch = await bcrypt.compare(password, provider.password);

  if (!isMatch) {
    throw createAuthError("Invalid email or password.", 401);
  }

  if (provider.status !== PROVIDER_STATUS.APPROVED) {
    throw createAuthError("Your account is not approved yet.", 403);
  }

  const token = generateAuthToken(provider._id, ROLES.PROVIDER);

  const providerData = provider.toObject();
  delete providerData.password;

  return {
    token,
    user: providerData,
  };
};

module.exports = {
  loginAdmin,
  signupUser,
  loginUser,
  signupProvider,
  loginProvider,
};
