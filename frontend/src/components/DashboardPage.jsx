import { useState } from 'react'

import { Button, InlineState, PageHeading, Panel } from './Shared'
import { useApiResource } from '../hooks/useApiResource'
import { todayLocalDate } from '../utils/date'

function StatCard({ label, value, note, icon }) {
  const iconClasses = {
    students: 'bg-blue-50 text-blue-700',
    present: 'bg-emerald-50 text-emerald-700',
    absent: 'bg-rose-50 text-rose-700',
    rate: 'bg-indigo-50 text-indigo-700',
  }
  return (
    <article className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="flex items-start justify-between gap-2">
        <p className="text-xs font-medium text-slate-500">{label}</p>
        <span className={`grid size-8 place-items-center rounded-lg text-sm font-bold ${iconClasses[icon]}`} aria-hidden="true">
          {icon === 'students' ? 'S' : icon === 'present' ? '✓' : icon === 'absent' ? '!' : '%'}
        </span>
      </div>
      <p className="mt-3 text-2xl font-semibold tracking-tight text-slate-800">{value}</p>
      <p className="mt-1 text-[11px] text-slate-500">{note}</p>
    </article>
  )
}

export default function DashboardPage({ user, refreshKey, onNavigate }) {
  const [selectedDate, setSelectedDate] = useState(todayLocalDate)
  const { data, loading, error } = useApiResource('/dashboard', { date: selectedDate }, refreshKey)
  const stats = data?.stats

  return (
    <div>
      <PageHeading
        title={`Good day, ${user.full_name}`}
        description={data?.school_name || 'School name has not been configured yet.'}
        actions={(
          <label className="grid gap-1 text-[11px] font-medium text-slate-600">
            Attendance date
            <input
              aria-label="Attendance date"
              className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs"
              onChange={(event) => setSelectedDate(event.target.value)}
              type="date"
              value={selectedDate}
            />
          </label>
        )}
      />

      <InlineState loading={loading} error={error}>
        {data && (
          <>
            <section aria-label="Attendance statistics" className="mb-5 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
              <StatCard label="Active students" value={stats.total_students} note="In your accessible classes" icon="students" />
              <StatCard label="Present" value={stats.present} note={`${stats.late} marked late`} icon="present" />
              <StatCard label="Absent" value={stats.absent} note={`${stats.not_marked} not marked`} icon="absent" />
              <StatCard label="Attendance rate" value={`${stats.attendance_rate}%`} note="Present and late / active students" icon="rate" />
            </section>

            <div className="mb-5 grid gap-4 xl:grid-cols-[1.5fr_1fr]">
              <Panel
                title="Attendance overview"
                description="Present and late students as a percentage of active enrollment"
              >
                {data.weekly_attendance.every((item) => item.marked === 0)
                  ? <div className="py-12 text-center text-sm text-slate-500">No attendance has been recorded for this week.</div>
                  : (
                    <div className="flex h-64 items-end gap-3 border-b border-slate-100 px-2 pt-5 sm:gap-5">
                      {data.weekly_attendance.map((item) => (
                        <div className="flex h-full flex-1 flex-col items-center justify-end gap-2" key={item.date}>
                          <span className="text-[11px] text-slate-600">{item.attendance_rate}%</span>
                          <div className="flex h-[78%] w-full max-w-12 items-end overflow-hidden rounded-t-md bg-blue-50">
                            <div
                              className="w-full rounded-t-md bg-blue-500 transition-[height]"
                              style={{ height: `${item.attendance_rate}%` }}
                              title={`${item.present} present, ${item.late} late, ${item.absent} absent`}
                            />
                          </div>
                          <span className="text-[11px] text-slate-500">{item.label}</span>
                        </div>
                      ))}
                    </div>
                  )}
              </Panel>

              <Panel
                title="Class summaries"
                description={`Attendance on ${selectedDate}`}
                actions={<Button variant="quiet" onClick={() => onNavigate(user.role === 'teacher' ? 'my-classes' : 'classes')}>View classes</Button>}
              >
                {data.class_summaries.length === 0
                  ? <div className="py-10 text-center text-sm text-slate-500">No classes are available for this account.</div>
                  : (
                    <div className="divide-y divide-slate-100">
                      {data.class_summaries.map((item) => (
                        <div className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0" key={item.id}>
                          <div>
                            <p className="text-sm font-medium text-slate-800">{item.class_name} · {item.section}</p>
                            <p className="mt-1 text-xs text-slate-500">{item.total_students} active students · {item.academic_year}</p>
                          </div>
                          <div className="text-right">
                            <p className="text-sm font-semibold text-slate-800">{item.attendance_rate}%</p>
                            <p className="text-[11px] text-slate-500">{item.present + item.late} present / {item.absent} absent</p>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
              </Panel>
            </div>

            <Panel
              title="Recent attendance"
              description="Recorded check-ins for the selected date"
              actions={<Button variant="quiet" onClick={() => onNavigate(user.role === 'teacher' ? 'attendance-history' : 'attendance')}>View attendance</Button>}
            >
              {data.recent_attendance.length === 0
                ? <div className="py-10 text-center text-sm text-slate-500">No attendance records for this date.</div>
                : (
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[560px] text-left text-xs">
                      <thead className="border-b border-slate-100 text-[10px] uppercase tracking-wide text-slate-400">
                        <tr><th className="py-3 pr-4">Student</th><th className="py-3 pr-4">Class</th><th className="py-3 pr-4">Status</th><th className="py-3">Marked by</th></tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {data.recent_attendance.map((item) => (
                          <tr key={item.id}>
                            <td className="py-3 pr-4 font-medium text-slate-700">{item.full_name} <span className="ml-1 font-normal text-slate-400">{item.roll_number}</span></td>
                            <td className="py-3 pr-4 text-slate-600">{item.class_name} · {item.section}</td>
                            <td className="py-3 pr-4"><AttendanceStatus status={item.status} /></td>
                            <td className="py-3 text-slate-600">{item.marked_by_name || '—'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
            </Panel>
          </>
        )}
      </InlineState>
    </div>
  )
}

function AttendanceStatus({ status }) {
  const color = status === 'Present'
    ? 'bg-emerald-50 text-emerald-700'
    : status === 'Late'
      ? 'bg-amber-50 text-amber-700'
      : 'bg-rose-50 text-rose-700'
  return <span className={`rounded-full px-2.5 py-1 text-[11px] font-medium ${color}`}>{status}</span>
}
