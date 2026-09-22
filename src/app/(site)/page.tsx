import type { Metadata } from 'next'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { Fraunces } from 'next/font/google'
import { getAccountContext } from '@/lib/auth/account-context'
import { homePathFor } from '@/lib/auth/home-path'
import { HeroVisual } from '@/components/marketing/hero-visual'
import { DemoForm } from '@/components/marketing/demo-form'

// Loaded only by this route, so the app's own pages never pay for it.
const fraunces = Fraunces({
  subsets: ['latin'],
  variable: '--font-fraunces',
  axes: ['SOFT', 'WONK', 'opsz'],
  display: 'swap',
})

export const metadata: Metadata = {
  title: 'ClassBoard — the school diary parents can actually see',
  description:
    'ClassBoard puts homework, tests, notices and consent slips in one place for every teacher, student and parent in your school.',
}

const ENTRY_TYPES = [
  { label: 'Homework', className: 'bg-entry-homework' },
  { label: 'Classwork', className: 'bg-entry-classwork' },
  { label: 'Test', className: 'bg-entry-test' },
  { label: 'Notice', className: 'bg-entry-notice' },
  { label: 'Consent', className: 'bg-entry-consent' },
]

const SERVICES = [
  {
    title: 'The class diary',
    tone: 'bg-entry-homework',
    body: 'Teachers post homework, classwork and tests with a due date, details and photos of the board. Students open their diary to Today, This week and Later — and tick things off as they finish.',
  },
  {
    title: 'Consent slips that come back',
    tone: 'bg-entry-consent',
    body: 'Send a trip or activity slip to one class or the whole school. Parents answer on their phone, and the teacher sees at a glance who has not replied yet.',
  },
  {
    title: 'A login for every parent',
    tone: 'bg-entry-notice',
    body: 'Adding a student creates their login and their parent’s. Both arrive on a printable slip you can hand out at the gate or send on WhatsApp — no email address required.',
  },
  {
    title: 'Classes and subject teachers',
    tone: 'bg-entry-classwork',
    body: 'Class teachers run their own list of students and assign subject teachers. Subject teachers see the class they teach and nothing else. Admins see the whole school.',
  },
  {
    title: 'Reminders before the due date',
    tone: 'bg-entry-test',
    body: 'The evening before and the morning of a due date, students who have not ticked an item — and their parents — get a reminder, in your school’s own time zone and outside quiet hours.',
  },
  {
    title: 'One school’s data stays one school’s',
    tone: 'bg-marigold',
    body: 'Every read and write is checked by the database itself, not only by the app. A teacher sees the classes they teach; a parent sees their own children; no school can reach another’s students.',
  },
]

const STEPS = [
  {
    title: 'We set up your school',
    body: 'Send us your school name and logo. We create the workspace and hand you the admin login.',
  },
  {
    title: 'You add teachers and classes',
    body: 'Teachers sign in with an email or a phone number. Class teachers build their class lists, and every student gets a login as they are added.',
  },
  {
    title: 'The slips go home',
    body: 'Each student’s login and their parent’s print on one slip. Parents sign in, change the password, and the diary is simply there.',
  },
]

const BELIEFS: [string, string][] = [
  ['Nothing to install', 'It runs in the browser on any phone, and can be added to the home screen.'],
  ['No email needed', 'Students and parents sign in with a username the school generates, or a phone number.'],
  ['Separated at the database', 'Row-level security, not just screens, keeps each school’s records to itself.'],
]

