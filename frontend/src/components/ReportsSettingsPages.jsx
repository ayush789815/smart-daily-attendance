import { useState } from 'react'

import { api } from '../services/api'
import {
  Button,
  EmptyState,
  ErrorState,
  FormError,
  InlineState,
  PageHeading,
  Panel,
  SelectField,
  TextField,
} from './Shared'
import { useApiResource } from '../hooks/useApiResource'
import { todayLocalDate } from '../utils/date'

function firstDayOfCurrentMonth() {
  const today = new Date()
  return `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-01`
}

export function ReportsPage({ refreshKey }) {
  const [startDate, setStartDate] = useState(firstDayOfCurrentMonth)
  const [endDate, setEndDate] = useState(todayLocalDate)
  const [classId, setClassId] = useState('')
  const [groupBy, setGroupBy] = useState('day')
  const { data: classData } = useApiResource('/classes', {}, refreshKey)
  const { data, loading, error } = useApiResource(
    '/reports/attendance',
    { start_date: startDate, end_date: endDate, class_id: classId || undefined, group_by: groupBy },
    refreshKey,
  )
  const chartData = Object.values((data?.items || []).reduce((periods, item) => {
    const period = periods[item.period] || {
      period: item.period,
      present: 0,
      late: 0,
      absent: 0,
      marked: 0,
    }
    period.present += item.present
    period.late += item.late
    period.absent += item.absent
    period.marked += item.marked
    periods[item.period] = period
    return periods
  }, {})).map((item) => ({
    ...item,
    attendance_rate: item.marked
      ? Math.round(((item.present + item.late) * 1000) / item.marked) / 10
      : 0,
  }))

  return (
    <div>
      <PageHeading title="Attendance reports" description="Attendance summaries calculated from saved attendance records." />
      <Panel title="Report filters" className="mb-4">
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <TextField label="From" onChange={(event) => setStartDate(event.target.value)} type="date" value={startDate} />
          <TextField label="To" onChange={(event) => setEndDate(event.target.value)} type="date" value={endDate} />
          <SelectField label="Class" onChange={(event) => setClassId(event.target.value)} value={classId}>
            <option value="">All accessible classes</option>
            {(classData?.items || []).map((item) => <option key={item.id} value={item.id}>{item.class_name} · {item.section}</option>)}
          </SelectField>
          <SelectField label="Group results by" onChange={(event) => setGroupBy(event.target.value)} value={groupBy}>
            <option value="day">Day</option>
            <option value="month">Month</option>
          </SelectField>
        </div>
      </Panel>

      <Panel title="Attendance report" description={data ? `${data.start_date} to ${data.end_date} · rate calculated from marked records` : undefined}>
        <InlineState loading={loading} error={error} empty={data?.items.length === 0 ? 'No attendance records were found for this range.' : null}>
          <>
            <div className="mb-6 flex h-48 items-end gap-3 border-b border-slate-100 px-2 pt-5 sm:gap-5">
              {chartData.map((item) => (
                <div className="flex h-full flex-1 flex-col items-center justify-end gap-2" key={item.period}>
                  <span className="text-[10px] text-slate-600">{item.attendance_rate}%</span>
                  <div className="flex h-[75%] w-full max-w-12 items-end overflow-hidden rounded-t-md bg-blue-50">
                    <div className="w-full rounded-t-md bg-blue-500" style={{ height: `${item.attendance_rate}%` }} title={`${item.present} present, ${item.late} late, ${item.absent} absent`} />
                  </div>
                  <span className="text-[10px] text-slate-500">{item.period}</span>
                </div>
              ))}
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[700px] text-left text-xs">
              <thead className="border-b border-slate-100 text-[10px] uppercase tracking-wide text-slate-400">
                <tr><th className="py-3 pr-4">{groupBy === 'month' ? 'Month' : 'Date'}</th><th className="py-3 pr-4">Class</th><th className="py-3 pr-4">Present</th><th className="py-3 pr-4">Late</th><th className="py-3 pr-4">Absent</th><th className="py-3 pr-4">Marked</th><th className="py-3">Rate of marked records</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data?.items.map((item, index) => (
                  <tr key={`${item.period}-${item.class_id}-${index}`}>
                    <td className="py-3 pr-4 text-slate-600">{item.period}</td>
                    <td className="py-3 pr-4 font-medium text-slate-700">{item.class_name} · {item.section}</td>
                    <td className="py-3 pr-4 text-slate-600">{item.present}</td>
                    <td className="py-3 pr-4 text-slate-600">{item.late}</td>
                    <td className="py-3 pr-4 text-slate-600">{item.absent}</td>
                    <td className="py-3 pr-4 text-slate-600">{item.marked}</td>
                    <td className="py-3 font-medium text-slate-700">{item.attendance_rate}%</td>
                  </tr>
                ))}
              </tbody>
              </table>
            </div>
          </>
        </InlineState>
      </Panel>
    </div>
  )
}

