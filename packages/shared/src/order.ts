import { z } from 'zod'

/** Order types (PRD §3): table via QR, pickup now, or pre-order for later. */
export const OrderType = z.enum(['dine_in', 'pickup', 'preorder'])
export type OrderType = z.infer<typeof OrderType>

/** Order statuses: the state machine in PRD §5. */
export const OrderStatus = z.enum([
  'pending_payment',
  'payment_submitted',
  'expired',
  'rejected',
  'confirmed',
  'preparing',
  'ready',
  'served',
  'picked_up',
  'closed',
])
export type OrderStatus = z.infer<typeof OrderStatus>

/** Allowed transitions. The API must reject anything not listed here. */
export const ORDER_TRANSITIONS: Readonly<Record<OrderStatus, readonly OrderStatus[]>> = {
  pending_payment: ['payment_submitted', 'expired'],
  payment_submitted: ['confirmed', 'rejected'],
  rejected: ['payment_submitted'], // customer re-uploads the receipt
  expired: [],
  confirmed: ['preparing'], // a preorder waits for "arrived" before this (see arrived_at)
  preparing: ['ready'],
  ready: ['served', 'picked_up'],
  served: ['closed'],
  picked_up: ['closed'],
  closed: [],
}

export function canTransition(from: OrderStatus, to: OrderStatus): boolean {
  return ORDER_TRANSITIONS[from].includes(to)
}

/** Arabic labels shown to customers and staff. */
export const ORDER_STATUS_LABEL_AR: Readonly<Record<OrderStatus, string>> = {
  pending_payment: 'بانتظار الدفع',
  payment_submitted: 'بانتظار تأكيد الدفع',
  expired: 'انتهت المهلة',
  rejected: 'الدفع مرفوض',
  confirmed: 'تم التأكيد',
  preparing: 'بالمطبخ',
  ready: 'جاهز',
  served: 'تم التقديم',
  picked_up: 'تم الاستلام',
  closed: 'مكتمل',
}
