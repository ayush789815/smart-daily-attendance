export function PageHeading({ title, description, actions }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-800">{title}</h1>
        {description && <p className="mt-1.5 text-sm text-slate-500">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  )
}

export function Panel({ title, description, actions, children, className = '' }) {
  return (
    <section className={`rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5 ${className}`}>
      {(title || actions) && (
        <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
          <div>
            {title && <h2 className="text-sm font-semibold text-slate-800">{title}</h2>}
            {description && <p className="mt-1 text-xs text-slate-500">{description}</p>}
          </div>
          {actions}
        </div>
      )}
      {children}
    </section>
  )
}

export function Button({ children, variant = 'primary', className = '', ...props }) {
  const variants = {
    primary: 'bg-blue-600 text-white hover:bg-blue-700 disabled:bg-blue-300',
    secondary: 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50',
    danger: 'bg-rose-600 text-white hover:bg-rose-700 disabled:bg-rose-300',
    quiet: 'text-slate-600 hover:bg-slate-100',
  }
  return (
    <button
      className={`inline-flex min-h-9 items-center justify-center gap-2 rounded-lg px-3 py-2 text-xs font-medium transition-colors disabled:cursor-not-allowed ${variants[variant]} ${className}`}
      {...props}
    >
      {children}
    </button>
  )
}

export function TextField({ label, className = '', ...props }) {
  return (
    <label className={`grid gap-1.5 text-xs font-medium text-slate-700 ${className}`}>
      {label}
      <input
        className="h-10 min-w-0 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-800 outline-none placeholder:text-slate-400 focus:border-blue-400 focus:ring-2 focus:ring-blue-100"
        {...props}
      />
    </label>
  )
}

export function SelectField({ label, children, className = '', ...props }) {
  return (
    <label className={`grid gap-1.5 text-xs font-medium text-slate-700 ${className}`}>
      {label}
      <select
        className="h-10 min-w-0 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-800 outline-none focus:border-blue-400 focus:ring-2 focus:ring-blue-100"
        {...props}
      >
        {children}
      </select>
    </label>
  )
}

export function LoadingState({ label = 'Loading data…' }) {
  return (
    <div className="flex min-h-32 items-center justify-center gap-3 text-sm text-slate-500" role="status">
      <span className="size-5 animate-spin rounded-full border-2 border-blue-200 border-t-blue-600" />
      {label}
    </div>
  )
}

export function EmptyState({ children = 'No records found.' }) {
  return <div className="py-12 text-center text-sm text-slate-500">{children}</div>
}

export function ErrorState({ children }) {
  return (
    <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700" role="alert">
      {children}
    </div>
  )
}

export function InlineState({ loading, error, empty, children }) {
  if (loading) return <LoadingState />
  if (error) return <ErrorState>{error}</ErrorState>
  if (empty) return <EmptyState>{empty}</EmptyState>
  return children
}

export function StatusBadge({ status }) {
  const tone = {
    Present: 'bg-emerald-50 text-emerald-700',
    Late: 'bg-amber-50 text-amber-700',
    Absent: 'bg-rose-50 text-rose-700',
    admin: 'bg-violet-50 text-violet-700',
    teacher: 'bg-blue-50 text-blue-700',
    Active: 'bg-emerald-50 text-emerald-700',
    Inactive: 'bg-slate-100 text-slate-600',
  }[status] || 'bg-slate-100 text-slate-600'
  return <span className={`inline-flex rounded-full px-2.5 py-1 text-[11px] font-medium ${tone}`}>{status}</span>
}

export function FormError({ message }) {
  return message ? <ErrorState>{message}</ErrorState> : null
}

