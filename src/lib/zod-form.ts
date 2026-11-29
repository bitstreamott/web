import type { TypedSchema, TypedSchemaError } from 'vee-validate'
import type { z } from 'zod'

/**
 * Turns a zod schema into a vee-validate typed schema.
 * ponytail: @vee-validate/zod still pins zod 3, this is the 15 lines we need from it.
 *
 * Error messages in schemas are i18n keys (e.g. 'validation.required').
 * The form field components translate them, so schemas stay locale free.
 */
export function zodForm<T extends z.ZodType>(schema: T): TypedSchema<z.input<T>, z.output<T>> {
  return {
    __type: 'VVTypedSchema',
    async parse(values) {
      const result = await schema.safeParseAsync(values)
      if (result.success) return { value: result.data, errors: [] }
      const byPath = new Map<string, TypedSchemaError>()
      for (const issue of result.error.issues) {
        const path = issue.path.join('.')
        const entry = byPath.get(path) ?? { path, errors: [] }
        entry.errors.push(issue.message)
        byPath.set(path, entry)
      }
      return { errors: [...byPath.values()] }
    },
  }
}

/** Message with params for zod: z.string().min(8, msg('validation.minLength', { min: 8 })). */
export function msg(key: string, params?: Record<string, string | number>): string {
  return params ? `${key}|${JSON.stringify(params)}` : key
}
