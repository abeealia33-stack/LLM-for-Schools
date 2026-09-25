type Contactable = { phone: string | null; email: string | null; schoolName: string }

/**
 * Exported separately from the component so the link building can be tested without
 * rendering. WhatsApp wants digits only, no plus and no spaces.
 */
export function contactLinks(lead: Contactable) {
  const digits = lead.phone?.replace(/\D/g, '') ?? ''
  const greeting = `Hello, this is ClassBoard about ${lead.schoolName}.`
  return {
    tel: lead.phone ? `tel:${digits}` : null,
    mailto: lead.email ? `mailto:${lead.email}` : null,
    whatsapp: digits ? `https://wa.me/${digits}?text=${encodeURIComponent(greeting)}` : null,
  }
}

export function ContactButtons({ lead }: { lead: Contactable }) {
  const links = contactLinks(lead)
  const items = [
    ['Call', links.tel],
    ['Email', links.mailto],
    ['WhatsApp', links.whatsapp],
  ] as const

  return (
    <div className="flex flex-wrap gap-2">
      {items.map(([label, href]) =>
        href ? (
          <a
            key={label}
            href={href}
            target={label === 'WhatsApp' ? '_blank' : undefined}
            rel={label === 'WhatsApp' ? 'noopener' : undefined}
            className="btn-secondary px-3 py-1.5 text-sm"
          >
            {label}
          </a>
        ) : null,
      )}
    </div>
  )
}