export default async function Landing() {
  const ctx = await getAccountContext()
  if (ctx) {
    // Signed-in visitors go where they were going; only the signed-out see the landing page.
    const home = homePathFor(ctx)
    redirect(home.startsWith('/login') ? `/logout?next=${encodeURIComponent(home)}` : home)
  }

  return (
    <div className={`${fraunces.variable} marketing min-h-full`}>
      <header className="sticky top-0 z-30 border-b border-ink-line/70 bg-ink/85 backdrop-blur-md">
        <div className="marketing-shell flex h-16 items-center justify-between gap-4">
          <Link href="/" className="font-display text-2xl tracking-tight">
            ClassBoard
          </Link>
          <nav className="flex items-center gap-2 sm:gap-5">
            <a href="#services" className="hidden text-sm text-paper-mute hover:text-paper sm:inline">
              Services
            </a>
            <a href="#about" className="hidden text-sm text-paper-mute hover:text-paper sm:inline">
              About
            </a>
            <Link
              href="/login"
              className="rounded-full px-3 py-1.5 text-sm text-paper hover:bg-paper/10"
              data-testid="header-sign-in"
            >
              Sign in
            </Link>
            <a
              href="#demo"
              className="rounded-full bg-marigold px-4 py-1.5 text-sm font-medium text-ink-deep hover:bg-[#f2b558]"
            >
              Request a demo
            </a>
          </nav>
        </div>
      </header>

      <main>
        <section className="relative overflow-hidden">
          <div className="absolute inset-0">
            <HeroVisual />
          </div>
          <div className="hero-scrim pointer-events-none absolute inset-0" />
          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-64 bg-gradient-to-b from-transparent to-ink" />
          <div className="marketing-shell relative flex min-h-[86vh] items-center py-24">
            <div className="margin-rule max-w-2xl pl-6 sm:pl-10">
              <h1 className="font-display text-[clamp(2.6rem,6.4vw,5.1rem)] leading-[0.98] tracking-[-0.02em]">
                The homework diary that always makes it home.
              </h1>
              <p className="mt-7 max-w-xl text-lg leading-relaxed text-paper-mute">
                ClassBoard gives every teacher, student and parent in your school one place for homework, tests,
                notices and consent slips — on the phone they already carry.
              </p>
              <div className="mt-9 flex flex-wrap gap-3">
                <a href="#demo" className="btn-marigold">
                  Request a demo
                </a>
                <Link href="/login" className="btn-ghost-paper" data-testid="hero-sign-in">
                  Sign in
                </Link>
              </div>
              <ul className="mt-12 flex flex-wrap gap-x-6 gap-y-3">
                {ENTRY_TYPES.map((t) => (
                  <li key={t.label} className="flex items-center gap-2 text-sm text-paper-mute">
                    <span className={`h-2.5 w-2.5 rounded-[3px] ${t.className}`} />
                    {t.label}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>

        <section id="services" className="scroll-mt-16 border-t border-ink-line/60 bg-ink-deep/40 py-24">
          <div className="marketing-shell">
            <div className="margin-rule pl-6 sm:pl-10">
              <h2 className="font-display text-[clamp(2rem,3.6vw,3.1rem)] leading-tight tracking-[-0.015em]">
                What your school gets
              </h2>
              <p className="mt-4 max-w-2xl text-paper-mute">
                One diary for the whole school, and the accounts and permissions that make it work on the first day.
              </p>
              <ul className="mt-14 border-t border-ink-line/60">
                {SERVICES.map((s) => (
                  <li
                    key={s.title}
                    className="grid gap-3 border-b border-ink-line/60 py-8 sm:grid-cols-[auto_20rem_1fr] sm:gap-8"
                  >
                    <span className={`w-10 rounded-full sm:h-full sm:w-1 ${s.tone} h-1`} />
                    <h3 className="font-display text-2xl leading-snug">{s.title}</h3>
                    <p className="max-w-prose leading-relaxed text-paper-mute">{s.body}</p>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>

        <section className="py-24">
          <div className="marketing-shell">
            <div className="margin-rule pl-6 sm:pl-10">
              <h2 className="font-display text-[clamp(2rem,3.6vw,3.1rem)] leading-tight tracking-[-0.015em]">
                Getting started takes a week, not a term
              </h2>
              <ol className="mt-14 grid gap-10 sm:grid-cols-3">
                {STEPS.map((step, i) => (
                  <li key={step.title}>
                    <span className="font-display text-5xl text-marigold">{i + 1}</span>
                    <h3 className="mt-4 font-display text-2xl leading-snug">{step.title}</h3>
                    <p className="mt-3 leading-relaxed text-paper-mute">{step.body}</p>
                  </li>
                ))}
              </ol>
            </div>
          </div>
        </section>

        <section id="about" className="scroll-mt-16 border-t border-ink-line/60 bg-ink-deep/40 py-24">
          <div className="marketing-shell">
            <div className="margin-rule grid gap-12 pl-6 sm:pl-10 lg:grid-cols-[1.1fr_1fr]">
              <div>
                <h2 className="font-display text-[clamp(2rem,3.6vw,3.1rem)] leading-tight tracking-[-0.015em]">
                  Why we built it
                </h2>
                <div className="mt-6 space-y-5 text-lg leading-relaxed text-paper-mute">
                  <p>
                    A paper diary only works if it survives the school bag. The entry has to be copied down before
                    the bell, carried home, and found again by a parent who may not read English easily — and a
                    consent slip has to make the same trip twice.
                  </p>
                  <p>
                    ClassBoard is built for schools where most parents’ only computer is the phone in their pocket,
                    and where plenty of them have no email address at all. So the school issues every account
                    itself, on a slip a child can carry home, and the app stays plain enough to use on the first try.
                  </p>
                </div>
              </div>
              <ul className="space-y-px self-start overflow-hidden rounded-2xl border border-ink-line/70">
                {BELIEFS.map(([title, body]) => (
                  <li key={title} className="bg-ink/60 p-6">
                    <h3 className="font-display text-xl">{title}</h3>
                    <p className="mt-2 leading-relaxed text-paper-mute">{body}</p>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>

        <section id="demo" className="scroll-mt-16 py-24">
          <div className="marketing-shell">
            <div className="margin-rule grid gap-14 pl-6 sm:pl-10 lg:grid-cols-[1fr_1.15fr]">
              <div>
                <h2 className="font-display text-[clamp(2rem,3.6vw,3.1rem)] leading-tight tracking-[-0.015em]">
                  See it with your own classes
                </h2>
                <p className="mt-5 max-w-prose leading-relaxed text-paper-mute">
                  Tell us about your school and we will walk you through ClassBoard set up the way you would run it —
                  your classes, your subjects, your consent slips. If it fits, we can have your first class posting
                  the same week.
                </p>
                <p className="mt-6 text-sm text-paper-mute/80">
                  Already have an account?{' '}
                  <Link href="/login" className="text-marigold underline-offset-4 hover:underline">
                    Sign in instead
                  </Link>
                  .
                </p>
              </div>
              <DemoForm />
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-ink-line/60 bg-ink-deep py-10">
        <div className="marketing-shell flex flex-wrap items-center justify-between gap-4 text-sm text-paper-mute">
          <p className="font-display text-lg text-paper">ClassBoard</p>
          <p>A digital diary for schools.</p>
          <Link href="/login" className="hover:text-paper">
            Sign in
          </Link>
        </div>
      </footer>
    </div>
  )
}
