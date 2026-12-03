import { useEffect, useState } from 'react'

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
  TextField,
} from './Shared'
import { useApiResource } from '../hooks/useApiResource'

export function StudentsPage({ user, refreshKey, onRefresh, notify }) {
  const [search, setSearch] = useState('')
  const [classId, setClassId] = useState('')
  const [active, setActive] = useState('true')
  const [editing, setEditing] = useState(null)
  const [details, setDetails] = useState(null)
  const [actionError, setActionError] = useState('')
  const { data: studentData, loading, error } = useApiResource(
    '/students',
    { q: search, class_id: classId || undefined, active: canFilterInactive(user) ? active : 'true' },
    refreshKey,
  )
  const { data: classData } = useApiResource('/classes', {}, refreshKey)
  const canEdit = user.role === 'admin'
  const classOptions = classData?.items || []

  async function archiveStudent(student) {
    if (!window.confirm(`Archive ${student.full_name}? Their attendance history will be kept.`)) return
    setActionError('')
    try {
      await api.delete(`/students/${student.id}`)
      onRefresh()
      notify('Student archived.')
    } catch (requestError) {
      setActionError(requestError.message)
    }
  }

  return (
    <div>
      <PageHeading
        title="Students"
        description={canEdit ? 'Manage student records and class placements.' : 'Students in your assigned classes.'}
        actions={canEdit && <Button onClick={() => setEditing({})}>Add student</Button>}
      />
      {editing !== null && canEdit && (
        <StudentEditor
          key={editing.id || 'new-student'}
          student={editing.id ? editing : null}
          classes={classOptions}
          onCancel={() => setEditing(null)}
          onSaved={() => {
            setEditing(null)
            onRefresh()
            notify('Student record saved.')
          }}
        />
      )}
      {actionError && <div className="mb-4"><ErrorState>{actionError}</ErrorState></div>}
      {details && (
        <Panel title="Student details" actions={<Button variant="quiet" onClick={() => setDetails(null)}>Close</Button>} className="mb-4">
          <dl className="grid gap-3 text-sm sm:grid-cols-2">
            <Detail label="Name" value={details.full_name} />
            <Detail label="Roll number" value={details.roll_number} />
            <Detail label="Class" value={[details.class_name, details.section].filter(Boolean).join(' · ') || 'Unassigned'} />
            <Detail label="Academic year" value={details.academic_year || '—'} />
            <Detail label="Gender" value={details.gender || '—'} />
            <Detail label="Record status" value={details.is_active ? 'Active' : 'Archived'} />
          </dl>
        </Panel>
      )}

      <Panel
        title="Student directory"
        description="Search is applied to live database records."
        actions={(
          <div className="flex flex-wrap gap-2">
            <input
              aria-label="Search students"
              className="h-9 min-w-44 rounded-lg border border-slate-200 px-3 text-xs outline-none focus:border-blue-400 focus:ring-2 focus:ring-blue-100"
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search name or roll number"
              value={search}
            />
            <select
              aria-label="Filter by class"
              className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs"
              onChange={(event) => setClassId(event.target.value)}
              value={classId}
            >
              <option value="">All accessible classes</option>
              {classOptions.map((item) => <option key={item.id} value={item.id}>{item.class_name} · {item.section}</option>)}
            </select>
            {canEdit && (
              <select aria-label="Filter by student status" className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs" onChange={(event) => setActive(event.target.value)} value={active}>
                <option value="true">Active students</option>
                <option value="false">Archived students</option>
                <option value="all">All students</option>
              </select>
            )}
          </div>
        )}
      >
        <InlineState loading={loading} error={error} empty={studentData?.items.length === 0 ? 'No students match these filters.' : null}>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[690px] text-left text-xs">
              <thead className="border-b border-slate-100 text-[10px] uppercase tracking-wide text-slate-400">
                <tr><th className="py-3 pr-4">Student</th><th className="py-3 pr-4">Roll number</th><th className="py-3 pr-4">Class</th><th className="py-3 pr-4">Status</th><th className="py-3 text-right">Actions</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {studentData?.items.map((student) => (
                  <tr key={student.id}>
                    <td className="py-3 pr-4 font-medium text-slate-700">{student.full_name}</td>
                    <td className="py-3 pr-4 text-slate-600">{student.roll_number}</td>
                    <td className="py-3 pr-4 text-slate-600">{student.class_name ? `${student.class_name} · ${student.section}` : 'Unassigned'}</td>
                    <td className="py-3 pr-4"><StatusBadge status={student.is_active ? 'Active' : 'Inactive'} /></td>
                    <td className="py-3 text-right">
                      <div className="flex justify-end gap-1">
                        <Button variant="quiet" onClick={async () => {
                          try {
                            const result = await api.get(`/students/${student.id}`)
                            setDetails(result.item)
                          } catch (requestError) {
                            setActionError(requestError.message)
                          }
                        }}>Details</Button>
                        {canEdit && student.is_active && <Button variant="quiet" onClick={() => setEditing(student)}>Edit</Button>}
                        {canEdit && student.is_active && <Button variant="quiet" onClick={() => archiveStudent(student)}>Archive</Button>}
                        {canEdit && !student.is_active && <Button variant="quiet" onClick={async () => {
                          try {
                            await api.patch(`/students/${student.id}`, { is_active: true })
                            onRefresh()
                            notify('Student restored.')
                          } catch (requestError) {
                            setActionError(requestError.message)
                          }
                        }}>Restore</Button>}
                      </div>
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

function StudentEditor({ student, classes, onCancel, onSaved }) {
  const [form, setForm] = useState({
    full_name: student?.full_name || '',
    roll_number: student?.roll_number || '',
    gender: student?.gender || '',
    class_id: student?.class_id ? String(student.class_id) : '',
  })
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  async function submit(event) {
    event.preventDefault()
    setError('')
    setSaving(true)
    const body = { ...form, class_id: Number(form.class_id), gender: form.gender || null }
    try {
      if (student) await api.patch(`/students/${student.id}`, body)
      else await api.post('/students', body)
      onSaved()
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <Panel title={student ? 'Edit student' : 'Add student'} className="mb-4">
      {classes.length === 0
        ? <EmptyState>Create a class before adding students.</EmptyState>
        : (
          <form className="grid gap-4 sm:grid-cols-2" onSubmit={submit}>
            <TextField label="Full name" maxLength="100" onChange={(event) => setForm({ ...form, full_name: event.target.value })} required value={form.full_name} />
            <TextField label="Roll number" maxLength="20" onChange={(event) => setForm({ ...form, roll_number: event.target.value })} required value={form.roll_number} />
            <TextField label="Gender (optional)" maxLength="20" onChange={(event) => setForm({ ...form, gender: event.target.value })} value={form.gender} />
            <SelectField label="Class" onChange={(event) => setForm({ ...form, class_id: event.target.value })} required value={form.class_id}>
              <option value="">Select a class</option>
              {classes.map((item) => <option key={item.id} value={item.id}>{item.class_name} · {item.section}</option>)}
            </SelectField>
            <div className="sm:col-span-2"><FormError message={error} /></div>
            <div className="flex gap-2 sm:col-span-2">
              <Button disabled={saving}>{saving ? 'Saving…' : 'Save student'}</Button>
              <Button onClick={onCancel} type="button" variant="secondary">Cancel</Button>
            </div>
          </form>
        )}
    </Panel>
  )
}

export function ClassesPage({ user, refreshKey, onRefresh, notify }) {
  const [editing, setEditing] = useState(null)
  const [details, setDetails] = useState(null)
  const [error, setError] = useState('')
  const { data, loading, error: loadError } = useApiResource('/classes', {}, refreshKey)
  const isAdmin = user.role === 'admin'

  async function deleteClass(item) {
    if (!window.confirm(`Delete ${item.class_name} · ${item.section}?`)) return
    setError('')
    try {
      await api.delete(`/classes/${item.id}`)
      onRefresh()
      notify('Class deleted.')
    } catch (requestError) {
      setError(requestError.message)
    }
  }

  return (
    <div>
      <PageHeading
        title={isAdmin ? 'Classes' : 'My classes'}
        description={isAdmin ? 'Create and manage school classes.' : 'Classes assigned to your teacher account.'}
        actions={isAdmin && <Button onClick={() => setEditing({})}>Add class</Button>}
      />
      {editing !== null && isAdmin && (
        <ClassEditor
          key={editing.id || 'new-class'}
          item={editing.id ? editing : null}
          onCancel={() => setEditing(null)}
          onSaved={() => {
            setEditing(null)
            onRefresh()
            notify('Class saved.')
          }}
        />
      )}
      {error && <div className="mb-4"><ErrorState>{error}</ErrorState></div>}
      {details && (
        <Panel title="Class details" className="mb-4" actions={<Button onClick={() => setDetails(null)} variant="quiet">Close</Button>}>
          <dl className="grid gap-3 text-sm sm:grid-cols-2">
            <Detail label="Class" value={`${details.class_name} · ${details.section}`} />
            <Detail label="Academic year" value={details.academic_year} />
            <Detail label="Active students" value={details.student_count} />
          </dl>
        </Panel>
      )}
      <Panel title={isAdmin ? 'All classes' : 'Assigned classes'} description="Attendance summaries are calculated from recorded attendance.">
        <InlineState loading={loading} error={loadError} empty={data?.items.length === 0 ? 'No classes are available.' : null}>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[690px] text-left text-xs">
              <thead className="border-b border-slate-100 text-[10px] uppercase tracking-wide text-slate-400">
                <tr><th className="py-3 pr-4">Class</th><th className="py-3 pr-4">Academic year</th><th className="py-3 pr-4">Active students</th><th className="py-3 pr-4">Attendance</th><th className="py-3 text-right">Actions</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data?.items.map((item) => (
                  <tr key={item.id}>
                    <td className="py-3 pr-4 font-medium text-slate-700">{item.class_name} · {item.section}</td>
                    <td className="py-3 pr-4 text-slate-600">{item.academic_year}</td>
                    <td className="py-3 pr-4 text-slate-600">{item.student_count}</td>
                    <td className="py-3 pr-4 text-slate-600">{item.attendance_rate}%</td>
                    {isAdmin && <td className="py-3 text-right"><Button variant="quiet" onClick={async () => {
                      try {
                        const result = await api.get(`/classes/${item.id}`)
                        setDetails(result.item)
                      } catch (requestError) {
                        setError(requestError.message)
                      }
                    }}>Details</Button><Button variant="quiet" onClick={() => setEditing(item)}>Edit</Button><Button variant="quiet" onClick={() => deleteClass(item)}>Delete</Button></td>}
                    {!isAdmin && <td className="py-3 text-right"><Button variant="quiet" onClick={async () => {
                      try {
                        const result = await api.get(`/classes/${item.id}`)
                        setDetails(result.item)
                      } catch (requestError) {
                        setError(requestError.message)
                      }
                    }}>Details</Button></td>}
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

function ClassEditor({ item, onCancel, onSaved }) {
  const [form, setForm] = useState({
    class_name: item?.class_name || '',
    section: item?.section || '',
    academic_year: item?.academic_year || '',
  })
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  async function submit(event) {
    event.preventDefault()
    setSaving(true)
    setError('')
    try {
      if (item) await api.patch(`/classes/${item.id}`, form)
      else await api.post('/classes', form)
      onSaved()
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <Panel title={item ? 'Edit class' : 'Add class'} className="mb-4">
      <form className="grid gap-4 sm:grid-cols-3" onSubmit={submit}>
        <TextField label="Class name" maxLength="20" onChange={(event) => setForm({ ...form, class_name: event.target.value })} required value={form.class_name} />
        <TextField label="Section" maxLength="10" onChange={(event) => setForm({ ...form, section: event.target.value })} required value={form.section} />
        <TextField label="Academic year" maxLength="20" onChange={(event) => setForm({ ...form, academic_year: event.target.value })} required value={form.academic_year} />
        <div className="sm:col-span-3"><FormError message={error} /></div>
        <div className="flex gap-2 sm:col-span-3"><Button disabled={saving}>{saving ? 'Saving…' : 'Save class'}</Button><Button onClick={onCancel} type="button" variant="secondary">Cancel</Button></div>
      </form>
    </Panel>
  )
}

export function AccountsPage({ filterRole, refreshKey, onRefresh, notify }) {
  const [editing, setEditing] = useState(null)
  const [assignmentTarget, setAssignmentTarget] = useState(null)
  const [error, setError] = useState('')
  const query = filterRole ? { role: filterRole } : {}
  const { data, loading, error: loadError } = useApiResource('/users', query, refreshKey)
  const { data: classData } = useApiResource('/classes', {}, refreshKey)

  async function toggleActive(account) {
    setError('')
    try {
      await api.patch(`/users/${account.id}`, { is_active: !account.is_active })
      onRefresh()
      notify(account.is_active ? 'Account deactivated.' : 'Account activated.')
    } catch (requestError) {
      setError(requestError.message)
    }
  }

  return (
    <div>
      <PageHeading
        title={filterRole === 'teacher' ? 'Teachers' : 'User management'}
        description={filterRole === 'teacher' ? 'Create teacher accounts and assign classes.' : 'Manage administrator and teacher accounts.'}
        actions={<Button onClick={() => setEditing({})}>Create account</Button>}
      />
      {editing !== null && (
        <AccountEditor
          key={editing.id || 'new-account'}
          account={editing.id ? editing : null}
          classes={classData?.items || []}
          lockRole={filterRole}
          onCancel={() => setEditing(null)}
          onSaved={() => {
            setEditing(null)
            onRefresh()
            notify('Account saved.')
          }}
        />
      )}
      {assignmentTarget && (
        <AssignmentEditor
          key={assignmentTarget.id}
          account={assignmentTarget}
          classes={classData?.items || []}
          onCancel={() => setAssignmentTarget(null)}
          onSaved={() => {
            setAssignmentTarget(null)
            onRefresh()
            notify('Teacher class assignments saved.')
          }}
        />
      )}
      {error && <div className="mb-4"><ErrorState>{error}</ErrorState></div>}
      <Panel title={filterRole === 'teacher' ? 'Teacher accounts' : 'Accounts'}>
        <InlineState loading={loading} error={loadError} empty={data?.items.length === 0 ? 'No accounts found.' : null}>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-left text-xs">
              <thead className="border-b border-slate-100 text-[10px] uppercase tracking-wide text-slate-400">
                <tr><th className="py-3 pr-4">Name</th><th className="py-3 pr-4">Username</th><th className="py-3 pr-4">Role</th><th className="py-3 pr-4">Assigned classes</th><th className="py-3 pr-4">Status</th><th className="py-3 text-right">Actions</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data?.items.map((account) => (
                  <tr key={account.id}>
                    <td className="py-3 pr-4 font-medium text-slate-700">{account.full_name}</td>
                    <td className="py-3 pr-4 text-slate-600">{account.username}</td>
                    <td className="py-3 pr-4"><StatusBadge status={account.role} /></td>
                    <td className="py-3 pr-4 text-slate-600">{account.assigned_classes}</td>
                    <td className="py-3 pr-4"><StatusBadge status={account.is_active ? 'Active' : 'Inactive'} /></td>
                    <td className="py-3 text-right">
                      <Button variant="quiet" onClick={() => setEditing(account)}>Edit</Button>
                      {account.role === 'teacher' && <Button variant="quiet" onClick={() => setAssignmentTarget(account)}>Classes</Button>}
                      <Button variant="quiet" onClick={() => toggleActive(account)}>{account.is_active ? 'Deactivate' : 'Activate'}</Button>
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

function AccountEditor({ account, classes, lockRole, onCancel, onSaved }) {
  const [form, setForm] = useState({
    full_name: account?.full_name || '',
    username: account?.username || '',
    password: '',
    role: account?.role || lockRole || 'teacher',
  })
  const [classIds, setClassIds] = useState([])
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  async function submit(event) {
    event.preventDefault()
    setSaving(true)
    setError('')
    const body = {
      full_name: form.full_name,
      username: form.username,
      role: lockRole || form.role,
    }
    if (!account && body.role === 'teacher') body.class_ids = classIds
    if (form.password) body.password = form.password
    if (!account && !body.password) {
      setError('Set a temporary password of at least 10 characters.')
      setSaving(false)
      return
    }
    try {
      if (account) await api.patch(`/users/${account.id}`, body)
      else await api.post('/users', body)
      onSaved()
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <Panel title={account ? 'Edit account' : 'Create account'} className="mb-4">
      <form className="grid gap-4 sm:grid-cols-2" onSubmit={submit}>
        <TextField label="Full name" maxLength="100" onChange={(event) => setForm({ ...form, full_name: event.target.value })} required value={form.full_name} />
        <TextField autoComplete="username" label="Username" maxLength="50" onChange={(event) => setForm({ ...form, username: event.target.value })} required value={form.username} />
        <TextField autoComplete={account ? 'new-password' : 'new-password'} label={account ? 'New password (optional)' : 'Password'} minLength="10" onChange={(event) => setForm({ ...form, password: event.target.value })} required={!account} type="password" value={form.password} />
        <SelectField disabled={Boolean(lockRole)} label="Role" onChange={(event) => setForm({ ...form, role: event.target.value })} value={lockRole || form.role}>
          <option value="admin">Admin</option>
          <option value="teacher">Teacher</option>
        </SelectField>
        {!account && (lockRole === 'teacher' || form.role === 'teacher') && (
          <div className="sm:col-span-2">
            <p className="mb-2 text-xs font-medium text-slate-700">Assigned classes</p>
            <div className="grid gap-2 sm:grid-cols-2">
              {classes.map((item) => (
                <label className="flex items-center gap-2 rounded-lg border border-slate-200 p-2.5 text-xs text-slate-700" key={item.id}>
                  <input checked={classIds.includes(item.id)} onChange={(event) => setClassIds(event.target.checked ? [...classIds, item.id] : classIds.filter((id) => id !== item.id))} type="checkbox" value={item.id} />
                  {item.class_name} · {item.section}
                </label>
              ))}
            </div>
          </div>
        )}
        <div className="sm:col-span-2"><FormError message={error} /></div>
        <div className="flex gap-2 sm:col-span-2"><Button disabled={saving}>{saving ? 'Saving…' : 'Save account'}</Button><Button onClick={onCancel} type="button" variant="secondary">Cancel</Button></div>
      </form>
    </Panel>
  )
}

function AssignmentEditor({ account, classes, onCancel, onSaved }) {
  const [classIds, setClassIds] = useState(null)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    api.get(`/users/${account.id}/classes`)
      .then(({ class_ids: ids }) => setClassIds(ids))
      .catch((requestError) => setError(requestError.message))
  }, [account.id])

  async function submit(event) {
    event.preventDefault()
    setSaving(true)
    setError('')
    try {
      await api.put(`/users/${account.id}/classes`, { class_ids: classIds })
      onSaved()
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <Panel title={`Classes assigned to ${account.full_name}`} className="mb-4">
      {classIds === null
        ? error
          ? <div className="space-y-3"><ErrorState>{error}</ErrorState><Button onClick={onCancel} variant="secondary">Close</Button></div>
          : <p className="text-sm text-slate-500">Loading assignments…</p>
        : (
        <form className="grid gap-4" onSubmit={submit}>
          <div className="grid gap-2 sm:grid-cols-2">
            {classes.map((item) => (
              <label className="flex items-center gap-2 rounded-lg border border-slate-200 p-2.5 text-xs text-slate-700" key={item.id}>
                <input checked={classIds?.includes(item.id) || false} onChange={(event) => setClassIds(event.target.checked ? [...(classIds || []), item.id] : (classIds || []).filter((id) => id !== item.id))} type="checkbox" />
                {item.class_name} · {item.section}
              </label>
            ))}
          </div>
          <FormError message={error} />
          <div className="flex gap-2"><Button disabled={saving || classIds === null}>{saving ? 'Saving…' : 'Save assignments'}</Button><Button onClick={onCancel} type="button" variant="secondary">Cancel</Button></div>
        </form>
      )}
    </Panel>
  )
}

function Detail({ label, value }) {
  return <div><dt className="text-xs text-slate-500">{label}</dt><dd className="mt-1 font-medium text-slate-800">{value}</dd></div>
}

function canFilterInactive(user) {
  return user.role === 'admin'
}
