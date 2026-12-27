import { z } from 'zod'

import { paginationSchema } from './contracts'

const cleanText = (max: number) =>
  z
    .string()
    .refine(
      (value) =>
        Array.from(value).length >= 1 &&
        Array.from(value).length <= max &&
        value.trim() === value &&
        !/[\p{Cc}]/u.test(value),
    )
const id = z
  .string()
  .min(1)
  .refine((value) => !/[\p{Cc}/\\]/u.test(value))
const order = z.number().int().min(0).max(2147483647)
const status = z.enum(['active', 'disabled'])

export const departmentInputSchema = z.strictObject({
  code: cleanText(64),
  name: cleanText(128),
  parent_id: id.nullable(),
  sort_order: order,
})
export const departmentSchema = z.strictObject({
  id,
  code: z.string().min(1),
  name: z.string().min(1),
  parent_id: id.nullable(),
  parent_name: z.string().min(1).nullable(),
  sort_order: order,
  status,
  child_count: z.number().int().min(0),
})
export const departmentPageSchema = z.strictObject({
  items: z.array(departmentSchema),
  pagination: paginationSchema,
})
export const departmentStatusSchema = z.strictObject({ status })
export const departmentQuerySchema = z.strictObject({
  page: z.number().int().min(1).max(1000000),
  page_size: z.number().int().min(1).max(100),
  q: cleanText(100).optional(),
  status: status.optional(),
  parent_id: id.optional(),
})
export type Department = z.infer<typeof departmentSchema>
export type DepartmentInput = z.infer<typeof departmentInputSchema>
export type DepartmentStatus = z.infer<typeof departmentStatusSchema>['status']
export type DepartmentQuery = z.infer<typeof departmentQuerySchema>
