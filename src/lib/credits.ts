import { z } from 'zod'

/** Credits have two decimal places (numeric(14,2) on the server). */
export const roundCredits = (n: number) => Math.round(n * 100) / 100

const twoDecimals = (n: number) => Math.abs(n * 100 - Math.round(n * 100)) < 1e-6

/** Form field for a credit amount of at least `min`, two decimals at most. */
export const creditField = (min: number) =>
  z.coerce
    .number('validation.required')
    .min(min, min > 0 ? 'validation.required' : 'validation.invalid')
    .refine(twoDecimals, 'validation.invalid')
