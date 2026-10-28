import { describe, it, expect } from "vitest";
import { signupSchema, loginSchema } from "../src/validators/authValidator.js";
import { verifyEmailSchema } from "../src/validators/emailVerificationValidator.js";
import { resendVerificationSchema } from "../src/validators/resendVerificationValidator.js";
import { forgotPasswordSchema } from "../src/validators/forgotPasswordValidator.js";
import { resetPasswordSchema } from "../src/validators/resetPasswordValidator.js";

describe("Signup validation", () => {
  it("accepts valid signup data and normalizes email", () => {
    const result = signupSchema.body.safeParse({
      fullName: "Test User",
      email: "TESTUSER@example.com",
      password: "StrongPassword123!",
    });

    expect(result.success).toBe(true);

    if (result.success) {
      expect(result.data.email).toBe("testuser@example.com");
    }
  });

  it("rejects passwords shorter than 12 characters", () => {
    const result = signupSchema.body.safeParse({
      fullName: "Test User",
      email: "test@example.com",
      password: "short",
    });

    expect(result.success).toBe(false);
  });

  it("rejects invalid email addresses", () => {
    const result = signupSchema.body.safeParse({
      fullName: "Test User",
      email: "not-an-email",
      password: "StrongPassword123!",
    });

    expect(result.success).toBe(false);
  });

  it("rejects unexpected fields", () => {
    const result = signupSchema.body.safeParse({
      fullName: "Test User",
      email: "test@example.com",
      password: "StrongPassword123!",
      role: "ADMIN",
    });

    expect(result.success).toBe(false);
  });
});

describe("Login validation", () => {
  it("accepts valid login data", () => {
    const result = loginSchema.body.safeParse({
      email: "test@example.com",
      password: "StrongPassword123!",
    });

    expect(result.success).toBe(true);
  });

  it("rejects a missing password", () => {
    const result = loginSchema.body.safeParse({
      email: "test@example.com",
    });

    expect(result.success).toBe(false);
  });
});

describe("Email verification validation", () => {
  it("accepts a verification token", () => {
    const result = verifyEmailSchema.body.safeParse({
      token: "a".repeat(64),
    });

    expect(result.success).toBe(true);
  });

  it("rejects a missing verification token", () => {
    const result = verifyEmailSchema.body.safeParse({});

    expect(result.success).toBe(false);
  });
});

describe("Resend verification validation", () => {
  it("normalizes the email address", () => {
    const result = resendVerificationSchema.body.safeParse({
      email: "TEST@example.com",
    });

    expect(result.success).toBe(true);

    if (result.success) {
      expect(result.data.email).toBe("test@example.com");
    }
  });
});

describe("Forgot password validation", () => {
  it("accepts a valid email", () => {
    const result = forgotPasswordSchema.body.safeParse({
      email: "test@example.com",
    });

    expect(result.success).toBe(true);
  });
});

describe("Reset password validation", () => {
  it("accepts a valid token and new password", () => {
    const result = resetPasswordSchema.body.safeParse({
      token: "a".repeat(64),
      newPassword: "MyNewStrongPassword123!",
    });

    expect(result.success).toBe(true);
  });

  it("rejects a short new password", () => {
    const result = resetPasswordSchema.body.safeParse({
      token: "a".repeat(64),
      newPassword: "short",
    });

    expect(result.success).toBe(false);
  });
});
