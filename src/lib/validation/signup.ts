import { z } from "zod";
import { passwordSchema } from "@/lib/validation/password";

/**
 * The two sign-up forms, shared by the browser (instant feedback) and the server actions (the check that counts). Asking to sign up
 * takes no password: the password is chosen on the confirm page, after the email address is proven. Pure.
 */

const name = z.string().trim().min(2, "Enter your full name.").max(100, "That name is too long.");
const phone = z
  .string()
  .trim()
  .min(7, "Enter a valid phone number.")
  .max(20, "Enter a valid phone number.")
  .regex(/^[0-9+()\-.\s]+$/, "Use digits, spaces and + ( ) - . only.");

export const signupRequestSchema = z.object({
  name,
  email: z.string().trim().toLowerCase().email("Enter a valid email address.").max(255),
  phone,
  // A field people never see. Anything in it means a script filled the form.
  website: z.string().max(200).default(""),
});
export type SignupRequestInput = z.input<typeof signupRequestSchema>;

export const completeSignupSchema = z
  .object({
    token: z.string().regex(/^[a-f0-9]{64}$/, "This link is not valid."),
    name,
    phone,
    password: passwordSchema,
    confirmPassword: z.string(),
    acceptTerms: z.boolean().refine((v) => v, "Accept the Terms and Privacy Policy to continue."),
  })
  .refine((v) => v.password === v.confirmPassword, { path: ["confirmPassword"], message: "The passwords do not match." });
export type CompleteSignupInput = z.input<typeof completeSignupSchema>;
