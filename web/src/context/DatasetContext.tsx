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
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [waking, setWaking] = useState(false)

  const applyProcessResponse = useCallback((data: ProcessResponse) => {
    setProcessDataState(data)
    setWidgets(data.widgets)
    setError(null)
  }, [])

  const setProcessData = useCallback((data: ProcessResponse | null) => {
    setProcessDataState(data)
    setWidgets(data?.widgets ?? [])
  }, [])

  const resetWidgets = useCallback(() => {
    setWidgets(processData?.widgets ?? [])
  }, [processData])

  const resetAll = useCallback(() => {
    setInspectData(null)
    setProcessDataState(null)
    setCurrentFile(null)
    setOptions(DEFAULT_OPTIONS)
    setWidgets([])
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
      resetWidgets,
      resetAll,
    }),
    [
      inspectData,
      processData,
      currentFile,
      options,
      widgets,
      loading,
      error,
      waking,
      setProcessData,
      applyProcessResponse,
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
