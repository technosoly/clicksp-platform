-- The customer's gender, chosen on the account panel (optional).
ALTER TABLE "user_profiles" ADD COLUMN "gender" VARCHAR(6);
ALTER TABLE "user_profiles" ADD CONSTRAINT "user_profiles_gender_check" CHECK ("gender" IS NULL OR "gender" IN ('female', 'male'));
