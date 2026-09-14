export type FormState = { errors: Record<string, string>; ok: boolean }

export const initialFormState: FormState = { errors: {}, ok: false }
