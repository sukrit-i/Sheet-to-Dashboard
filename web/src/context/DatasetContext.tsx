import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import type {
  InspectResponse,
  ProcessOptions,
  ProcessResponse,
  WidgetSpec,
} from '../types'

const DEFAULT_OPTIONS: ProcessOptions = {
  selectedSheet: null,
  enabledIssues: null,
  dropEmptyRows: true,
}

interface DatasetContextValue {
  inspectData: InspectResponse | null
  processData: ProcessResponse | null
  currentFile: File | null
  options: ProcessOptions
  widgets: WidgetSpec[]
  hiddenWidgetIds: string[]
  loading: boolean
  error: string | null
  waking: boolean
  setInspectData: (data: InspectResponse | null) => void
  setProcessData: (data: ProcessResponse | null) => void
  setCurrentFile: (file: File | null) => void
  setOptions: (options: ProcessOptions | ((prev: ProcessOptions) => ProcessOptions)) => void
  setWidgets: (widgets: WidgetSpec[]) => void
  setLoading: (loading: boolean) => void
  setError: (error: string | null) => void
  setWaking: (waking: boolean) => void
  applyProcessResponse: (data: ProcessResponse) => void
  hideWidget: (id: string) => void
  showWidget: (id: string) => void
  moveWidget: (id: string, direction: -1 | 1) => void
  saveWidget: (widget: WidgetSpec) => void
  deleteWidget: (id: string) => void
  resetWidgets: () => void
  resetAll: () => void
}

const DatasetContext = createContext<DatasetContextValue | null>(null)

export function DatasetProvider({ children }: { children: ReactNode }) {
  const [inspectData, setInspectData] = useState<InspectResponse | null>(null)
  const [processData, setProcessDataState] = useState<ProcessResponse | null>(null)
  const [currentFile, setCurrentFile] = useState<File | null>(null)
  const [options, setOptions] = useState<ProcessOptions>(DEFAULT_OPTIONS)
  const [widgets, setWidgets] = useState<WidgetSpec[]>([])
  const [hiddenWidgetIds, setHiddenWidgetIds] = useState<string[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [waking, setWaking] = useState(false)

  const applyProcessResponse = useCallback((data: ProcessResponse) => {
    setProcessDataState(data)
    setWidgets(data.widgets)
    setHiddenWidgetIds([])
    setError(null)
  }, [])

  const setProcessData = useCallback((data: ProcessResponse | null) => {
    setProcessDataState(data)
    setWidgets(data?.widgets ?? [])
    setHiddenWidgetIds([])
  }, [])

  const hideWidget = useCallback((id: string) => {
    setHiddenWidgetIds((current) => (current.includes(id) ? current : [...current, id]))
  }, [])

  const showWidget = useCallback((id: string) => {
    setHiddenWidgetIds((current) => current.filter((item) => item !== id))
  }, [])

  const moveWidget = useCallback((id: string, direction: -1 | 1) => {
    setWidgets((current) => {
      const visibleIds = current
        .filter((widget) => !hiddenWidgetIds.includes(widget.id))
        .map((widget) => widget.id)
      const visibleIndex = visibleIds.indexOf(id)
      const swapId = visibleIds[visibleIndex + direction]
      if (visibleIndex < 0 || !swapId) return current
      const from = current.findIndex((widget) => widget.id === id)
      const to = current.findIndex((widget) => widget.id === swapId)
      const next = [...current]
      ;[next[from], next[to]] = [next[to], next[from]]
      return next
    })
  }, [hiddenWidgetIds])

  const saveWidget = useCallback((widget: WidgetSpec) => {
    setWidgets((current) => {
      const index = current.findIndex((item) => item.id === widget.id)
      if (index === -1) return [...current, widget]
      const next = [...current]
      next[index] = widget
      return next
    })
    setHiddenWidgetIds((current) => current.filter((id) => id !== widget.id))
  }, [])

  const deleteWidget = useCallback((id: string) => {
    setWidgets((current) => current.filter((widget) => widget.id !== id))
    setHiddenWidgetIds((current) => current.filter((item) => item !== id))
  }, [])

  const resetWidgets = useCallback(() => {
    setWidgets(processData?.widgets ?? [])
    setHiddenWidgetIds([])
  }, [processData])

  const resetAll = useCallback(() => {
    setInspectData(null)
    setProcessDataState(null)
    setCurrentFile(null)
    setOptions(DEFAULT_OPTIONS)
    setWidgets([])
    setHiddenWidgetIds([])
    setLoading(false)
    setError(null)
  }, [])

  const value = useMemo<DatasetContextValue>(
    () => ({
      inspectData,
      processData,
      currentFile,
      options,
      widgets,
      hiddenWidgetIds,
      loading,
      error,
      waking,
      setInspectData,
      setProcessData,
      setCurrentFile,
      setOptions,
      setWidgets,
      setLoading,
      setError,
      setWaking,
      applyProcessResponse,
      hideWidget,
      showWidget,
      moveWidget,
      saveWidget,
      deleteWidget,
      resetWidgets,
      resetAll,
    }),
    [
      inspectData,
      processData,
      currentFile,
      options,
      widgets,
      hiddenWidgetIds,
      loading,
      error,
      waking,
      setProcessData,
      applyProcessResponse,
      hideWidget,
      showWidget,
      moveWidget,
      saveWidget,
      deleteWidget,
      resetWidgets,
      resetAll,
    ],
  )

  return <DatasetContext.Provider value={value}>{children}</DatasetContext.Provider>
}

export function useDataset(): DatasetContextValue {
  const context = useContext(DatasetContext)
  if (!context) {
    throw new Error('useDataset must be used within DatasetProvider')
  }
  return context
}
