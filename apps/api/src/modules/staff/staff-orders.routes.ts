import {
  RecordPaymentInput,
  RejectPaymentInput,
  STAFF_ACTION_ROLES,
  StaffArrivedInput,
  type StaffOrderAction,
} from '@baladna/shared'
import type { FastifyInstance, FastifyRequest } from 'fastify'
import { HttpError } from '../../errors'
import type { StaffAuth } from './auth'
import { getCashierBoard, getKitchenBoard, type StaffOrderDeps, staffActions } from './staff-orders.service'

const CODE_RE = /^B-\d{3,6}$/

type CodeReq = FastifyRequest<{ Params: { code: string } }>

function codeOf(req: CodeReq) {
  const code = req.params.code.trim().toUpperCase()
  if (!CODE_RE.test(code)) throw new HttpError(404, 'order_not_found', 'ما لقينا هالطلب')
  return code
}

/** Cashier board, kitchen screen and every staff order action (PRD §2, §5). */
export function staffOrderRoutes(deps: StaffOrderDeps, auth: StaffAuth) {
  const can = (action: StaffOrderAction) => ({ preHandler: auth.requireRole(...STAFF_ACTION_ROLES[action]) })

  return async function (app: FastifyInstance) {
    app.addHook('onSend', async (_req, reply) => {
      reply.header('cache-control', 'no-store')
    })

    app.get('/staff/orders/board', { preHandler: auth.requireRole('cashier') }, () => getCashierBoard(deps))
    app.get('/staff/kitchen', { preHandler: auth.requireRole('kitchen') }, () => getKitchenBoard(deps))

    app.post<{ Params: { code: string } }>('/staff/orders/:code/confirm-payment', can('confirm_payment'), (req) =>
      staffActions.confirmPayment(deps, codeOf(req), req.staff!.id),
    )
    app.post<{ Params: { code: string } }>('/staff/orders/:code/reject-payment', can('reject_payment'), (req) => {
      const { reason } = RejectPaymentInput.parse(req.body ?? {})
      return staffActions.rejectPayment(deps, codeOf(req), req.staff!.id, reason)
    })
    app.post<{ Params: { code: string } }>('/staff/orders/:code/arrived', can('arrived'), (req) =>
      staffActions.arrived(deps, codeOf(req), StaffArrivedInput.parse(req.body ?? {})),
    )
    app.post<{ Params: { code: string } }>('/staff/orders/:code/start', can('start'), (req) =>
      staffActions.start(deps, codeOf(req)),
    )
    app.post<{ Params: { code: string } }>('/staff/orders/:code/ready', can('ready'), (req) =>
      staffActions.ready(deps, codeOf(req)),
    )
    app.post<{ Params: { code: string } }>('/staff/orders/:code/handover', can('handover'), (req) =>
      staffActions.handover(deps, codeOf(req)),
    )
    app.post<{ Params: { code: string } }>('/staff/orders/:code/record-payment', can('record_payment'), (req) => {
      const { via } = RecordPaymentInput.parse(req.body ?? {})
      return staffActions.recordPayment(deps, codeOf(req), req.staff!.id, via)
    })
    app.post<{ Params: { code: string } }>('/staff/orders/:code/close', can('close'), (req) =>
      staffActions.close(deps, codeOf(req)),
    )
    app.post<{ Params: { code: string } }>('/staff/orders/:code/spam', can('mark_spam'), (req) =>
      staffActions.markSpam(deps, codeOf(req), req.staff!.id),
    )
  }
}
