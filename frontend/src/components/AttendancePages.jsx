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
  StatusBadge,
} from './Shared'
import { useApiResource } from '../hooks/useApiResource'
import { todayLocalDate } from '../utils/date'

const statuses = ['Present', 'Absent', 'Late']

export function MarkAttendancePage({ refreshKey, onRefresh, notify }) {
  const [classId, setClassId] = useState('')
  const [attendanceDate, setAttendanceDate] = useState(todayLocalDate)
  const [editedMarks, setEditedMarks] = useState({ key: '', values: {} })
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const { data: classData, loading: classesLoading, error: classesError } = useApiResource('/classes', {}, refreshKey)
  const classes = classData?.items || []
  const selectedClassId = classId || (classes[0] ? String(classes[0].id) : '')
  const { data: studentData, loading: studentsLoading, error: studentsError } = useApiResource(
    '/students',
    { class_id: selectedClassId || undefined },
    refreshKey,
  )
  const { data: attendanceData, loading: attendanceLoading, error: attendanceError } = useApiResource(
    '/attendance',
    { class_id: selectedClassId || undefined, date: attendanceDate, limit: 500 },
    refreshKey,
  )
  const markKey = `${selectedClassId}:${attendanceDate}`
  const students = selectedClassId
    ? (studentData?.items || []).filter((item) => item.is_active)
    : []
  const savedMarks = Object.fromEntries(
    (attendanceData?.items || []).map((item) => [item.student_id, item.status]),
  )
  const marks = editedMarks.key === markKey ? editedMarks.values : savedMarks

  async function submit(event) {
    event.preventDefault()
    const records = students
      .filter((student) => marks[student.id])
      .map((student) => ({ student_id: student.id, status: marks[student.id] }))
    if (records.length === 0) {
      setError('Select an attendance status for at least one student.')
      return
    }
    setSaving(true)
    setError('')
    try {
      const result = await api.post('/attendance/bulk', {
        class_id: Number(selectedClassId),
        date: attendanceDate,
        records,
      })
      onRefresh()
      notify(`Attendance saved: ${result.created} new, ${result.updated} updated.`)
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <div>
      <PageHeading title="Mark attendance" description="Record or update attendance for a class and date." />
      <Panel>
        <div className="mb-5 grid gap-4 sm:grid-cols-2">
          <SelectField label="Class" onChange={(event) => setClassId(event.target.value)} value={selectedClassId}>
            {classes.length === 0 && <option value="">No accessible classes</option>}
            {classes.map((item) => <option key={item.id} value={item.id}>{item.class_name} · {item.section}</option>)}
          </SelectField>
          <label className="grid gap-1.5 text-xs font-medium text-slate-700">
            Attendance date
            <input className="h-10 rounded-lg border border-slate-200 px-3 text-sm" onChange={(event) => setAttendanceDate(event.target.value)} type="date" value={attendanceDate} />
          </label>
        </div>
        <InlineState
          loading={classesLoading || (Boolean(selectedClassId) && (studentsLoading || attendanceLoading))}
          error={classesError || studentsError || attendanceError}
          empty={classData && classes.length === 0 ? 'No classes are assigned to this account.' : null}
        >
          {!selectedClassId
            ? <EmptyState>Select a class to load its students.</EmptyState>
            : students.length === 0
              ? <EmptyState>No active students are enrolled in this class.</EmptyState>
              : (
                <form onSubmit={submit}>
                  <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                    <p className="text-sm font-medium text-slate-700">{students.length} active students</p>
                    <Button disabled={saving}>{saving ? 'Saving…' : 'Save attendance'}</Button>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[620px] text-left text-xs">
                      <thead className="border-b border-slate-100 text-[10px] uppercase tracking-wide text-slate-400">
                        <tr><th className="py-3 pr-4">Student</th><th className="py-3 pr-4">Roll number</th><th className="py-3">Attendance status</th></tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {students.map((student) => (
                          <tr key={student.id}>
                            <td className="py-3 pr-4 font-medium text-slate-700">{student.full_name}</td>
                            <td className="py-3 pr-4 text-slate-600">{student.roll_number}</td>
                            <td className="py-2">
                              <select
                                aria-label={`Attendance status for ${student.full_name}`}
                                className="h-9 min-w-36 rounded-lg border border-slate-200 bg-white px-2 text-xs"
                                onChange={(event) => setEditedMarks({
                                  key: markKey,
                                  values: { ...marks, [student.id]: event.target.value },
                                })}
                                value={marks[student.id] || ''}
                              >
                                <option value="">Not marked</option>
                                {statuses.map((status) => <option key={status} value={status}>{status}</option>)}
                              </select>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <div className="mt-4"><FormError message={error} /></div>
                  <div className="mt-4 flex justify-end"><Button disabled={saving}>{saving ? 'Saving…' : 'Save attendance'}</Button></div>
                </form>
              )}
        </InlineState>
      </Panel>
    </div>
  )
}

export function AttendanceHistoryPage({ user, refreshKey, onRefresh, notify }) {
  const [attendanceDate, setAttendanceDate] = useState(todayLocalDate)
  const [classId, setClassId] = useState('')
  const [statusFilter, setStatusFilter] = useState('')
  const [search, setSearch] = useState('')
  const [error, setError] = useState('')
  const [savingId, setSavingId] = useState(null)
  const { data: classData } = useApiResource('/classes', {}, refreshKey)
  const { data, loading, error: loadError } = useApiResource(
    '/attendance',
    { date: attendanceDate, class_id: classId || undefined, status: statusFilter || undefined, q: search || undefined, limit: 500 },
    refreshKey,
  )
  const classes = classData?.items || []

  async function updateStatus(item, status) {
    if (status === item.status) return
    setSavingId(item.id)
    setError('')
    try {
      await api.patch(`/attendance/${item.id}`, { status })
      onRefresh()
      notify('Attendance record updated.')
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setSavingId(null)
    }
  }

  async function deleteRecord(item) {
    if (!window.confirm(`Delete attendance for ${item.full_name} on ${item.attendance_date}?`)) return
    setError('')
    try {
      await api.delete(`/attendance/${item.id}`)
      onRefresh()
      notify('Attendance record deleted.')
    } catch (requestError) {
      setError(requestError.message)
    }
  }

  return (
    <div>
      <PageHeading title="Attendance history" description="Review and update attendance records within your access." />
      {error && <div className="mb-4"><ErrorState>{error}</ErrorState></div>}
      <Panel title="Attendance records" description="Filters and results are loaded from MySQL.">
        <div className="mb-4 flex flex-wrap items-end gap-3">
          <label className="grid gap-1 text-[11px] font-medium text-slate-600">Date
            <input className="h-9 rounded-lg border border-slate-200 px-3 text-xs" onChange={(event) => setAttendanceDate(event.target.value)} type="date" value={attendanceDate} />
          </label>
          <SelectField label="Class" onChange={(event) => setClassId(event.target.value)} value={classId}>
            <option value="">All accessible classes</option>
            {classes.map((item) => <option key={item.id} value={item.id}>{item.class_name} · {item.section}</option>)}
          </SelectField>
          <SelectField label="Status" onChange={(event) => setStatusFilter(event.target.value)} value={statusFilter}>
            <option value="">All statuses</option>
            {statuses.map((status) => <option key={status} value={status}>{status}</option>)}
          </SelectField>
          <label className="grid gap-1 text-[11px] font-medium text-slate-600">Search
            <input className="h-10 rounded-lg border border-slate-200 px-3 text-xs" onChange={(event) => setSearch(event.target.value)} placeholder="Student or roll number" value={search} />
          </label>
        </div>
        <InlineState loading={loading} error={loadError} empty={data?.items.length === 0 ? 'No attendance records match these filters.' : null}>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[780px] text-left text-xs">
              <thead className="border-b border-slate-100 text-[10px] uppercase tracking-wide text-slate-400">
                <tr><th className="py-3 pr-4">Date</th><th className="py-3 pr-4">Student</th><th className="py-3 pr-4">Class</th><th className="py-3 pr-4">Status</th><th className="py-3 pr-4">Marked by</th><th className="py-3 text-right">Actions</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data?.items.map((item) => (
                  <tr key={item.id}>
                    <td className="py-3 pr-4 text-slate-600">{item.attendance_date}</td>
                    <td className="py-3 pr-4 font-medium text-slate-700">{item.full_name} <span className="font-normal text-slate-400">{item.roll_number}</span></td>
                    <td className="py-3 pr-4 text-slate-600">{item.class_name} · {item.section}</td>
                    <td className="py-3 pr-4"><StatusBadge status={item.status} /></td>
                    <td className="py-3 pr-4 text-slate-600">{item.marked_by_name || '—'}</td>
                    <td className="py-2 text-right">
                      <select
                        aria-label={`Change status for ${item.full_name}`}
                        className="h-8 rounded border border-slate-200 bg-white px-1 text-[11px]"
                        disabled={savingId === item.id}
                        onChange={(event) => updateStatus(item, event.target.value)}
                        value={item.status}
                      >
                        {statuses.map((status) => <option key={status} value={status}>{status}</option>)}
                      </select>
                      {user.role === 'admin' && <Button className="ml-1" onClick={() => deleteRecord(item)} variant="quiet">Delete</Button>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </InlineState>
      </Panel>
    </div>
  )
}

