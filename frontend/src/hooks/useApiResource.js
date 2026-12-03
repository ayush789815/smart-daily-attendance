import { useEffect, useState } from 'react'

import { api } from '../services/api'

export function useApiResource(path, params = {}, refreshKey = 0) {
  const query = JSON.stringify(params)
  const requestKey = JSON.stringify([path, query, refreshKey])
  const [result, setResult] = useState({ requestKey: '', data: null, error: '' })

  useEffect(() => {
    let active = true
    api.get(path, JSON.parse(query))
      .then((data) => {
        if (active) setResult({ requestKey, data, error: '' })
      })
      .catch((requestError) => {
        if (active) setResult({ requestKey, data: null, error: requestError.message })
      })
    return () => {
      active = false
    }
  }, [path, query, requestKey])

  const current = result.requestKey === requestKey
  return {
    data: current ? result.data : null,
    loading: !current,
    error: current ? result.error : '',
  }
}