export function SettingsPage({ refreshKey, onRefresh, notify }) {
  const { data, loading, error } = useApiResource('/settings', {}, refreshKey)
  const [schoolName, setSchoolName] = useState(null)
  const [saveError, setSaveError] = useState('')
  const [saving, setSaving] = useState(false)
  const currentName = schoolName ?? data?.settings.school_name ?? ''

  async function submit(event) {
    event.preventDefault()
    setSaving(true)
    setSaveError('')
    try {
      await api.put('/settings', { school_name: schoolName ?? data?.settings.school_name ?? '' })
      setSchoolName(null)
      onRefresh()
      notify('School settings updated.')
    } catch (requestError) {
      setSaveError(requestError.message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <div>
      <PageHeading title="Settings" description="Manage school-wide settings stored in the database." />
      <Panel title="School profile">
        {loading ? <p className="py-8 text-sm text-slate-500">Loading settings…</p> : error ? <ErrorState>{error}</ErrorState> : (
          <form className="max-w-xl space-y-4" onSubmit={submit}>
            {!data?.settings.school_name && <EmptyState>Set a school name to display it on the dashboard.</EmptyState>}
            <TextField label="School name" maxLength="120" onChange={(event) => setSchoolName(event.target.value)} required value={currentName} />
            <FormError message={saveError} />
            <Button disabled={saving}>{saving ? 'Saving…' : 'Save settings'}</Button>
          </form>
        )}
      </Panel>
    </div>
  )
}

export function ProfilePage({ refreshKey }) {
  const { data, loading, error } = useApiResource('/profile', {}, refreshKey)

  return (
    <div>
      <PageHeading title="My profile" description="Your account details and class access." />
      <Panel title="Account">
        <InlineState loading={loading} error={error}>
          {data && (
            <div className="grid gap-6 lg:grid-cols-2">
              <dl className="grid gap-4 text-sm">
                <Detail label="Name" value={data.user.full_name} />
                <Detail label="Username" value={data.user.username} />
                <Detail label="Role" value={data.user.role} />
              </dl>
              <div>
                <h3 className="mb-3 text-xs font-semibold text-slate-700">Assigned classes</h3>
                {data.classes.length === 0
                  ? <EmptyState>No classes are currently assigned.</EmptyState>
                  : <ul className="divide-y divide-slate-100">{data.classes.map((item) => <li className="py-3 text-sm text-slate-700" key={item.id}>{item.class_name} · {item.section} <span className="text-xs text-slate-500">({item.academic_year})</span></li>)}</ul>}
              </div>
            </div>
          )}
        </InlineState>
      </Panel>
    </div>
  )
}

function Detail({ label, value }) {
  return <div><dt className="text-xs text-slate-500">{label}</dt><dd className="mt-1 font-medium capitalize text-slate-800">{value}</dd></div>
}

