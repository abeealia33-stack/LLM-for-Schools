export type DemoRequestState = {
  errors: Record<string, string>
  values: { schoolName?: string; contactName?: string; email?: string; phone?: string; city?: string; message?: string }
  sent: { schoolName: string } | null
}

export const initialDemoRequestState: DemoRequestState = { errors: {}, values: {}, sent: null }
